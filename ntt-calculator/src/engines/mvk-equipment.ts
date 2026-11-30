/**
 * Оборудование КНС по ТТ МВК: площадка обслуживания, поручень для спуска,
 * откидывающиеся люки, перехватывающее устройство и вентиляция из
 * нержавеющей стали.
 *
 * Прежде это были «комплекты с договорной ценой». Материальные расчёты, на
 * которых построена программа (листы «Калькулятор КНС» образцов ОЛ3487,
 * ОЛ3462, «Бирюлевская», ОЛ3429, ДНС «Пехотная»), считают их материалами и
 * работами — так и здесь (замечания экспертов 2026-11-27, ответ 2026-11-28).
 * Количества металла лист вписывает руками («внести данные вручную»): здесь
 * они — значения образца ОЛ3487 (DN 3000) на единицу, строка их
 * пересчитывает по числу площадок, менеджер правит в расчёте.
 */
import { roundUp } from './rounding'
import { tryEvalExpr } from './expr'
import {
  cutoutHours,
} from './formulas'
import { makeRow, nextId, type CalcComponent, type CalcRowNode, type KnsSurveyParams, type MaterializeContext } from './template-kns'
import { work } from './station-equipment'

type Item = { category: 'Металлопрокат' | 'Метизы' | 'Грузоподъем' | 'Прочие материалы' | 'Прочее оборудование'; name: string; unit: string }

/** Позиции прайса — дословно (ключ цены `категория|наименование|ЕИ`). */
export const MVK_ITEMS = {
  deckSheet: { category: 'Металлопрокат', name: 'Лист 4х1000х3100 мм 12Х18Н10Т (AISI304) просечно-вытяжной', unit: 'шт' },
  profile60x30: { category: 'Металлопрокат', name: 'Труба 60х30х2мм 12Х18Н10Т ГОСТ 8639-82', unit: 'м' },
  railPipe: { category: 'Металлопрокат', name: 'Труба 25х2 мм 12Х18Н10Т (AISI 304) ГОСТ 9941-81', unit: 'м' },
  railSheet: { category: 'Металлопрокат', name: 'Лист 3х1000х2000мм 12Х18Н10Т (AISI 304)', unit: 'шт' },
  hatchChain: { category: 'Грузоподъем', name: 'Цепь длиннозвенная DIN 763 3мм сталь А2 3х26', unit: 'м' },
  shackleM6: { category: 'Грузоподъем', name: 'Скоба такелажная прямая М6', unit: 'шт' },
  ring10x60: { category: 'Грузоподъем', name: 'Кольцо сварное полированное АРТ 8229 А4 10Х60', unit: 'шт' },
  channel65: { category: 'Металлопрокат', name: 'Швеллер 6.5-П 12Х18Н10Т ГОСТ 8240-97', unit: 'м' },
  sheetSt3: { category: 'Металлопрокат', name: 'Лист г/к Б-ПН-О-6,0х1500х3000 ГОСТ 19903-74 // Ст3пс ГОСТ 14637-89', unit: 'шт' },
  nutM24: { category: 'Метизы', name: 'Гайка М24-6Н.5.12Х18Н10Т ГОСТ 5915-70 (DIN 934)', unit: 'шт' },
  rebar20: { category: 'Металлопрокат', name: 'Арматура 20-А-I Ст3пс ГОСТ 5781-82 гладкая (А240)', unit: 'м' },
  // Вентиляция из нержавеющей стали (лист КНС, строки 268–277).
  ventClamp: { category: 'Прочие материалы', name: 'Хомут обжимной D110 мм. 0,5 м. (AISI 430/0,5 мм)', unit: 'шт' },
  ventHood: { category: 'Прочие материалы', name: 'Зонт D110мм нерж. (AISI 430/0,5мм)', unit: 'шт' },
  ventDuct: { category: 'Прочие материалы', name: 'Дымоход D110 мм. 0,5 м. (AISI 430/0,5 мм)', unit: 'шт' },
  ventRodClamp: { category: 'Прочие материалы', name: 'Хомут для трубы DN100 с приварным стержнем 12х55 мм AISI321', unit: 'шт' },
  ventAngle: { category: 'Металлопрокат', name: 'Уголок 20х20х1,5мм 08Х18Н10Т(AISI304) ГОСТ 8509-93', unit: 'м' },
  ventStud: { category: 'Метизы', name: 'Шпилька резьбовая М10х1000 12Х18Н10Т ГОСТ 22032-76 (DIN 938)', unit: 'шт' },
  ventNut: { category: 'Метизы', name: 'Гайка М10-6Н.5.12Х18Н10Т ГОСТ 5915-70 (DIN 934)', unit: 'шт' },
} as const satisfies Record<string, Item>

/** Работы — позиции прайса «Собственное производство», чел. ч. */
export const MVK_WORKS = {
  platformMake: 'Изготовление поддержив. конструкций площадки обслуживания из проф.трубы',
  platformMount: 'Монтаж площадки',
  deckCut: 'Раскрой листов настила для площадки обслуживания',
  railMake: 'Изготовление поручня для спуска',
  railMount: 'Монтаж поручня для спуска',
  hatchMake: 'Изготовление откидывающихся люков',
  hatchMount: 'Монтаж откидывающихся люков',
  interceptorMake: 'Изготовление перехватывающего устройства',
  interceptorMount: 'Монтаж перехватывающего устройства',
  ventCut: 'Прорезка отверстия вентиляции в перекрытии',
  ventMount: 'Монтаж вентиляционного стояка',
} as const

/**
 * Металл на единицу — значения образца ОЛ3487 (лист КНС): площадка — 2 листа
 * настила и 8 м профиля 60×30; поручень — 4 м трубы 25×2 и 0,02 листа;
 * перехватывающее устройство — швеллер 4 м, лист 0,1, гайки М24 3, арматура
 * 0,5 м. Нормы работ — формулы листа: площадка 6 + 5 + 5 чел.ч, поручень
 * 2 + 2, люк 2 + 2, перехватывающее 1 + 1.
 */
export const MVK_NORMS = {
  deckSheetsPerPlatform: 2,
  profilePerPlatformM: 8,
  railPipeM: 4,
  railSheet: 0.02,
  channelM: 4,
  sheetSt3: 0.1,
  nutsM24: 3,
  rebarM: 0.5,
} as const

const fmt = (n: number, d = 2) => n.toLocaleString('ru-RU', { maximumFractionDigits: d })

function mat(ctx: MaterializeContext, item: Item, qty: number | null, note: string): CalcRowNode {
  return makeRow(ctx, { kind: 'МАТЕРИАЛ', ...item, qtyCalc: qty, note })
}

/** Площадок обслуживания по умолчанию — одна, как в образце ОЛ3487. */
export const DEFAULT_PLATFORMS = 1

export function buildMvkService(ctx: MaterializeContext, s: KnsSurveyParams): CalcComponent[] {
  if (!s.mvk) return []
  const I = MVK_ITEMS
  const W = MVK_WORKS
  const N = MVK_NORMS
  const p = s.platformCount && s.platformCount > 0 ? s.platformCount : DEFAULT_PLATFORMS
  const per = `образец ОЛ3487 на площадку × ${p}`
  // Цепь откидного люка — на глубину лотка подводящего плюс метр (лист,
  // I201 = ROUNDUP(A/1000 + 1)); люков столько же, сколько площадок (H200).
  const tray = s.inletTrayDepthMm ?? null
  const chainPer = tray == null ? null : roundUp(tray / 1000 + 1, 0)
  const chain = chainPer == null ? null : chainPer * p
  const chainNote = chainPer == null
    ? 'укажите в ОЛ глубину лотка подводящего — от неё длина цепи люка'
    : `ƒ ROUNDUP(${fmt(tray! / 1000)} м + 1 м) = ${chainPer} м × люков ${p}`
  return [
    {
      id: nextId('c'), nodeCode: 'B4', slot: 'platform', title: 'Площадка обслуживания из нержавеющей стали', enabled: true,
      rows: [
        mat(ctx, I.deckSheet, N.deckSheetsPerPlatform * p, `ƒ ${N.deckSheetsPerPlatform} листа настила · ${per}`),
        mat(ctx, I.profile60x30, N.profilePerPlatformM * p, `ƒ ${N.profilePerPlatformM} м поддерживающих конструкций · ${per}`),
        work(ctx, W.platformMake, 6 * p, `ƒ 6 чел.ч × площадок ${p}`),
        work(ctx, W.platformMount, 5 * p, `ƒ 5 чел.ч × площадок ${p}`),
        work(ctx, W.deckCut, 5 * p, `ƒ 5 чел.ч × площадок ${p}`),
      ],
    },
    {
      id: nextId('c'), nodeCode: 'B4', slot: 'rail', title: 'Поручень для спуска', enabled: true,
      rows: [
        mat(ctx, I.railPipe, N.railPipeM, 'ƒ 4 м, образец ОЛ3487 · устанавливается над КНС на поверхности земли'),
        mat(ctx, I.railSheet, N.railSheet, 'ƒ 0,02 листа, образец ОЛ3487'),
        work(ctx, W.railMake, 2, 'ƒ 2 чел.ч на поручень'),
        work(ctx, W.railMount, 2, 'ƒ 2 чел.ч на поручень'),
      ],
    },
    {
      id: nextId('c'), nodeCode: 'B7', slot: 'hatches', title: 'Откидывающиеся люки площадки обслуживания из нержавеющей стали', enabled: true,
      rows: [
        mat(ctx, I.hatchChain, chain, chainNote),
        mat(ctx, I.shackleM6, chain, 'ƒ по эталону — столько же, сколько метров цепи'),
        mat(ctx, I.ring10x60, chain, 'ƒ по эталону — столько же, сколько метров цепи'),
        work(ctx, W.hatchMake, 2 * p, `ƒ 2 чел.ч × люков ${p}`),
        work(ctx, W.hatchMount, 2 * p, `ƒ 2 чел.ч × люков ${p}`),
      ],
    },
    {
      id: nextId('c'), nodeCode: 'B7', slot: 'interceptor', title: 'Перехватывающее устройство', enabled: true,
      rows: [
        mat(ctx, I.channel65, N.channelM, 'ƒ 4 м, образец ОЛ3487'),
        mat(ctx, I.sheetSt3, N.sheetSt3, 'ƒ 0,1 листа, образец ОЛ3487'),
        mat(ctx, I.nutM24, N.nutsM24, 'ƒ 3 шт, образец ОЛ3487'),
        mat(ctx, I.rebar20, N.rebarM, 'ƒ 0,5 м, образец ОЛ3487'),
        work(ctx, W.interceptorMake, 1, 'ƒ 1 чел.ч'),
        work(ctx, W.interceptorMount, 1, 'ƒ 1 чел.ч'),
      ],
    },
  ]
}

// ─── Вентиляция по расходу воздуха ──────────────────────────────────────────

/** Кратность воздухообмена — 5 (табл. 21 СП 32.13330.2018; лист КНС, E258). */
export const VENT_AIR_CHANGES = 5

/**
 * Расход воздуха, м³/ч: объём подземной части × кратность —
 * `π·(DN/2000)²·Нподз/1000·5` (лист КНС, ячейка E258).
 */
export function ventAirflowM3h(dn: number, depthMm: number): number {
  return Math.PI * (dn / 2000) ** 2 * (depthMm / 1000) * VENT_AIR_CHANGES
}

/**
 * Типоразмер угольного фильтра и вентилятора по расходу воздуха: ступени
 * прайса 160 / 250 / 350 / 500 м³/ч, патрубок фильтра DN100 / DN100 /
 * DN125 / DN160. Больше 500 — нет позиции, строка «красная».
 */
export function ventStep(airflowM3h: number): { q: number; filterDn: number } {
  for (const [q, filterDn] of [[160, 100], [250, 100], [350, 125], [500, 160]] as const) {
    if (airflowM3h <= q) return { q, filterDn }
  }
  return { q: Math.ceil(airflowM3h / 50) * 50, filterDn: 160 }
}

export function ventFilterRow(ctx: MaterializeContext, airflow: number, note: string): CalcRowNode {
  const st = ventStep(airflow)
  return mat(ctx, { category: 'Прочее оборудование', name: `Угольный фильтр производительностью до ${st.q} м³/ч с патрубком DN${st.filterDn}`, unit: 'шт' }, 1, note)
}

export function ventFanRow(ctx: MaterializeContext, airflow: number, count: number, note: string): CalcRowNode {
  const st = ventStep(airflow)
  return mat(ctx, { category: 'Прочее оборудование', name: `Вентилятор осевой канальный производительностью до ${st.q} м³/ч`, unit: 'шт' }, count, note)
}

/**
 * Длина стояков из нержавеющей стали, м: приточный — от земли до глубины
 * лотка подводящего (нижней площадки обслуживания), вытяжной — через
 * перекрытие; по ТТ МВК оба выходят на 2 м над землёй (замечания экспертов).
 * В листе длина вписана руками (3,6 / 10 / 11 м).
 */
export function mvkVentLengthM(inletTrayDepthMm: number | null | undefined): number | null {
  return inletTrayDepthMm == null ? null : roundUp(inletTrayDepthMm / 1000 + 2 * 2, 1)
}

export function buildMvkVent(ctx: MaterializeContext, s: KnsSurveyParams): CalcComponent[] {
  if (!s.mvk) return []
  const I = MVK_ITEMS
  const air = ventAirflowM3h(s.dn, s.depthMm)
  const airNote = `ƒ расход воздуха π·(DN/2)²·Нподз·5 = ${fmt(air, 0)} м³/ч`
  const L = mvkVentLengthM(s.inletTrayDepthMm)
  const pieces = L == null ? null : L / 0.5
  const lenNote = L == null
    ? 'укажите в ОЛ глубину лотка подводящего — от неё длина стояков'
    : `ƒ стояки ${fmt(L, 1)} м: приточный до лотка подводящего, оба на 2 м над землёй — по 0,5 м`
  return [
    {
      id: nextId('c'), nodeCode: 'C1', slot: 'vent', title: 'Приточно-вытяжная вентиляция с механическим побуждением из нержавеющей стали', enabled: true,
      rows: [
        mat(ctx, I.ventDuct, pieces, lenNote),
        mat(ctx, I.ventClamp, pieces, 'ƒ по хомуту на звено'),
        mat(ctx, I.ventRodClamp, pieces == null ? null : roundUp(pieces / 2, 0), 'ƒ по хомуту крепления на метр стояка'),
        mat(ctx, I.ventHood, 2, 'ƒ по зонту на приточный и вытяжной стояк'),
        ventFilterRow(ctx, air, airNote),
        ventFanRow(ctx, air, 2, `${airNote} · приточный и вытяжной`),
        mat(ctx, I.ventAngle, 4, 'ƒ 4 м, образец ОЛ3487'),
        mat(ctx, I.ventStud, 1, 'ƒ 1 шт, образец ОЛ3487'),
        mat(ctx, I.ventNut, 3, 'ƒ 3 шт, образец ОЛ3487'),
        work(ctx, MVK_WORKS.ventCut, cutoutHours(150, 1), 'ƒ Ø150·π/1000 × 0,5 чел.ч'),
        work(ctx, MVK_WORKS.ventMount, 3, 'ƒ норматив 3 чел.ч'),
      ],
    },
  ]
}

/** Число площадок из поля ОЛ: пусто — одна. */
export function platformCountOf(raw: string | null | undefined): number {
  const n = tryEvalExpr(String(raw ?? ''))
  return n != null && n > 0 ? Math.round(n) : DEFAULT_PLATFORMS
}
