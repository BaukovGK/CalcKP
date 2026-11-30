/**
 * Замечания экспертов к разделу «KNS Насосная станция» (письмо 2026-11-27) и
 * опция ТТ ГУП «Мосводосток». Каждый блок — один пункт письма; номера и
 * подпункты — как в нём. Что сделано и почему — doc/Механика_калькулятора.md,
 * раздел «Замечания экспертов 2026-11-27».
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { makeDefaultKnsSurvey } from '@/types/survey'
import { useKnsSurvey } from '@/composables/useKnsSurvey'
import { materializeKns } from './materialize'
import { SAMPLE_SURVEYS } from './template-samples'
import {
  __resetIds,
  flattenRows,
  knsSlabThicknessMm,
  SHELL_JOINT_FROM_KG,
  type CalcTree,
  type KnsSurveyParams,
  type MaterializeContext,
} from './template-kns'
import {
  computeDepth,
  emergencyLineDn,
  KNS_MAX_DEPTH_MM,
  mvkCouplingGm,
  mvkPressureGateMin,
  pressureGateValveCount,
  stationLiftM,
} from './survey-kns'
import { applyMvsParams, mvsFormPatch, mvsWarnings, MVS_MIN_SN } from './mvs'

const ctx = (kgPerM = 300): MaterializeContext => ({
  priceOf: () => null,
  pipeWeightOf: () => kgPerM,
  nozzleNormOf: () => null,
  jointLayerMassOf: () => 112,
  priceListVersion: 1,
})

const BASE: KnsSurveyParams = {
  ...SAMPLE_SURVEYS.KNS,
  mvk: false,
  dn: 3000,
  depthMm: 11600,
  inletDn: 250,
  inletCount: 1,
  outletDn: 150,
  outletCount: 2,
  pumpsWorking: 2,
  pumpsReserve: 1,
  emergencyPipeline: false,
  insulationEnabled: true,
  insulationDepthMm: 2000,
  pipeExecution: 'частями',
}

const rowsOf = (tree: CalcTree) => flattenRows(tree)
const comp = (tree: CalcTree, title: string) =>
  tree.sections.flatMap((s) => s.components).find((c) => c.title === title)

beforeEach(() => __resetIds())

describe('п. 2: напор на выходе из КНС + подъём внутри станции', () => {
  it('подъём — от уровня отключения (рама 0,16 + мин. уровень 0,627) до лотка напорного: 11,6 − 0,787 − 1,8 = 9,013 м', () => {
    expect(stationLiftM(11600, 1800)).toBe(9.013)
  })
  it('как ячейка N49 листа ОЛ ДНС «Пехотная»: 11,5 − 1,01 − 0,28 − 1,45 = 8,76 м', () => {
    expect(stationLiftM(11500, 1450, 1.01 + 0.28)).toBe(8.76)
  })
  it('без глубины или лотка подъёма нет; лоток ниже дна — не отрицательный', () => {
    expect(stationLiftM(null, 1800)).toBe(0)
    expect(stationLiftM(11600, null)).toBe(0)
    expect(stationLiftM(1000, 1800)).toBe(0)
  })
})

describe('п. 3: задвижки напорной стороны по ТТ МВК — 5 при 1+1, 7 при 2+1', () => {
  // Как «Количество задвижек» (I46) в материальных расчётах: ОЛ3429, ОЛ3460,
  // ДНС «Пехотная» (2+1) — 7; ОЛ3462, «Бирюлевская» (1+1) — 5. Без
  // аварийной линии и подводящей; недостающие — задвижки коллектора.
  it('минимум по схеме насосов', () => {
    expect(mvkPressureGateMin(1)).toBe(5)
    expect(mvkPressureGateMin(2)).toBe(7)
  })
  it('2+1, два напорных: 3 + 2 = 5 → 7', () => {
    expect(pressureGateValveCount(2, 1, 2, { mvk: true })).toBe(7)
  })
  it('1+1, два напорных: 2 + 2 = 4 → 5', () => {
    expect(pressureGateValveCount(1, 1, 2, { mvk: true })).toBe(5)
  })
  it('без ТТ МВК — по схеме, как прежде', () => {
    expect(pressureGateValveCount(2, 1, 1)).toBe(4)
  })
  it('в расчёте: 2+1, два напорных, МВК → клиновых 7 + аварийная 1', () => {
    const tree = materializeKns(ctx(), { ...BASE, mvk: true, dn: 3000, emergencyPipeline: true })
    const wedge = rowsOf(tree).filter((r) => r.name === 'Задвижка чугунная клиновая металл/металл DN150 PN10/16 клин бронза')
    expect(wedge.map((r) => r.qtyCalc)).toEqual([1, 7])
    expect(wedge[1]!.note).toContain('ТТ МВК')
  })
})

describe('Материальный расчёт', () => {
  it('а: стык частей корпуса не считается, пока труба легче 8 т', () => {
    // 300 кг/м × ~11,3 м ≈ 3,4 т → блок «частями» выключен.
    const light = comp(materializeKns(ctx(300), BASE), 'Труба частями: сегменты и стыки')!
    expect(light.enabled).toBe(false)
    expect(light.rows.find((r) => r.name === 'Ламинирование частей корпуса')!.note).toContain('≤ 8 т')
    // 800 кг/м × ~11,3 м ≈ 9 т → стык нужен.
    const heavy = comp(materializeKns(ctx(800), BASE), 'Труба частями: сегменты и стыки')!
    expect(heavy.enabled).toBe(true)
    expect(SHELL_JOINT_FROM_KG).toBe(8000)
  })

  it('б: без задвижки на подводящем нет и фланцевого патрубка под неё', () => {
    const tree = materializeKns(ctx(), { ...BASE, gatesInletManual: 0 })
    expect(tree.sections.flatMap((s) => s.components).some((c) => c.nodeCode === 'A6')).toBe(false)
    const withGate = materializeKns(ctx(), BASE)
    expect(withGate.sections.flatMap((s) => s.components).some((c) => c.nodeCode === 'A6')).toBe(true)
  })

  it('в: защитный слой 4 мм; перекрытие 6 мм с утеплением, 10 мм без', () => {
    const names = rowsOf(materializeKns(ctx(), BASE)).map((r) => r.name)
    expect(names).toContain('Защитный слой ламинации 4 мм на теплоизоляцию')
    expect(names).not.toContain('Защитный слой ламинации 5 мм на теплоизоляцию')
    expect(knsSlabThicknessMm(true)).toBe(6)
    expect(knsSlabThicknessMm(false)).toBe(10)
    const slab = (insulationEnabled: boolean) =>
      rowsOf(materializeKns(ctx(), { ...BASE, insulationEnabled })).find((r) => r.name === 'Механическая формовка верхнего перекрытия')!
    expect(slab(true).note).toContain('0,006')
    expect(slab(false).note).toContain('0,01')
  })

  it('д: цепи подъёма насосов и корзины — длиннозвенные DIN 763 сталь А2', () => {
    const names = rowsOf(materializeKns(ctx(), { ...BASE, hasBasket: true, inletTrayDepthMm: 9910 })).map((r) => r.name)
    expect(names.filter((n) => n.startsWith('Цепь')).every((n) => n.includes('DIN 763') && n.includes('А2'))).toBe(true)
  })
})

describe('Расчёт напорного трубопровода', () => {
  it('а: аварийная линия — DN напорного, но не больше Рот-гайки; по ТТ МВК ГМ80 или ГМ150', () => {
    expect(emergencyLineDn(150, 80)).toBe(80)
    expect(emergencyLineDn(100, 150)).toBe(100)
    expect(mvkCouplingGm(50)).toBe(80)
    expect(mvkCouplingGm(100)).toBe(150)
    expect(mvkCouplingGm(150)).toBe(150)
  })

  it('в: трубопровод взмучивания — по одному на напорный: труба 57×3,5 по 5 м, отвод, задвижка DN50', () => {
    const off = comp(materializeKns(ctx(), BASE), 'Трубопровод взмучивания')!
    expect(off.enabled).toBe(false)
    const on = comp(materializeKns(ctx(), { ...BASE, stirringPipeline: true }), 'Трубопровод взмучивания')!
    expect(on.enabled).toBe(true)
    expect(on.rows.map((r) => [r.name, r.qtyCalc])).toEqual([
      ['Труба 57х3,5мм 12Х18Н10Т (AISI 304) ГОСТ 9941-81', 10],
      ['Отвод 90-57х5-12Х18Н10Т ГОСТ 17375-2001', 2],
      ['Задвижка чугунная клиновая металл/металл DN50 PN10/16 клин бронза', 2],
      ['Монтаж Задвижки клиновой', 2],
    ])
  })
})

describe('п. «Подбор корпуса», в: рабочий объём от производительности насоса', () => {
  const input = { flow: 25.13, flowUnit: 'l/s' as const, dn: 3000, pumpsWorking: 2, inletInvertMm: 9910 }
  it('без насоса — как прежде (ОЛ3487: Нподз 11 600)', () => {
    expect(computeDepth(input).npodzMm).toBe(11600)
  })
  it('насос качает больше доли притока — объём и глубина больше', () => {
    const byInflow = computeDepth(input)
    const byPump = computeDepth({ ...input, pumpFlowLps: 18 })
    expect(byPump.vMin).toBeCloseTo(18 * 3.6 * (5 / 60), 9)
    expect(byPump.vMin).toBeGreaterThan(byInflow.vMin)
    expect(byPump.npodzMm!).toBeGreaterThanOrEqual(byInflow.npodzMm!)
  })
})

describe('ТТ ГУП «Мосводосток»', () => {
  it('форма: обязательная комплектация, ТТ МВК снимается', () => {
    const f = { ...makeDefaultKnsSurvey(), mvk: true, mvs: true, drobilka: 'нет' as const, insulation: false, shu: false }
    expect(mvsFormPatch(f)).toMatchObject({
      mvk: false, drobilka: 'корзина', insulation: true, shu: true, shuTip: 'уличный', shuPusk: 'плавный',
      datchikiDavl: true, datchikiUrov: true, vzmuch: true, kompensatory: true,
    })
    expect(mvsFormPatch({ ...f, mvs: false })).toEqual({})
  })

  it('сборка: SN не ниже 10000, взмучивание и компенсаторы включены', () => {
    const s = applyMvsParams({ ...BASE, mvs: true, sn: 5000 })
    expect(s.sn).toBe(MVS_MIN_SN)
    expect(s.mvk).toBe(false)
    const tree = materializeKns(ctx(), { ...BASE, mvs: true, sn: 5000, depthMm: 5000 })
    expect(tree.survey.sn).toBe(10000)
    expect(comp(tree, 'Трубопровод взмучивания')!.enabled).toBe(true)
    const comps = comp(tree, 'Компенсаторы резиновые фланцевые')!
    expect(comps.enabled).toBe(true)
    expect(comps.rows.filter((r) => r.name.startsWith('Компенсатор')).map((r) => [r.name, r.qtyCalc])).toEqual([
      ['Компенсатор резиновый фланцевый (гибкая вставка) DN150 PN10 EPDM', 2],
    ])
    expect(comps.rows[0]!.note).toContain('ТТ МВС п. 1.34')
  })

  it('предупреждения: меньше двух рабочих насосов и больше 500 м³/ч', () => {
    const f = { ...makeDefaultKnsSurvey(), mvs: true, nRab: '1', rashod: '600', rashodUnit: 'm3/h' as const }
    const w = mvsWarnings(f)
    expect(w.some((t) => t.includes('1.26'))).toBe(true)
    expect(w.some((t) => t.includes('1.11'))).toBe(true)
    expect(mvsWarnings({ ...f, mvs: false })).toEqual([])
  })

  it('ОЛ: ТТ МВС и ТТ МВК взаимоисключающие, SN расчётный не ниже 10000', async () => {
    const form = ref({ ...makeDefaultKnsSurvey(), mvk: true, npodzManual: '4000' })
    const s = useKnsSurvey(form)
    s.setMvs(true)
    await nextTick()
    expect(form.value.mvk).toBe(false)
    expect(form.value.vzmuch).toBe(true)
    expect(s.sn.value).toBe(10000)
    s.setMvk(true)
    await nextTick()
    expect(form.value.mvs).toBe(false)
  })
})

// Проект ДНС 165 л/с, выполненный НТТ по СП 32.13330.2018 для «Мосинжпроекта»
// (ИМИП-ДУДС24и-П-В0100-ТКР.02.01.03.ДК) — эталон расчёта по ТТ МВС.
describe('ТТ МВС: расчёт ДНС 165 л/с по проекту', () => {
  const input = {
    flow: 165, flowUnit: 'l/s' as const, dn: 3000, pumpsWorking: 2, inletInvertMm: 6520,
    frameHm: 0.21, minLevelM: 0.846, floatZoneM: 0.65, stepMm: 50,
  }
  it('Vраб = 297·5/60 = 24,75 м³, h = 3,501 м, Нподз = 11,727 → 11 750 мм', () => {
    const d = computeDepth(input)
    expect(d.vMin).toBeCloseTo(24.75, 9)
    expect(d.hRab).toBeCloseTo(3.501, 3)
    expect(d.npodzMm).toBe(11750)
  })
  it('фактических пусков в час Z = 594 / (24,75·4·2) = 3', () => {
    expect(computeDepth(input).startsPerHour).toBeCloseTo(3, 9)
  })
  it('по листу ОЛ (зона поплавков 0,3, шаг 100) было бы 11 400 мм', () => {
    expect(computeDepth({ ...input, floatZoneM: undefined, stepMm: undefined }).npodzMm).toBe(11400)
  })
  it('напор: 3,70 на выходе + подъём 11,75 − 1,056 − 4,21 = 6,484 + 2 м потерь ≈ 12,2 м проекта', () => {
    const lift = stationLiftM(11750, 4210, 0.21 + 0.846)
    expect(lift).toBeCloseTo(6.484, 9)
    expect(3.7 + lift + 2).toBeCloseTo(12.2, 1)
  })
  it('ОЛ по ТТ МВС: глубина считается по проекту, насос — на приток плюс взмучивание', async () => {
    const { usePumpSelection } = await import('@/composables/usePumpSelection')
    const form = ref({
      ...makeDefaultKnsSurvey(), mvk: false, mvs: true, rashod: '165', rashodUnit: 'l/s' as const, dn: '3000',
      nRab: '2', podvLotok: '6520', ramaVys: '0,21', minUroven: '0,846', napLotok: '4210',
    })
    const s = useKnsSurvey(form)
    await nextTick()
    expect(s.depthMm.value).toBe(11750)
    expect(s.internalLossesM.value).toBe(2)
    expect(usePumpSelection(form).stirringLps.value).toBeCloseTo(5.2, 9)
  })
})

describe('предельная глубина НС 14,2 м (данные завода 2026-11-28)', () => {
  const ok = { ...makeDefaultKnsSurvey(), dn: '3000', podvLotok: '9000', rashod: '20', nRab: '1' }
  it('глубже 14 200 мм — расчёт не создаётся', () => {
    expect(KNS_MAX_DEPTH_MM).toBe(14200)
    const s = useKnsSurvey(ref({ ...ok, npodzManual: '14250' }))
    expect(s.depthTooDeep.value).toBe(true)
    expect(s.canCreate.value).toBe(false)
  })
  it('ровно 14 200 мм — можно', () => {
    const s = useKnsSurvey(ref({ ...ok, npodzManual: '14200' }))
    expect(s.depthTooDeep.value).toBe(false)
    expect(s.canCreate.value).toBe(true)
  })
})
