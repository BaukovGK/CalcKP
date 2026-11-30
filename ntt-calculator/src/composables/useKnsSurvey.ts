import { computed, ref, watch, type Ref } from 'vue'
import {
  checkValveCount,
  convertFlowText,
  formatFlow,
  fromLps,
  toLps,
  pressureGateValveCount,
  computeDepth,
  gateValveCount,
  mvkPressureGateMin,
  pipeGradeName,
  snByDepth,
  snDesignation,
  stationLiftM,
  DEFAULT_FRAME_H_M,
  DEFAULT_MIN_LEVEL_M,
  KNS_MAX_DEPTH_MM,
} from '@/engines/survey-kns'
import { tryEvalExpr } from '@/engines/expr'
import { usePipeOverride } from './usePipeOverride'
import type { KnsSurveyForm } from '@/types/survey'
import { mvkFormPatch, mvkMinDiameterMm } from '@/engines/mvk'
import { MVS_DEPTH_STEP_MM, MVS_FLOAT_ZONE_M, MVS_INTERNAL_LOSSES_M, MVS_MIN_SN, mvsFormPatch, mvsWarnings } from '@/engines/mvs'

/**
 * Производные величины опросного листа КНС.
 *
 * Вся арифметика — в `engines/survey-kns.ts` (чистые функции, покрыты тестами);
 * здесь только реактивная обвязка. Разделение намеренное: движок обязан
 * оставаться тестируемым без Vue.
 */
export function useKnsSurvey(form: Ref<KnsSurveyForm>, pumpFlowM3h?: Ref<number | null>) {
  const num = (s: string): number | null => tryEvalExpr(s)

  const mvkMinDn = computed(() => mvkMinDiameterMm(num(form.value.nRab) ?? 1))

  // Смена единиц расхода пересчитывает само значение: воды столько же, в
  // новых единицах (25,13 л/с → 90,47 м³/ч). Раньше менялась только подпись —
  // и расход тихо становился в 3,6 раза меньше или больше.
  //
  // Пересчёт идёт от ТОЧНОГО значения последнего ручного ввода (в л/с), а не
  // от показанного округлённого: цепочка л/с → м³/ч → м³/сут иначе копила бы
  // ошибку округления (2171,28 вместо 2171,23).
  const anchorLps = ref<number | null>(null)
  let convertedText: string | null = null

  watch(
    () => form.value.rashod,
    (raw) => {
      if (raw === convertedText) return // это наш пересчёт, а не ввод
      convertedText = null
      const v = num(raw)
      anchorLps.value = v == null ? null : toLps(v, form.value.rashodUnit)
    },
    { immediate: true },
  )

  watch(
    () => form.value.rashodUnit,
    (to, from) => {
      let text = anchorLps.value != null ? formatFlow(fromLps(anchorLps.value, to)) : convertFlowText(form.value.rashod, from, to)
      if (text == null) return
      if (anchorLps.value != null) {
        const exactOver = Number((anchorLps.value * 86.4).toPrecision(12)) > 200
        const roundedOver = Number((toLps(num(text) ?? 0, to) * 86.4).toPrecision(12)) > 200
        const exactUnder = Number((anchorLps.value * 86.4).toPrecision(12)) < 200
        const roundedUnder = Number((toLps(num(text) ?? 0, to) * 86.4).toPrecision(12)) < 200
        if (exactOver !== roundedOver || exactUnder !== roundedUnder) text = String(Number(fromLps(anchorLps.value, to).toPrecision(12))).replace('.', ',')
      }
      convertedText = text
      form.value.rashod = text
    },
  )

  // Порог проверяется по точному вводу: 200 м³/сут → 8,33 м³/ч меняет
  // только отображение, но не обязательность прибора.
  const capacityM3day = computed(() => anchorLps.value == null ? null : Number((anchorLps.value * 86.4).toPrecision(12)))
  const mvkFlowMeter = computed(() => form.value.mvk && (capacityM3day.value ?? 0) > 200)
  const flowMeterNotNeeded = computed(() => capacityM3day.value != null && capacityM3day.value >= 0 && capacityM3day.value < 200)
  /** Нажатие МВК меняет связанные поля до сохранения или чтения формы. */
  function setMvk(enabled: boolean) {
    const patch = mvkFormPatch({ ...form.value, mvk: enabled, ...(enabled ? { mvs: false } : {}) }, capacityM3day.value ?? undefined)
    Object.assign(form.value, { mvk: enabled }, enabled ? { mvs: false } : {}, patch)
  }
  /** То же для ТТ МВС; включение снимает ТТ МВК (engines/mvs.ts). */
  function setMvs(enabled: boolean) {
    const next = { ...form.value, mvs: enabled, ...(enabled ? { mvk: false } : {}) }
    Object.assign(form.value, { mvs: enabled }, enabled ? { mvk: false } : {}, mvsFormPatch(next))
  }
  /** Предупреждения ТТ МВС (число рабочих насосов, производительность). */
  const mvsNotes = computed(() => mvsWarnings(form.value))
  watch([form, capacityM3day], () => {
    const patch = { ...mvkFormPatch(form.value, capacityM3day.value ?? undefined), ...mvsFormPatch(form.value) }
    for (const key of Object.keys(patch) as (keyof KnsSurveyForm)[]) {
      if (form.value[key] !== patch[key]) Object.assign(form.value, { [key]: patch[key] })
    }
  }, { deep: true, immediate: true })

  // DN, поднятый правилом МВК до минимума, следует за минимумом и вниз: 2+1 →
  // 1+1 возвращает 2800 → 2500. Раньше диаметр подстраивался только вверх
  // (замечания 2026-11-27, п. 4). Выбранный руками DN выше минимума не трогается.
  watch(mvkMinDn, (now, before) => {
    if (form.value.mvk && before != null && now < before && num(form.value.dn) === before) {
      form.value.dn = String(now)
    }
  })

  /** Рама насосов и мин. уровень по паспорту насоса — поля ОЛ (N50, N47). */
  const frameHm = computed(() => num(form.value.ramaVys ?? '') ?? DEFAULT_FRAME_H_M)
  const minLevelM = computed(() => num(form.value.minUroven ?? '') ?? DEFAULT_MIN_LEVEL_M)

  // ТТ МВС — расчёт по проекту ДНС 165 л/с (ИМИП-ДУДС24и-П-В0100-ТКР.02.01.03.ДК):
  // зона поплавков 0,65 м и округление Нподз до 50 мм (engines/mvs.ts).
  const depthInput = () => ({
    flow: num(form.value.rashod) ?? 0,
    flowUnit: form.value.rashodUnit,
    dn: num(form.value.dn) ?? 0,
    pumpsWorking: num(form.value.nRab) ?? 1,
    inletInvertMm: num(form.value.podvLotok),
    frameHm: frameHm.value,
    minLevelM: minLevelM.value,
    ...(form.value.mvs ? { floatZoneM: MVS_FLOAT_ZONE_M, stepMm: MVS_DEPTH_STEP_MM } : {}),
  })

  /**
   * Глубина по притоку — без поправки на подобранный насос. От неё подъём
   * для подбора насоса: иначе насос и глубина зависели бы друг от друга по
   * кругу (глубина → напор → насос → расход → глубина).
   */
  const depthByInflow = computed(() => computeDepth(depthInput()))

  /** Подбор глубины — фирменная механика ОЛ (live-панель прототипа). */
  // По ТТ МВС рабочий объём — 5-минутная подача одного насоса в расчётной
  // точке Q/n, как в проекте ДНС (Vраб = 297·5/60), а не по кривой насоса.
  const depthByPump = computed(() => !form.value.mvs && (pumpFlowM3h?.value ?? 0) > 0)
  const depth = computed(() =>
    depthByPump.value ? computeDepth({ ...depthInput(), pumpFlowLps: pumpFlowM3h!.value! / 3.6 }) : depthByInflow.value,
  )

  /**
   * Подъём от дна до лотка напорного, м — добавка к напору на выходе из КНС
   * при подборе насоса (`stationLiftM`).
   */
  const liftM = computed(() =>
    stationLiftM(num(form.value.npodzManual) ?? depthByInflow.value.npodzMm, num(form.value.napLotok), frameHm.value + minLevelM.value),
  )

  /** Потери напора внутри станции, м: по ТТ МВС — 2 м, как в проекте ДНС. */
  const internalLossesM = computed(() => (form.value.mvs ? MVS_INTERNAL_LOSSES_M : 0))

  /** Итоговая глубина: ручной ввод перекрывает расчётную. */
  const depthMm = computed<number | null>(() => num(form.value.npodzManual) ?? depth.value.npodzMm)

  const depthOverridden = computed(() => num(form.value.npodzManual) != null)

  // ── PN / SN: вычисляемые с override (решение дизайн-сессии) ──

  const snCalc = computed(() =>
    depthMm.value == null
      ? null
      // ТТ МВК жёсткость НЕ меняет — только её обозначение в марке трубы.
      // ТТ МВС требуют не ниже 10 000 Па при любой глубине (п. 1.36).
      : Math.max(snByDepth(depthMm.value, { underRoadway: form.value.underRoadway }), form.value.mvs ? MVS_MIN_SN : 0),
  )

  const { sn, pn } = usePipeOverride(form, snCalc)

  /** Марка трубы корпуса: PN здесь — из ОЛ, а не подобранная (ТЗ §9.4). */
  const pipeGrade = computed(() => {
    const dn = num(form.value.dn)
    if (dn == null || sn.value == null) return null
    return pipeGradeName(dn, pn.value, sn.value, { mvk: form.value.mvk })
  })

  /**
   * Марка БЕЗ префикса «Труба» — так в прототипе: подпись карточки уже
   * говорит, что это труба корпуса. Полное наименование (с префиксом) нужно
   * только строке расчёта — там оно ключ поиска цены.
   */
  const pipeMark = computed(() => pipeGrade.value?.replace(/^Труба\s+/, '') ?? null)

  /**
   * Пояснение расчёта — формулировка прототипа:
   * «расчётные: глубина 11 600 мм → SN 10000 · ТТ МВК».
   */
  const snExplain = computed(() => {
    if (depthMm.value == null || sn.value == null) return null
    const d = depthMm.value.toLocaleString('ru-RU')
    const flags = [
      form.value.underRoadway ? 'проезжая часть' : null,
      form.value.mvk ? 'ТТ МВК' : null,
      form.value.mvs ? 'ТТ МВС: не ниже SN 10000' : null,
    ].filter(Boolean)
    const tail = flags.length ? ` · ${flags.join(' · ')}` : ''
    // По ТТ МВК та же труба маркируется 8000 или 12000, и марка над этой
    // строкой показывает обозначение: без второй цифры «SN 10000» под
    // «…-12000» читается как расхождение, а это одна и та же ступень.
    const label = snDesignation(sn.value, { mvk: form.value.mvk })
    const mark = label !== sn.value ? ` · в марке ${label}` : ''
    return `расчётные: глубина ${d} мм → SN ${sn.value}${mark}${tail}`
  })

  // ── Арматура: вычисляемая с override ──

  // Задвижка на подводящем есть всегда — по одной на подводящий.
  const gatesCalc = computed(() => gateValveCount(num(form.value.podvKol) ?? 0))
  const gates = computed(() => num(form.value.zadvManual) ?? gatesCalc.value)
  const gatesOverridden = computed(() => num(form.value.zadvManual) != null)

  // Напорная сторона: по схеме завода там ЗАДВИЖКИ, а не шаровые краны —
  // на стояке каждого установленного насоса и на каждом отводящем патрубке.
  // Ключ формы остался прежним (kranManual): переименование осиротило бы
  // сохранённые опросные листы, а значение он несёт то же — ручной override.
  const pressureGatesCalc = computed(() =>
    pressureGateValveCount(
      num(form.value.nRab) ?? 0,
      num(form.value.nRez) ?? 0,
      num(form.value.napKol) ?? 0,
      { mvk: form.value.mvk },
    ),
  )
  const pressureGates = computed(() => num(form.value.kranManual) ?? pressureGatesCalc.value)
  const pressureGatesOverridden = computed(() => num(form.value.kranManual) != null)

  // Обратные клапаны — по одному на установленный насос (включая резервный).
  const checkValvesCalc = computed(() =>
    checkValveCount(num(form.value.nRab) ?? 0, num(form.value.nRez) ?? 0),
  )
  const checkValves = computed(() => num(form.value.klapanManual) ?? checkValvesCalc.value)
  const checkValvesOverridden = computed(() => num(form.value.klapanManual) != null)

  // Формулировки разбивки — как в прототипе: он объясняет смысл, а не
  // повторяет арифметику («по кол-ву подводящих патрубков = 1»).
  const gatesExplain = computed(() => `по кол-ву подводящих патрубков = ${gatesCalc.value}`)
  const pressureGatesExplain = computed(() => {
    const base = (num(form.value.nRab) ?? 0) + (num(form.value.nRez) ?? 0) + (num(form.value.napKol) ?? 0)
    const scheme = `насосов (${form.value.nRab}+${form.value.nRez}) + отводящих ${form.value.napKol} = ${base}`
    const mvkMin = form.value.mvk && pressureGatesCalc.value > base
      ? ` → ТТ МВК: не меньше ${mvkPressureGateMin(num(form.value.nRab) ?? 1)} с задвижками коллектора = ${pressureGatesCalc.value}`
      : ''
    return scheme + mvkMin + (form.value.emergency ? ' · плюс задвижка аварийной линии' : '')
  })
  const checkValvesExplain = computed(
    () => `по одному на установленный насос = ${checkValvesCalc.value}`,
  )

  // ── Полный габарит и мини-превью изделия ──

  const fullHeightMm = computed<number | null>(() =>
    depthMm.value == null ? null : depthMm.value + (num(form.value.vozv) ?? 0),
  )

  /** Заголовок изделия. Разряды пробелами — как в прототипе: «КНС 3 000×11 900 мм». */
  const title = computed(() => {
    const dn = num(form.value.dn)
    if (dn == null || fullHeightMm.value == null) return 'КНС'
    const f = (n: number) => n.toLocaleString('ru-RU')
    return `КНС ${f(dn)}×${f(fullHeightMm.value)} мм`
  })

  /** Обязательные поля: без них «Создать расчёт» заблокирована. */
  const missingRequired = computed<string[]>(() => {
    const miss: string[] = []
    if (num(form.value.dn) == null) miss.push('DN корпуса')
    if (num(form.value.podvLotok) == null) miss.push('глубина лотка подводящего')
    if (num(form.value.rashod) == null) miss.push('рабочий расход')
    if ((num(form.value.nRab) ?? 0) < 1) miss.push('кол-во рабочих насосов')
    if (depthMm.value == null) miss.push('глубина подземной части')
    return miss
  })

  /** Глубина больше предельной 14,2 м — завод такую станцию не делает. */
  const depthTooDeep = computed(() => depthMm.value != null && depthMm.value > KNS_MAX_DEPTH_MM)

  const canCreate = computed(() => missingRequired.value.length === 0 && !depthTooDeep.value)

  return {
    depthTooDeep,
    depthByPump,
    internalLossesM,
    frameHm,
    minLevelM,
    setMvs,
    mvsNotes,
    liftM,
    setMvk,
    mvkMinDn,
    mvkFlowMeter,
    flowMeterNotNeeded,
    capacityM3day,
    depth,
    depthMm,
    depthOverridden,
    snCalc,
    sn,
    pn,
    pipeGrade,
    pipeMark,
    snExplain,
    gates,
    gatesCalc,
    gatesOverridden,
    gatesExplain,
    pressureGates,
    pressureGatesCalc,
    pressureGatesOverridden,
    pressureGatesExplain,
    checkValves,
    checkValvesCalc,
    checkValvesOverridden,
    checkValvesExplain,
    fullHeightMm,
    title,
    missingRequired,
    canCreate,
  }
}
