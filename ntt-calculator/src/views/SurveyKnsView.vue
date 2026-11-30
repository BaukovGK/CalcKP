<template>
  <div class="ol">
    <!-- ── Топбар ── -->
    <header class="topbar">
      <div class="tb-l">
        <RouterLink class="tb-lnk" :to="backTarget">{{ backLabel }}</RouterLink>
        <span class="tb-title">Опросный лист — насосная станция</span>
        <span class="tb-sub">заявка {{ form.zayavka }} · черновик валиден в любом порядке</span>
      </div>
      <div class="tb-r">
        <!-- Статус — настоящий: раньше здесь стояли часы открытия страницы с
             подписью «сохранено», хотя не сохранялось ничего. -->
        <span v-hint.plain="sync.error.value" class="ol-draft" :class="`ol-draft--${sync.status.value}`">
          {{ syncLabel }}
        </span>
        <RouterLink v-if="estimateId" class="ol-lnk" :to="{ name: 'calculator', params: { id: estimateId } }">
          → Расчёт
        </RouterLink>
        <BugReportButton compact />
        <ThemeToggle compact />
      </div>
    </header>

    <div class="ol-body">
      <!-- ── Степпер секций ── -->
      <nav class="ol-steps">
        <button
          v-for="sec in SECTIONS"
          :key="sec.n"
          class="ol-step"
          :class="{ 'is-active': activeSec === sec.n }"
          @click="goSection(sec.n)"
        >
          <!-- ✓ секция заполнена · ● есть незаполненные обязательные -->
          <span class="ol-step-m" :class="secDone(sec.n) ? 'ok' : 'todo'">{{ secDone(sec.n) ? '✓' : '●' }}</span>
          <span class="ol-step-t">{{ sec.title }}</span>
        </button>
        <p class="ol-steps-hint">Секции заполняются в любом порядке. ● — есть незаполненные обязательные.</p>
      </nav>

      <!-- ── Форма ── -->
      <main ref="formEl" class="ol-form" @scroll="onScroll">
        <!-- 1. Общие -->
        <section :id="'sec-1'" class="ol-sec">
          <h2 class="ol-h">1 · Общие</h2>
          <div class="ol-grid">
            <label class="fld fld--3"><span v-hint="H.zayavka">№ заявки ОЛ</span><input v-model="form.zayavka" /></label>
            <label class="fld fld--3"><span v-hint="H.tipNs">Тип НС</span>
              <select v-model="form.tipNs">
                <option v-for="t in NS_TYPES" :key="t">{{ t }}</option>
              </select>
            </label>
            <label class="fld fld--3"><span v-hint="H.stadiya">Стадия проекта</span>
              <select v-model="form.stadiya"><option v-for="t in STAGES" :key="t">{{ t }}</option></select>
            </label>
            <label class="fld fld--3"><span v-hint="H.data">Дата</span><input v-model="form.data" /></label>
            <label class="fld fld--4"><span v-hint="H.zakazchik">Заказчик</span><input v-model="form.zakazchik" /></label>
            <label class="fld fld--5"><span v-hint="H.obekt">Объект</span><input v-model="form.obekt" /></label>
            <label class="fld fld--3"><span v-hint="H.region">Регион</span><input v-model="form.region" /></label>
          </div>
        </section>

        <!-- 2. Тип изделия -->
        <section :id="'sec-2'" class="ol-sec">
          <h2 class="ol-h">2 · Тип изделия</h2>
          <DeviceTypeSection
            :model-value="deviceType"
            :types="deviceTypes"
            :can-change="canChangeType"
            :project-title="projectTitle"
            @update:model-value="$emit('update:deviceType', $event)"
          />
        
          <!-- Диаметр и два признака корпуса — одной строкой: признаки влияют
               на жёсткость и марку трубы, то есть читаются вместе с DN. -->
          <div class="ol-grid ol-grid--mid">
            <label class="fld fld--3"><span v-hint="H.dn">DN корпуса, мм</span>
              <select v-model="form.dn"><option v-for="d in DN_LIST" :key="d" :disabled="form.mvk && Number(d) < s.mvkMinDn.value">{{ d }}</option></select>
            </label>
            <ToggleYesNo v-model="form.underRoadway" :hint="H.underRoadway" label="Под проезжей частью" stacked class="fld--3" />
            <ToggleYesNo :model-value="form.mvk" :hint="H.mvk" label="По ТТ МВК" stacked class="fld--3" @update:model-value="s.setMvk" />
            <ToggleYesNo :model-value="form.mvs" :hint="H.mvs" label="По ТТ МВС" stacked class="fld--3" @update:model-value="s.setMvs" />
          </div>
          <div v-if="form.mvk" class="ol-grid">
            <label class="fld fld--3"><span v-hint="H.ploshchadki">Площадок обслуживания</span>
              <input v-model="form.ploshchadki" class="num" placeholder="1" /></label>
          </div>

          <div v-if="form.mvs" class="ol-card" data-testid="mvs-requirements">
            <div class="ol-card-h">Комплектация по ТТ ГУП «Мосводосток»</div>
            <p class="ol-explain">Корпус не ниже SN 10000 при любой глубине (п. 1.36), верх утеплён на глубину
              промерзания (1.37). Обязательны: контейнерная решётка (корзина) из нержавеющей стали (1.16),
              трубопроводы взмучивания по числу напорных (1.17), фланцевые резиновые компенсаторы на
              наружных подводящих и напорных (1.34), уличный антивандальный ШУ IP65 с плавным пуском (2.8, 2.13),
              датчики давления после насосов и погружной датчик уровня (3.1).</p>
            <p class="ol-explain">Глубина — как в проекте ДНС 165 л/с по СП 32.13330.2018 (п. 8.2.15): рабочий объём —
              5-минутная подача одного насоса в расчётной точке Q/n; над минимальным уровнем — зона поплавков 0,65 м;
              Нподз округляется до 50 мм. Насос подбирается на приток плюс взмучивание (2,6 л/с на работающий насос)
              и напор «на выходе» + подъём от уровня отключения + 2 м потерь в станции.
              Компенсаторов в прайсе нет — их строки «красные» до ввода цены.</p>
            <p v-for="w in s.mvsNotes.value" :key="w" class="ol-pick ol-pick--warn">{{ w }}</p>
          </div>

          <div v-if="form.mvk" class="ol-card" data-testid="mvk-requirements">
            <div class="ol-card-h">Комплектация по СТО МВК</div>
            <p class="ol-explain">Корпус от {{ s.mvkMinDn.value }} мм (1+1 — 2500 мм, 2+1 — 2800 мм).
              Обязательны: механическая приточно-вытяжная вентиляция из нержавеющей стали,
              ШУ с плавным пуском, датчик давления с боковой врезкой, датчик уровня в
              перфорированном футляре до 0.000, аварийная линия с Рот-гайкой, нержавеющая
              корзина, шиберная задвижка со штоком до 0.000, откидные люки площадки
              из нержавеющей стали и перехватывающее устройство.</p>
            <p class="ol-explain">Электромагнитный расходомер нужен при производительности больше 200 м³/сут — в корпусе
              или в отдельной камере. Вентиляция, площадка, поручень, люки и перехватывающее устройство считаются
              материалами и работами, как в листе КНС: металл — по образцу ОЛ3487 на площадку, правится в расчёте.
              Задвижек напорной стороны — не меньше 5 (1+1) или 7 (2+1).</p>
          </div>

          <!-- Труба корпуса: PN/SN вычисляются, не задаются -->
          <div class="ol-card">
            <div class="ol-card-h"><span v-hint="H.pipeCard">Труба корпуса</span> <span class="f-mark">ƒ</span></div>
            <!-- Марка без префикса «Труба» — как в прототипе: подпись карточки
                 уже говорит, что это труба корпуса. -->
            <div v-if="s.pipeMark.value" class="ol-grade">{{ s.pipeMark.value }}</div>
            <div v-else class="ol-grade ol-grade--empty">— укажите DN и глубину</div>
            <div v-if="s.snExplain.value" class="ol-explain">{{ s.snExplain.value }}</div>

            <!-- Цена трубы договорная и в прайсе её нет: даётся здесь, на
                 экране изделия, и связана с ценой строки трубы в расчёте в обе
                 стороны — правка там вернётся сюда. -->
            <div class="ol-grid ol-grid--mid">
              <label class="fld"><span v-hint="H.pipePrice">Цена трубы, ₽/м.п.</span>
                <input v-model="form.pipePrice" class="num" placeholder="договорная — введите" />
              </label>
              <div class="ol-pick ol-pick--bottom" :class="{ 'ol-pick--warn': !pipePriceValue }">{{ pipeCostHint }}</div>
            </div>

            <label class="ol-chk">
              <input v-model="form.pipeManual" type="checkbox" />
              <span v-hint="H.pipeManual">дополнительные параметры трубы</span>
            </label>

            <div v-if="form.pipeManual" class="ol-manual">
              <label class="fld fld--3"><span v-hint="H.pnManual">PN, МПа</span>
                <select v-model="form.pnManual"><option value="">расчётное</option><option v-for="p in PN_LIST" :key="p">{{ p }}</option></select>
              </label>
              <label class="fld fld--3"><span v-hint="H.snManual">SN, Па</span>
                <select v-model="form.snManual">
                  <option value="">расчётное</option>
                  <!-- Подпись — обозначение (по ТТ МВК 8000 и 12000), значение —
                       расчётная жёсткость: по ней вес трубы и трудоёмкость. -->
                  <option v-for="o in snOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
                  <!-- Выбранное до правила завода (1250, 2500) видно, пока не сменят. -->
                  <option v-if="legacySnManual(form.snManual)" :value="form.snManual">{{ snManualLabel(form.snManual, form.mvk) }} (вручную)</option>
                </select>
              </label>
              <!-- Своё значение SN — как в листе ОЛ, где жёсткость вводится руками
                   (ячейка E22); замечания экспертов 2026-11-27. -->
              <label class="fld fld--3"><span v-hint="H.snOwn">SN вручную, Па</span>
                <input v-model="snOwn" class="num" placeholder="напр. 8000" />
              </label>
              <!-- Возвышение, исполнение и теплоизоляция живут здесь же: это
                   такие же типовые величины, что PN и SN, и трогают их так же
                   редко. Глубина показывается только при включённой
                   теплоизоляции — иначе она ни на что не влияет. -->
              <!-- Подписи короткие намеренно: в ячейку на три колонки длинная
                   переносится на вторую строку, и поле ввода опускается ниже
                   соседних — ряд снова разъезжается. -->
              <label class="fld fld--3"><span v-hint="H.vozv">Возвышение, мм</span>
                <input v-model="form.vozv" class="num" :placeholder="String(ELEVATION_DEFAULT_MM)" />
              </label>
              <label class="fld fld--3"><span v-hint="H.ispolnenie">Исполнение обечайки</span>
                <select v-model="form.ispolnenie">
                  <option value="частями">Труба частями</option>
                  <option value="целая">Целая труба</option>
                </select>
              </label>
              <ToggleYesNo v-model="form.insulation" :hint="H.insulation" label="Теплоизоляция" stacked class="fld--3" />
              <label v-if="form.insulation" class="fld fld--3"><span v-hint="H.tiGlubina">Глубина ТИ, мм</span>
                <input v-model="form.tiGlubina" class="num" :placeholder="String(TI_DEPTH_DEFAULT_MM)" />
              </label>
              <div v-if="legacySnManual(form.snManual)" class="ol-pick ol-pick--warn fld--12">
                SN {{ form.snManual }} введён вручную: так и пойдёт в марку трубы, а вес погонного метра ищется в справочнике по этой жёсткости — нет её там, строка трубы останется без веса. Типовые ступени завода — SN {{ snOptions[0]?.label }} и {{ snOptions[1]?.label }}.
              </div>
              <button class="ol-reset fld--12" @click="resetPipe">вернуть расчётные параметры</button>
            </div>
          </div>

          <!-- Что из свёрнутого меняет состав расчёта — видно и без раскрытия. -->
          <div v-if="form.ispolnenie === 'частями'" class="ol-explain">
            Труба частями: в расчёт добавятся сегменты (длины разносите вручную)
            и ламинирование стыков по Мс из справочника.
          </div>
          <div v-if="!form.insulation" class="ol-explain">Теплоизоляция выключена.</div>
        </section>

        <!-- 3. Насосное оборудование -->
        <section :id="'sec-3'" class="ol-sec">
          <h2 class="ol-h">3 · Насосное оборудование</h2>
          <!-- Две строки: сверху то, что задаёт рабочую точку (расход и напор),
               снизу — сколько насосов её обслуживают. -->
          <div class="ol-grid">
            <label class="fld fld--4"><span v-hint="H.rashod">Рабочий расход</span>
              <div class="ol-unit">
                <input v-model="form.rashod" class="num" />
                <select v-model="form.rashodUnit" class="ol-unit-sel">
                  <option value="l/s">л/с</option>
                  <option value="m3/h">м³/ч</option>
                  <option value="m3/day">м³/сут</option>
                </select>
              </div>
            </label>
            <label class="fld fld--4"><span v-hint="H.napor">Расчётный напор на выходе из КНС, м</span><input v-model="form.napor" class="num" /></label>
          </div>

          <div class="ol-grid">
            <label class="fld fld--4"><span v-hint="H.nRab">Рабочих насосов</span><input v-model="form.nRab" class="num" /></label>
            <label class="fld fld--4"><span v-hint="H.nRez">Резервных насосов</span><input v-model="form.nRez" class="num" /></label>
            <!-- «На склад» — формулировка опросного листа завода: эти насосы
                 в станцию не ставятся и в обвязку не входят. -->
            <label class="fld fld--4"><span v-hint="H.nZap">Запасных на склад</span><input v-model="form.nZap" class="num" /></label>
          </div>

          <div class="ol-grid">
            <label class="fld fld--8"><span v-hint="H.marka">Марка насосов</span>
              <!-- Выбор из подобранных: по умолчанию оптимальный, но инженер
                   может взять другой — в том числе отсечённый по запасу. -->
              <select v-if="hasPumpChoices" :value="pumpChoice" @change="onPumpChoice">
                <option value="">
                  автоматически{{ p.pumpModelCalc.value ? ` — ${p.pumpModelCalc.value}` : '' }}
                </option>
                <optgroup v-if="p.choices.value.fitting.length" label="Подходят">
                  <option v-for="c in p.choices.value.fitting" :key="c.name" :value="c.name">
                    {{ p.optionLabel(c) }}
                  </option>
                </optgroup>
                <optgroup
                  v-if="p.choices.value.belowMargin.length"
                  :label="`Напор дают, но запас меньше ${p.marginBand.value?.min ?? 0} м`"
                >
                  <option v-for="c in p.choices.value.belowMargin" :key="c.name" :value="c.name">
                    {{ p.optionLabel(c) }}
                  </option>
                </optgroup>
                <option value="__manual">ввести вручную…</option>
              </select>
              <input
                v-if="!hasPumpChoices || manualPump"
                v-model="form.marka"
                :placeholder="p.pumpModelCalc.value ?? 'подберётся по расходу и напору'"
              />
              <span v-if="p.pumpExplain.value" class="ol-pick" :class="{ 'ol-pick--warn': !p.pumpModelCalc.value && p.ready.value && !p.loading.value }">
                {{ p.pumpExplain.value }}
                <button
                  v-if="p.pumpModelCalc.value && p.pumpModelOverridden.value"
                  type="button" class="ol-pick-btn" @click="p.resetToCalculated"
                >вернуть подобранную</button>
              </span>
              <span v-if="p.alternativesExplain.value" class="ol-pick">{{ p.alternativesExplain.value }}</span>
            </label>
            <!-- Цена насоса: по умолчанию — позиция прайса по марке (её вносит
                 закупка), поле её перекрывает. Связано с ценой строки насоса в
                 расчёте в обе стороны. -->
            <label class="fld fld--4"><span v-hint="H.pumpPrice">Цена насоса, ₽/шт</span>
              <input v-model="form.pumpPrice" class="num" :placeholder="pumpCatalogPrice != null ? fmtInt(pumpCatalogPrice) : 'нет в прайсе'" />
              <span class="ol-pick" :class="{ 'ol-pick--warn': pumpPriceMissing }">{{ pumpPriceHint }}</span>
            </label>
          </div>
          <!-- Из тех. паспорта насоса — как в листе ОЛ (N47, N50, E58). -->
          <div class="ol-grid">
            <label class="fld fld--4"><span v-hint="H.minUroven">Мин. уровень по паспорту, м</span>
              <input v-model="form.minUroven" class="num" placeholder="0,627" /></label>
            <label class="fld fld--4"><span v-hint="H.ramaVys">Высота рамы насосов, м</span>
              <input v-model="form.ramaVys" class="num" placeholder="0,16" /></label>
            <label class="fld fld--4"><span v-hint="H.atm">ДУ трубной муфты (АТМ), мм</span>
              <input v-model="form.atm" class="num" :placeholder="p.selection.value?.pump?.nozzleDiameterMm != null ? String(p.selection.value.pump.nozzleDiameterMm) : '—'" /></label>
          </div>

          <!-- Корзина и дробилка — два тумблера: бывает и то, и другое сразу.
               Одним селектом это выражалось значением «обе», которое читалось
               хуже двух тумблеров. Хотя бы одно есть всегда: выключить
               последнее — значит выбрать другое. -->
          <div class="ol-grid ol-grid--mid">
            <ToggleYesNo v-model="hasBasket" :required="form.mvk || form.mvs" :hint="H.basket" label="Корзина" stacked class="fld--3" />
            <ToggleYesNo v-model="hasGrinder" :hint="H.grinder" label="Дробилка" stacked class="fld--3" />
            <ToggleYesNo v-model="form.vzryv" :hint="H.vzryv" label="Взрывозащита" stacked class="fld--3" />
          </div>
          <div v-if="hasGrinder" class="ol-explain">
            Канал, площадка, направляющие и подвес дробилки считаются по
            эталону. Сам измельчитель подберите по притоку и добавьте в
            «Оборудование» из каталога.
          </div>
        </section>

        <!-- 4. Патрубки -->
        <section :id="'sec-4'" class="ol-sec">
          <h2 class="ol-h">4 · Патрубки</h2>
          <!-- Ряд DN патрубков — подсказки при вводе; вне ряда поле заменит
               значение ближайшим (onDnChange). -->
          <datalist id="nozzle-dn">
            <option v-for="d in NOZZLE_DN_SERIES" :key="d" :value="d" />
          </datalist>
          <div class="ol-cards">
            <div class="ol-card">
              <div class="ol-card-h">Подводящий</div>
              <div class="ol-grid">
                <label class="fld"><span v-hint="H.podvMat">Материал</span>
                  <select v-model="form.podvMat"><option v-for="m in MATERIALS" :key="m">{{ m }}</option></select>
                </label>
                <label class="fld"><span v-hint="H.podvDn">DN, мм</span><input v-model.lazy="form.podvDn" class="num" list="nozzle-dn" @change="onDnChange('podvDn', $event)" /></label>
                <label class="fld"><span v-hint="H.podvKol">Кол-во</span><input v-model="form.podvKol" class="num" /></label>
                <label class="fld"><span v-hint="H.podvLotok">Глубина лотка, мм</span>
                  <input v-model="form.podvLotok" class="num" :class="{ 'is-missing': !form.podvLotok }" />
                </label>
              </div>
            </div>
            <div class="ol-card">
              <div class="ol-card-h">Напорный</div>
              <div class="ol-grid">
                <label class="fld"><span v-hint="H.napMat">Материал</span>
                  <select v-model="form.napMat"><option v-for="m in MATERIALS" :key="m">{{ m }}</option></select>
                </label>
                <label class="fld"><span v-hint="H.napDn">DN, мм</span><input v-model.lazy="form.napDn" class="num" list="nozzle-dn" @change="onDnChange('napDn', $event)" /></label>
                <label class="fld"><span v-hint="H.napKol">Кол-во</span><input v-model="form.napKol" class="num" /></label>
                <label class="fld"><span v-hint="H.napLotok">Глубина лотка, мм</span><input v-model="form.napLotok" class="num" /></label>
              </div>
              <!-- Подсказки гидравлики — подвалом карточки, а не под своими
                   полями: они длиннее поля в несколько строк и, стоя в сетке,
                   раздвигали её так, что вторая строка карточек разъезжалась.
                   DN автоматически не подставляется — он входит в наименования
                   строк расчёта, и молчаливая подмена увела бы ручные цены.
                   Первая строка — проверка DN из листа, как в листе «Гидравл.
                   расчет»; скорость вне 1…2 м/с подсвечена. -->
              <div v-if="p.pipeExplain.value || p.pipingExplain.value" class="ol-card-foot">
                <div v-if="p.pipeExplain.value" :class="{ 'ol-pick--warn': p.pipeWarnings.value.length }">
                  {{ p.pipeExplain.value }}
                </div>
                <div v-for="w in p.pipeWarnings.value" :key="w.code" class="ol-pick--warn">{{ w.message }}</div>
                <div v-if="p.pipingExplain.value">{{ p.pipingExplain.value }}</div>
              </div>
            </div>
          </div>

          <!-- Признак и зависимая от него муфта — одной строкой сетки: муфта
               появляется прямо рядом с тумблером, который её включает. Муфта
               приваривается к трубопроводу, наружу торчит только ответная
               часть; её размер от DN линии не зависит. Тумблера «Арматура на
               подводящем» нет: задвижка на подводящем есть всегда. -->
          <div class="ol-grid ol-grid--mid">
            <ToggleYesNo v-model="form.emergency" :required="form.mvk" :hint="H.emergency" label="Аварийный трубопровод" stacked class="fld--3" />
            <ToggleYesNo v-model="form.vzmuch" :required="form.mvs" :hint="H.vzmuch" label="Трубопровод взмучивания" stacked class="fld--3" />
            <ToggleYesNo v-model="form.kompensatory" :required="form.mvs" :hint="H.kompensatory" label="Резиновые компенсаторы" stacked class="fld--3" />
            <label v-if="form.emergency" class="fld fld--3"><span v-hint="H.muftaGm">Быстросъёмная муфта</span>
              <select v-model="form.muftaGm">
                <option v-for="gm in COUPLING_SIZES" :key="gm" :value="String(gm)">ГМ{{ gm }}</option>
              </select>
            </label>
          </div>

          <!-- Арматура: вычисляется с override -->
          <!-- Арматура считается из числа патрубков и насосов, поэтому свёрнута
               так же, как труба корпуса: итог виден, поля ввода — под флажком. -->
          <div class="ol-card">
            <div class="ol-card-h">
              <span v-hint="H.armatureCard">Арматура</span>
            </div>
            <div class="ol-grade">{{ armatureSummary }}</div>
            <div class="ol-explain">{{ s.gatesExplain.value }} · {{ s.pressureGatesExplain.value }}</div>

            <label class="ol-chk">
              <input v-model="form.armaturaManual" type="checkbox" />
              <span v-hint="H.armatureManual">дополнительные параметры</span>
            </label>

            <div v-if="form.armaturaManual" class="ol-manual">
              <CalcField
                v-model="form.zadvManual"
                :hint="H.zadvManual"
                label="Задвижки — подводящие"
                :calc="s.gatesCalc.value"
                :value="s.gates.value"
                :overridden="s.gatesOverridden.value"
                :explain="s.gatesExplain.value"
              />
              <CalcField
                v-model="form.kranManual"
                :hint="H.kranManual"
                label="Задвижки — напорная сторона"
                :calc="s.pressureGatesCalc.value"
                :value="s.pressureGates.value"
                :overridden="s.pressureGatesOverridden.value"
                :explain="s.pressureGatesExplain.value"
              />
              <CalcField
                v-model="form.klapanManual"
                :hint="H.klapanManual"
                label="Обратные клапаны"
                :calc="s.checkValvesCalc.value"
                :value="s.checkValves.value"
                :overridden="s.checkValvesOverridden.value"
                :explain="s.checkValvesExplain.value"
              />
              <button class="ol-reset fld--12" @click="resetArmature">вернуть расчётные параметры</button>
            </div>
          </div>
        
        </section>

        <!-- 5. Автоматика -->
        <section :id="'sec-5'" class="ol-sec">
          <h2 class="ol-h">5 · Автоматика</h2>
          <!-- Четыре признака — по три колонки: одной строкой и по одним и тем
               же вертикалям, а не свободным потоком, где «Расходомер» отрывался
               на вторую строку. Поля ШУ идут под своим тумблером. -->
          <div class="ol-grid">
            <ToggleYesNo v-model="form.shu" :required="form.mvk || form.mvs" :hint="H.shu" label="Шкаф управления" stacked class="fld--3" />
            <ToggleYesNo v-model="form.datchikiDavl" :required="form.mvk || form.mvs" :hint="H.datchikiDavl" label="Датчики давления" stacked class="fld--3" />
            <ToggleYesNo v-model="form.datchikiUrov" :required="form.mvk || form.mvs" :hint="H.datchikiUrov" label="Датчики уровня" stacked class="fld--3" />
            <ToggleYesNo v-model="form.rashodomer" :unavailable="s.flowMeterNotNeeded.value" :hint="H.rashodomer" label="Расходомер" stacked class="fld--3" />
          </div>
          <div v-if="form.shu" class="ol-grid">
            <label class="fld fld--3"><span v-hint="H.shuTip">Тип ШУ</span>
              <select v-model="form.shuTip"><option>внутренний</option><option>уличный</option></select>
            </label>
            <label class="fld fld--3"><span v-hint="H.shuPusk">Пуск</span>
              <select v-model="form.shuPusk" :disabled="form.mvk || form.mvs"><option>стандартный</option><option>плавный</option><option>ЧП</option></select>
            </label>
          </div>
          <!-- Расходомер меняет не только автоматику: под него в напорном узле
               появляются фланцы, поэтому признак виден и здесь, и в патрубках. -->
          <div v-if="s.flowMeterNotNeeded.value" class="ol-explain">Расход меньше 200 м³/сут — расходомер не нужен и исключён из комплектации.</div>
          <!-- По ТТ МВК расходомер от 200 м³/сут нужен, но не обязательно в
               корпусе НС: по проекту он может стоять в отдельной камере —
               поэтому флажок не заблокирован (замечания 2026-11-27). -->
          <div v-if="s.mvkFlowMeter.value && !form.rashodomer" class="ol-explain">ТТ МВК: расход больше 200 м³/сут — расходомер нужен. Снят флажок — значит, он стоит вне корпуса НС (в отдельной камере) и в расчёт не входит.</div>
          <div v-if="form.rashodomer" class="ol-explain">
            Расходомер: в напорном узле добавятся по два фланца на каждый отводящий патрубок.
          </div>
        
        </section>






        <!-- 6. Доставка: город — из тарифов закупок, стоимость считается по
             таблице ограничений погрузки (engines/delivery.ts); своя
             стоимость перекрывает расчётную. -->
        <section :id="'sec-6'" class="ol-sec" data-testid="delivery-section">
          <h2 class="ol-h">6 · Доставка</h2>
          <div class="ol-grid">
            <label class="fld fld--6 dl-city"><span v-hint="H.deliveryCity">Город доставки</span>
              <select :value="d.rate.value?.id ?? ''" :disabled="d.loading.value" @change="d.selectRate(($event.target as HTMLSelectElement).value)">
                <option value="">{{ d.loading.value ? 'загрузка тарифов…' : '— не выбран —' }}</option>
                <option v-for="o in d.options.value" :key="o.id" :value="o.id">{{ o.label }}</option>
              </select>
            </label>
            <label class="fld fld--6"><span v-hint="H.deliveryCost">Стоимость доставки, ₽</span>
              <input
                v-model="form.deliveryCost"
                class="num"
                :placeholder="d.calcRub.value != null ? fmtInt(d.calcRub.value) : 'введите вручную'"
              />
              <span class="ol-pick" :class="{ 'ol-pick--warn': deliveryWarn }">{{ deliveryHint }}</span>
            </label>
          </div>
          <!-- Своя стоимость — значит, и адрес свой: поле активно только при
               ней. В КП доставка пишется «до <адрес>», без него — до города. -->
          <div class="ol-grid">
            <label class="fld fld--12"><span v-hint="H.deliveryAddress">Адрес доставки</span>
              <input
                v-model="form.deliveryAddress"
                :disabled="d.manualRub.value == null"
                :placeholder="d.manualRub.value == null ? 'доступен при своей стоимости доставки' : 'введите адрес доставки — он пойдёт в КП'"
              />
            </label>
          </div>
          <div class="ol-explain" data-testid="delivery-kp-line">В КП: {{ deliveryKpLine }}</div>
          <div v-if="d.error.value" class="ol-pick ol-pick--warn">{{ d.error.value }}</div>
          <div v-if="d.lostCity.value" class="ol-pick ol-pick--warn">
            Маршрута «{{ d.lostCity.value }}» больше нет в тарифах — выберите город заново.
          </div>

          <div v-if="d.result.value" class="ol-card" data-testid="delivery-breakdown">
            <div class="ol-card-h">
              Машин: {{ d.result.value.plan.total }}
              <span v-if="d.result.value.plan.oversize" class="f-mark">негабарит</span>
            </div>
            <table class="dl-t">
              <tbody>
                <tr v-for="l in d.result.value.lines" :key="l.column">
                  <td>{{ l.label }}</td>
                  <td class="num">{{ l.trucks }} × {{ l.rateRub != null ? fmtInt(l.rateRub) : 'нет ставки' }}</td>
                  <td class="num">{{ l.sumRub != null ? `${fmtInt(l.sumRub)} ₽` : '—' }}</td>
                </tr>
              </tbody>
            </table>
            <div class="ol-explain">{{ deliveryExplain }}</div>
            <div v-if="d.rate.value?.note" class="ol-explain">Примечание маршрута: {{ d.rate.value.note }}</div>
          </div>
        </section>

        <div class="ol-tail" />
      </main>

      <!-- ── Live-панель «Подбор глубины» ── -->
      <aside class="ol-live">
        <div class="ol-live-h">Подбор глубины</div>

        <!-- Порядок как в прототипе: сначала цепочка величин, затем итог. -->
        <dl class="ol-live-vals">
          <div v-for="v in liveValues" :key="v.k" class="ol-live-row">
            <dt><span v-hint="v.hint">{{ v.k }}</span> <span class="ol-f">ƒ</span></dt>
            <dd>{{ v.v }}</dd>
          </div>
        </dl>

        <div class="ol-live-lbl"><span v-hint="H.depth">Рекомендуемая глубина подземной части</span></div>
        <div class="ol-live-npodz">
          {{ s.depthMm.value != null ? fmtInt(s.depthMm.value) : '—' }} <span class="ol-live-u">мм</span>
        </div>
        <div v-if="s.depthOverridden.value" class="ol-live-ovr">ручной ввод</div>

        <div class="ol-live-act">
          <button v-hint="H.acceptDepth" class="ol-btn ol-btn--acc" :disabled="s.depth.value.npodzMm == null" @click="acceptDepth">
            {{ accepted ? 'Принято ✓' : 'Принять' }}
          </button>
          <label class="fld"><span v-hint="H.npodzManual">своя, мм</span><input v-model="form.npodzManual" class="num" placeholder="—" /></label>
        </div>

        <div class="ol-live-h">Изделие</div>
        <div class="ol-live-prev">
          <div class="ol-prev-t">{{ s.title.value }}</div>
          <div class="ol-prev-s">
            подз. {{ s.depthMm.value != null ? fmtInt(s.depthMm.value) : '—' }} мм ·
            {{ form.rashod }} {{ unitLabel }}
          </div>
          <div class="ol-prev-s">
            {{ form.nRab }}+{{ form.nRez }} насоса · {{ blocksOn }} из {{ blocks.length }} блоков включено
          </div>
        </div>

        <p class="ol-live-hint">
          Значения пересчитываются при каждом вводе. Наведите на подпись — увидите формулу.
        </p>

        <div class="ol-live-foot">
          <div v-if="s.missingRequired.value.length" class="ol-hint">
            Заполните: {{ s.missingRequired.value.join(', ') }}
          </div>
          <div v-if="s.depthTooDeep.value" class="ol-hint" data-testid="depth-too-deep">
            Глубина подземной части {{ fmtInt(s.depthMm.value ?? 0) }} мм больше предельной 14 200 мм — увеличьте DN корпуса.
          </div>
          <!-- У существующего изделия сохранять нечего: расчёт следует за ОЛ
               сам (useSurveySync). Вместо кнопки — итог и путь в расчёт. -->
          <template v-if="isEdit">
            <div class="ol-live-price">
              <span class="ol-live-lbl">Цена продажи</span>
              <strong>{{ sync.salePriceRub.value != null ? `${fmtInt(sync.salePriceRub.value)} ₽` : '—' }}</strong>
            </div>
            <template v-if="d.costRub.value != null">
              <div class="ol-live-row" data-testid="delivery-cost">
                <span class="ol-live-lbl">Доставка{{ form.deliveryCity ? ` · ${form.deliveryCity}` : '' }}</span>
                <span>{{ fmtInt(d.costRub.value) }} ₽</span>
              </div>
              <div class="ol-live-price" data-testid="price-with-delivery">
                <span class="ol-live-lbl">С доставкой</span>
                <strong>{{ sync.salePriceRub.value != null ? `${fmtInt(sync.salePriceRub.value + d.costRub.value)} ₽` : '—' }}</strong>
              </div>
            </template>
            <RouterLink class="ol-create ol-create--link" :to="{ name: 'calculator', params: { id: estimateId } }">
              Открыть расчёт →
            </RouterLink>
          </template>
          <button v-else class="ol-create" :disabled="!s.canCreate.value" @click="previewOpen = true">
            Создать расчёт →
          </button>
        </div>
      </aside>
    </div>

    <!-- ── Модал-превью перед материализацией ── -->
    <BaseModal :show="previewOpen" title="Чек-лист" :close-on-backdrop="true" @close="previewOpen = false">
      <template #default>
        <p class="mo-sub">{{ s.title.value }}</p>
        <p class="mo-sub">
          {{ s.pipeGrade.value }} · подз. {{ s.depthMm.value != null ? fmtInt(s.depthMm.value) : '—' }} мм ·
          расход {{ form.rashod }} {{ unitLabel }} · {{ form.nRab }}+{{ form.nRez }} насоса
        </p>
        <ul class="mo-list">
          <li v-for="b in blocks" :key="b.t">
            <span :class="b.on ? 'mo-on' : 'mo-off'">{{ b.on ? '☑' : '☐' }}</span> {{ b.t }}
          </li>
        </ul>
      </template>
      <template #footer>
        <button class="ol-btn" @click="previewOpen = false">Отмена</button>
        <button class="ol-create" :disabled="creating" @click="createEstimate">
          {{ creating ? 'Создаём…' : 'Создать расчёт' }}
        </button>
      </template>
    </BaseModal>

    <ToastHost />
  </div>
</template>

<script setup lang="ts">
import { apiErrorMessage } from '@/utils/api-error'
import ThemeToggle from '@/components/ui/ThemeToggle.vue'
import BugReportButton from '@/components/ui/BugReportButton.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import BaseModal from '@/components/ui/BaseModal.vue'
import ToggleYesNo from '@/components/survey/ToggleYesNo.vue'
import { COMMON_HINTS, KNS_DEPTH_HINTS, KNS_HINTS } from '@/hints/survey'
import DeviceTypeSection from '@/components/survey/DeviceTypeSection.vue'
import type { DeviceType } from '@/api/estimates'
import CalcField from '@/components/survey/CalcField.vue'
import '@/assets/survey-form.css'
import ToastHost from '@/components/ui/ToastHost.vue'
import { useKnsSurvey } from '@/composables/useKnsSurvey'
import { legacySnManual, snManualLabel, snManualOptions } from '@/composables/usePipeOverride'
import { usePumpSelection } from '@/composables/usePumpSelection'
import { useDelivery } from '@/composables/useDelivery'
import { deliveryPlace } from '@/engines/delivery'
import { useSurveySync } from '@/composables/useSurveySync'
import { useCalcTreeStore } from '@/stores/calcTree'
import { pipeLengthM } from '@/engines/formulas'
import { toast } from '@/composables/useToast'
import {
  grinderValue,
  hasBasketIn,
  hasGrinderIn,
  makeDefaultKnsSurvey,
  pickCommon,
  PIPE_MATERIALS,
  type KnsSurveyForm,
  type PipeExecution,
} from '@/types/survey'
import { tryEvalExpr } from '@/engines/expr'
import { acceptDn, NOZZLE_DN_SERIES } from '@/engines/dn-series'
import { COUPLING_SIZES } from '@/engines/pressure-pipe-kit'
import { estimatesApi } from '@/api/estimates'
import { projectsApi } from '@/api/projects'
import { UNIT_NEEDS_PROJECT } from '@/router/guards'
import { KNS_SECTIONS, PUMP_PRICE_CATEGORY, pumpRowName } from '@/engines/template-kns'

/**
 * Ветка КНС единого опросного листа (SurveyView).
 *
 * Три режима — по props:
 *  - создание вне проекта (без props),
 *  - создание в проекте (`projectId`),
 *  - изделие уже есть (`estimateId` + `initial`): ОЛ — основной экран
 *    изделия, каждая правка сама пересобирает и сохраняет расчёт
 *    (useSurveySync → applySurvey стора), ручные правки расчёта переносятся,
 *    конфликты «было → стало» ждут экрана расчёта (Механика §8.3).
 */
const props = defineProps<{
  estimateId?: string | null
  projectId?: string | null
  initial?: Partial<KnsSurveyForm> | null
  surveyRev?: number
  /** Итог расчёта на момент открытия, ₽ — показывается до первого пересчёта. */
  totalRub?: number | null
  /** Сохранённый surveyData — с ним сверяется, есть ли что сохранять. */
  savedSurvey?: Record<string, unknown> | null
  /** Тип изделия и его переключение — секция 2 листа (владелец — SurveyView). */
  deviceType: DeviceType
  deviceTypes: ReadonlyArray<{ value: DeviceType; label: string }>
  canChangeType: boolean
  projectTitle?: string | null
}>()

defineEmits<{ 'update:deviceType': [DeviceType] }>()

const router = useRouter()

const form = ref<KnsSurveyForm>({ ...makeDefaultKnsSurvey(), ...props.initial })
/** Сноски полей листа: что поле значит и что меняет в расчёте (hints/survey.ts). */
const H = { ...COMMON_HINTS, ...KNS_HINTS }
// Производительность подобранного насоса: от неё рабочий объём (глубина),
// а подъём от дна до напорного лотка — в напор подбора насоса.
const pumpFlowM3h = ref<number | null>(null)
const s = useKnsSurvey(form, pumpFlowM3h)
/** Подбор насоса и диаметра напорного — считает сервер (`/api/pump-station`). */
const p = usePumpSelection(form, s.liftM, s.internalLossesM)
watch(() => p.pumpFlowM3h.value, (q) => { pumpFlowM3h.value = q }, { immediate: true })
/**
 * Доставка: корпус едет лёжа, поэтому длина изделия — полная высота КНС
 * (подземная часть + возвышение).
 */
const d = useDelivery(form, {
  dnMm: () => tryEvalExpr(form.value.dn),
  lengthMm: () => s.fullHeightMm.value,
})

const deliveryWarn = computed(
  () => Boolean(form.value.deliveryCity) && d.manualRub.value == null && d.calcRub.value == null,
)
const deliveryHint = computed(() => {
  if (d.manualRub.value != null) {
    return d.calcRub.value != null ? `своя стоимость · по тарифам ${fmtInt(d.calcRub.value)} ₽` : 'своя стоимость'
  }
  if (!form.value.deliveryCity) return 'выберите город — стоимость посчитается по тарифам'
  if (s.fullHeightMm.value == null) return 'посчитается, когда станет известна высота корпуса'
  if (d.calcRub.value != null) return 'расчётная по тарифам доставки'
  const missing = d.result.value?.missing ?? []
  return missing.length
    ? `по маршруту нет ставки «${missing.join('», «')}» — введите стоимость вручную`
    : 'введите стоимость вручную'
})
/**
 * Как доставка прозвучит в пункте 1 условий КП — та же логика, что у
 * сервера (backend/utils/kp-terms.ts, deliveryFromSurvey).
 */
const deliveryKpLine = computed(() => {
  const address = form.value.deliveryAddress.trim()
  const city = form.value.deliveryCity ? deliveryPlace(form.value.deliveryCity) : ''
  if (d.manualRub.value != null) return `стоимость включает доставку со склада до ${address || city || 'объекта'}`
  if (city && d.calcRub.value != null) return `стоимость включает доставку со склада до ${city}`
  return 'доставка в стоимость не входит — рассчитывается отдельно по запросу'
})

const deliveryExplain = computed(() => {
  const r = d.result.value
  if (!r) return ''
  const parts = [`корпус: ${r.plan.productTrucks}`]
  if (r.plan.extraLengthTrucks) parts.push(`длина больше 12 м: +${r.plan.extraLengthTrucks}`)
  if (r.plan.componentsTrucks) parts.push(`комплектующие: +${r.plan.componentsTrucks} габаритная`)
  const tail = r.plan.oversize
    ? r.permitRequired ? ' · DN больше 2400 — негабарит, по маршруту только с разрешением' : ' · DN больше 2400 — негабарит'
    : ''
  return `Машин ${parts.join(', ')}${tail}.`
})

// ── Расчёт следует за ОЛ ────────────────────────────────────────────────────

const store = useCalcTreeStore()
const estimateId = computed(() => props.estimateId ?? null)

/**
 * Правка ОЛ существующего изделия сама пересобирает и сохраняет расчёт.
 * У нового листа (ещё без id) сохранять некуда — там работает «Создать расчёт».
 */
const sync = useSurveySync({
  estimateId: () => props.estimateId,
  initialRev: props.surveyRev ?? 0,
  initialPrice: props.totalRub ?? null,
  savedPayload: props.savedSurvey ?? null,
  payload: () => surveyPayload(),
})

const syncLabel = computed(() => {
  if (!props.estimateId) return 'новый лист · сохранится при создании расчёта'
  switch (sync.status.value) {
    case 'pending': return 'изменения…'
    case 'saving': return 'сохраняем и пересчитываем…'
    case 'invalid': return 'не сохранено: исправьте поля, выделенные красным'
    case 'saved': return sync.savedLabel()
    case 'deferred': return sync.savedLabel()
    case 'error': return `не сохранено: ${sync.error.value ?? 'ошибка'}`
    default: return 'сохранено · расчёт актуален'
  }
})

// Прайс нужен сразу: из него плейсхолдер цены насоса, и первый пересчёт не
// будет ждать загрузки справочников.
onMounted(() => {
  store.ensureContext().catch(() => {
    // Без прайса подсказка цены просто не появится — ОЛ от этого не ломается.
  })
})

/** Цена марки насоса из прайса (позиция «Насосы, АТМ | Насос <марка> | шт»). */
const pumpCatalogPrice = computed<number | null>(() => {
  const name = pumpRowName(p.pumpModel.value)
  const item = store.catalog.find((c) => c.category === PUMP_PRICE_CATEGORY && c.name === name && c.unit === 'шт')
  return item?.priceRub ?? null
})
const pumpPriceValue = computed(() => tryEvalExpr(form.value.pumpPrice))
const pumpPriceMissing = computed(() => pumpPriceValue.value == null && pumpCatalogPrice.value == null)
const pumpPriceHint = computed(() => {
  if (pumpPriceValue.value != null) {
    return pumpCatalogPrice.value != null
      ? `своя цена · в прайсе ${fmtInt(pumpCatalogPrice.value)} ₽`
      : 'своя цена — в прайсе этой марки нет'
  }
  if (pumpCatalogPrice.value != null) return 'из прайса по марке'
  return 'в прайсе марки нет — введите, иначе строка насоса без цены'
})

/** Цена трубы корпуса и что она даёт на длину корпуса. */
const pipePriceValue = computed(() => tryEvalExpr(form.value.pipePrice))
const pipeCostHint = computed(() => {
  const price = pipePriceValue.value
  if (price == null) return 'без цены строка трубы в расчёте «красная» и КП не выпустить'
  if (s.depthMm.value == null) return 'длина корпуса станет известна после глубины'
  const lengthM = pipeLengthM(s.depthMm.value)
  return `× ${lengthM.toLocaleString('ru-RU')} м = ${fmtInt(price * lengthM)} ₽ на корпус`
})

/** Есть ли из чего выбирать: пока подбор не пришёл, показываем обычное поле. */
const hasPumpChoices = computed(
  () => p.choices.value.fitting.length > 0 || p.choices.value.belowMargin.length > 0,
)

/** Инженер выбрал «ввести вручную» — открываем текстовое поле. */
const manualPump = ref(false)

/**
 * Что показывать выбранным в списке: пустая марка — «автоматически», совпадение
 * с одной из моделей — её саму, произвольный текст — режим ручного ввода.
 */
const pumpChoice = computed(() => {
  const marka = form.value.marka.trim()
  if (marka === '') return manualPump.value ? '__manual' : ''
  const known = [...p.choices.value.fitting, ...p.choices.value.belowMargin]
  return known.some((c) => c.name === marka) ? marka : '__manual'
})

function onPumpChoice(e: Event) {
  const v = (e.target as HTMLSelectElement).value
  if (v === '__manual') {
    manualPump.value = true
    return
  }
  manualPump.value = false
  // Пустое значение — вернуться к подобранной автоматически.
  if (v === '') p.resetToCalculated()
  else p.choose(v)
}

const isEdit = computed(() => Boolean(props.estimateId))

// «← Проект» — если ОЛ открыт в контексте проекта, иначе к списку проектов.
const backTarget = computed(() =>
  props.projectId ? { name: 'project', params: { id: props.projectId } } : { name: 'dashboard' },
)
const backLabel = computed(() => (props.projectId ? '← Проект' : '← Проекты'))

const SECTIONS = [
  { n: 1, title: 'Общие' },
  { n: 2, title: 'Тип изделия' },
  { n: 3, title: 'Насосное' },
  { n: 4, title: 'Патрубки' },
  { n: 5, title: 'Автоматика' },
  { n: 6, title: 'Доставка' },
]

const NS_TYPES = ['Канализационная', 'Ливневая', 'Дренажная', 'Водопроводная'] as const
const STAGES = ['проект', 'рабочая', 'КД', 'продажа', 'тендер'] as const
const MATERIALS = PIPE_MATERIALS
const PN_LIST = ['0,1', '0,6', '1', '1,6'] as const

/** Ступени ручного SN: по ТТ МВК показываются обозначениями 8000 и 12000. */
const snOptions = computed(() => snManualOptions(form.value.mvk))
/** Своё значение SN: пишет то же поле формы, что и список ступеней. */
const snOwn = computed({
  get: () => legacySnManual(form.value.snManual) ?? '',
  set: (v: string) => { form.value.snManual = v.trim() },
})

/** Типовая глубина теплоизоляции, мм — меняется вручную по флажку. */
const TI_DEPTH_DEFAULT_MM = 2000

/** Типовое возвышение корпуса над землёй, мм — там же, за флажком. */
const ELEVATION_DEFAULT_MM = 300

/** Типовое исполнение обечайки: цельную трубу нужной длины берут не всегда. */
const PIPE_EXECUTION_DEFAULT: PipeExecution = 'частями'
/**
 * Домен DN — ровно как в справочнике весов (30 значений, 162 строки GRP):
 * 300…500 с шагом 50, дальше 600…3000 с шагом 100. Промежуточных значений
 * (550 и т.п.) в справочнике НЕТ — выбор такого DN дал бы промах поиска веса.
 */
const DN_LIST = [300, 350, 400, 450, 500]
  .concat(Array.from({ length: 25 }, (_, i) => 600 + i * 100))
  .map(String)

const activeSec = ref(1)
const formEl = ref<HTMLElement | null>(null)
const previewOpen = ref(false)
const creating = ref(false)
const accepted = ref(false)

const fmt = (n: number | null, d = 2) =>
  n == null ? '—' : n.toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d })
const fmtInt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 0 })

const unitLabel = computed(
  () => ({ 'l/s': 'л/с', 'm3/h': 'м³/ч', 'm3/day': 'м³/сут' })[form.value.rashodUnit],
)

/** Цепочка подбора глубины — с формулой в тултипе у каждой величины. */
const liveValues = computed(() => {
  const d = s.depth.value
  return [
    { k: 'Q', v: `${fmt(d.qLps)} л/с`, hint: KNS_DEPTH_HINTS.Q },
    // Объём — от производительности подобранного насоса (замечания 2026-11-27).
    ...(s.depthByPump.value && pumpFlowM3h.value != null
      ? [{ k: 'Qнас', v: `${fmt(pumpFlowM3h.value / 3.6)} л/с`, hint: { title: 'Производительность насоса', text: 'Один подобранный насос при требуемом напоре (точка паспортной кривой). От неё, а не от притока на насос, считаются Vэф и Vмин.' } }]
      : []),
    { k: 'Vэф', v: `${fmt(d.vEf)} м³`, hint: KNS_DEPTH_HINTS.Vэф },
    { k: 'Vмин', v: `${fmt(d.vMin)} м³`, hint: KNS_DEPTH_HINTS.Vмин },
    { k: 'hраб', v: `${fmt(d.hRab, 3)} м`, hint: KNS_DEPTH_HINTS.hраб },
    { k: 'hР', v: `${fmt(d.hR, 3)} м`, hint: KNS_DEPTH_HINTS.hР },
  ]
})

/** Блоки шаблона, включаемые флагами ОЛ (§9.1). */
const blocks = computed(() => [
  { t: 'Корпус (обечайка, днище, патрубки)', on: true },
  { t: 'Труба частями: сегменты и ламинирование стыков', on: form.value.ispolnenie === 'частями' },
  { t: 'Теплоизоляция', on: form.value.insulation },
  { t: 'Дробилка: канал и направляющие', on: hasGrinder.value },
  { t: 'Корзина сороудерживающая', on: hasBasket.value },
  { t: 'Лестница', on: true },
  { t: 'Перекрытие, площадка, несущие балки', on: true },
  { t: form.value.mvk ? 'Приточно-вытяжная вентиляция из нержавеющей стали с механическим побуждением' : 'Вентиляционный стояк', on: true },
  { t: 'Напорный трубопровод', on: true },
  { t: 'Крепёж', on: true },
  { t: 'Оборудование и запорная арматура', on: true },
  { t: 'МВК-комплект: площадка, откидные люки и перехватывающее устройство', on: form.value.mvk },
  { t: 'Шкаф управления', on: form.value.shu },
  { t: 'Датчики давления', on: form.value.datchikiDavl },
  { t: 'Датчик уровня в защитном футляре', on: form.value.datchikiUrov },
  { t: 'Расходомер', on: form.value.rashodomer },
  { t: 'Аварийный трубопровод с Рот-гайкой', on: form.value.emergency },
])

const blocksOn = computed(() => blocks.value.filter((b) => b.on).length)


/**
 * Секция заполнена: все её обязательные поля непусты.
 * ✓ / ● в степпере — по прототипу.
 */
function secDone(n: number): boolean {
  const f = form.value
  const has = (v: string) => v.trim() !== ''
  switch (n) {
    case 1:
      return has(f.zayavka) && has(f.zakazchik) && has(f.obekt)
    case 2:
      // Тип выбран всегда; обязательным здесь остаётся DN корпуса.
      return has(f.dn)
    case 3:
      return has(f.rashod) && has(f.napor) && (tryEvalExpr(f.nRab) ?? 0) >= 1
    case 4:
      return has(f.podvLotok)
    case 5:
      return true // в автоматике обязательных полей нет
    case 6:
      // Доставка необязательна; начатая — заполнена, когда есть итог.
      return !has(f.deliveryCity) || d.costRub.value != null
    default:
      return true
  }
}

function goSection(n: number) {
  activeSec.value = n
  document.getElementById(`sec-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** Scrollspy: подсвечиваем секцию, ближайшую к верху области прокрутки. */
function onScroll() {
  const el = formEl.value
  if (!el) return
  const top = el.getBoundingClientRect().top
  let best = 1
  for (const sec of SECTIONS) {
    const node = document.getElementById(`sec-${sec.n}`)
    if (node && node.getBoundingClientRect().top - top <= 24) best = sec.n
  }
  activeSec.value = best
}

// Корзина и дробилка — два тумблера над одним полем модели (см. grinderValue).
// У КНС одно из двух есть всегда (уточнение завода 11.09.2026): выключить
// последнее — значит выбрать другое; «нет» старых листов читается корзиной,
// как его и считает расчёт (knsBasketOn).
const hasBasket = computed({
  get: () => hasBasketIn(form.value.drobilka) || form.value.drobilka === 'нет',
  set: (v: boolean) => { form.value.drobilka = grinderValue(v, v ? hasGrinder.value : true) },
})

const hasGrinder = computed({
  get: () => hasGrinderIn(form.value.drobilka),
  set: (v: boolean) => { form.value.drobilka = grinderValue(v ? hasBasket.value : true, v) },
})

/** Свёрнутая строка арматуры: что именно поедет в расчёт. */
const armatureSummary = computed(() => {
  const gates = s.gates.value + s.pressureGates.value
  return `задвижек ${gates} · обратных клапанов ${s.checkValves.value}`
})

function resetArmature() {
  form.value.armaturaManual = false
  form.value.zadvManual = ''
  form.value.kranManual = ''
  form.value.klapanManual = ''
}


/** Поля DN патрубков этого листа. */
type DnKey = 'podvDn' | 'napDn'

/**
 * DN патрубка — только из ряда мастер-книги (engines/dn-series.ts): введённое
 * вне ряда при уходе с поля заменяется ближайшим, и об этом говорится.
 * Модель поля обновляется по change (v-model.lazy), поэтому промежуточное
 * «2850» до замены не успевает уйти в расчёт.
 */
function onDnChange(key: DnKey, e: Event) {
  const raw = (e.target as HTMLInputElement).value
  const accepted = acceptDn(raw)
  if (!accepted) return
  if (accepted.text !== raw.trim()) form.value[key] = accepted.text
  if (accepted.from != null) {
    toast(`DN ${accepted.from.toLocaleString('ru-RU')} нет в ряду патрубков — принят ${accepted.text}`)
  }
}

function resetPipe() {
  form.value.pipeManual = false
  form.value.pnManual = ''
  form.value.snManual = ''
  form.value.tiGlubina = String(TI_DEPTH_DEFAULT_MM)
  form.value.vozv = String(ELEVATION_DEFAULT_MM)
  form.value.ispolnenie = PIPE_EXECUTION_DEFAULT
}

function acceptDepth() {
  const v = s.depth.value.npodzMm
  if (v == null) return
  form.value.npodzManual = String(v)
  accepted.value = true
  toast(`Нподз = ${fmtInt(v)} мм принята`)
}

/**
 * Единый контракт surveyData (все три изделия пишут одинаково):
 * `common` — общий блок для страниц, не знающих тип изделия;
 * `kns|emk|kol` — параметры материализации; `form` — полная форма для
 * повторного открытия ОЛ; `surveyRev` — маркер «ОЛ изменился» для
 * рематериализации в конфигураторе.
 */
function surveyPayload() {
  return {
    common: pickCommon(form.value),
    kns: { ...form.value },
    form: { ...form.value },
    derived: {
      capacityM3day: s.capacityM3day.value,
      npodzMm: s.depthMm.value,
      sn: s.sn.value,
      pn: s.pn.value,
      pipeGrade: s.pipeGrade.value,
      fullHeightMm: s.fullHeightMm.value,
      gates: s.gates.value,
      // Ключ `balls` в сохранённых листах остался от шаровых кранов; по схеме
      // завода на напорной стороне задвижки, их и пишем.
      balls: s.pressureGates.value,
      checkValves: s.checkValves.value,
      // Марка насоса: подобранная сервером либо введённая вручную. Идёт в
      // наименование строки насоса, а оттуда — в спецификацию КП.
      pumpModel: p.pumpModel.value,
      /** Стояк насоса по гидравлике, ⌀ мм — справочно, DN берётся из поля ОЛ. */
      dischargePipeDiameterMm: p.piping.value?.riser.diameterMm ?? null,
      /** ДУ автоматической трубной муфты: поле ОЛ либо выход подобранного насоса — от него Ø направляющих. */
      atmDn: tryEvalExpr(form.value.atm ?? '') ?? p.selection.value?.pump?.nozzleDiameterMm ?? null,
    },
    // Доставка: что выбрано и сколько стоит — для КП и отчётов. Расчётная
    // стоимость фиксируется на момент записи: тарифы закупка правит отдельно.
    delivery: {
      city: form.value.deliveryCity || null,
      trucks: d.result.value?.plan.total ?? null,
      oversize: d.result.value?.plan.oversize ?? null,
      calcRub: d.calcRub.value,
      manualRub: d.manualRub.value,
      costRub: d.costRub.value,
      // Адрес — только при своей стоимости: иначе в КП доставка до города.
      address: d.manualRub.value != null ? form.value.deliveryAddress.trim() || null : null,
    },
  }
}

/**
 * Создание изделия из ОЛ.
 *
 * Расчёт строится сразу же (applySurvey), а лист остаётся открытым — уже как
 * лист существующего изделия (/survey/:id): дальше правки ОЛ сами ведут
 * расчёт, а в него самого ведёт «Открыть расчёт →».
 */
async function createEstimate() {
  creating.value = true
  try {
    const dto = {
      title: s.title.value,
      deviceType: 'KNS' as const,
      surveyData: {
        ...surveyPayload(),
        surveyRev: 1,
        sections: KNS_SECTIONS.map((x) => ({ code: x.code, title: x.title, enabled: true, components: [] })),
      },
    }
    // Единица создаётся только в проекте: расчёт без проекта не виден нигде
    // в интерфейсе — дашборд показывает проекты (План_устранения 3.8).
    // Роутер без проекта сюда не пускает (surveyGate), проверка — на всякий.
    if (!props.projectId) throw new Error(UNIT_NEEDS_PROJECT)
    const est = await projectsApi.addEstimate(props.projectId, dto)
    await store.applySurvey(est.id, { ...surveyPayload(), surveyRev: 2 })
    // Временной слепок исходного состояния: дальше ОЛ пересобирает расчёт
    // при каждой правке, и то, с чего единица начала, иначе не восстановить.
    // Не удался — единица уже создана, поэтому не обрываем, а предупреждаем.
    try {
      await estimatesApi.createSnapshot(est.id, 'CREATE')
    } catch {
      toast('Слепок исходного состояния не снят — зафиксируйте версию вручную в расчёте', 'error')
    }
    toast('Изделие создано, расчёт собран', 'success')
    previewOpen.value = false
    await router.replace({ name: 'survey', params: { id: est.id } })
  } catch (e) {
    toast(apiErrorMessage(e, 'Не удалось создать расчёт'), 'error')
  } finally {
    creating.value = false
  }
}
</script>

<style scoped>
.ol { display: flex; flex-direction: column; height: 100vh; background: var(--bg); color: var(--text); }

/* Топбар */
.ol-draft { font-size: 13.5px; color: var(--faint); }
/* Статус автосохранения: ошибка — акцентом, чтобы не прошла мимо; идущее
   сохранение — приглушённо, оно штатное. */
.ol-draft--saving, .ol-draft--pending { color: var(--muted); }
.ol-draft--error, .ol-draft--invalid { color: var(--acc); }
/* ОЛ сохранён, расчёт отложен: справочники или шаблоны не загрузились */
.ol-draft--deferred { color: var(--amber); }

.ol-body { flex: 1; display: flex; min-height: 0; }

/* Степпер */
.ol-steps { width: 190px; flex: none; border-right: 1px solid var(--line); background: var(--panel);
  padding: 8px 0; overflow-y: auto; }
.ol-step { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left;
  padding: 7px 12px; background: transparent; border: none; border-left: 3px solid transparent;
  color: var(--muted); font-size: 14.5px; }
.ol-step:hover { color: var(--text); background: var(--panel2); }
.ol-step.is-active { border-left-color: var(--acc); background: var(--panel2); color: var(--text); }
.ol-step-m { font-size: 12.5px; min-width: 10px; }
.ol-step-m.ok { color: var(--green); }
.ol-step-m.todo { color: var(--acc); }
.ol-steps-hint { padding: 10px 12px; font-size: 12px; color: var(--faint); line-height: 1.5; }
.ol-step-t { flex: 1; }

/* Форма */
.ol-form { flex: 1; overflow-y: auto; padding: 16px 20px; min-width: 0; }
.ol-tail { height: 40vh; }

.ol-pick-btn {
  font: inherit; font-size: 12.5px; margin-left: 6px; padding: 0;
  background: none; border: none; border-bottom: 1px dashed currentColor;
  color: var(--acc); cursor: pointer;
}
.ol-pick-btn:hover { border-bottom-style: solid; }


/* Live-панель */
.ol-live { width: 300px; flex: none; border-left: 2px solid var(--line); background: var(--panel);
  padding: 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.ol-live-h { font-size: 12.5px; text-transform: uppercase; letter-spacing: .07em; color: var(--faint); }
.ol-live-lbl { font-size: 12.5px; color: var(--muted); }
.ol-live-npodz { font-size: 26px; font-weight: 700; }
.ol-live-hint { font-size: 12px; color: var(--faint); line-height: 1.5; }
.ol-live-u { font-size: 15.5px; font-weight: 400; color: var(--muted); }
.ol-live-ovr { font-size: 12.5px; color: var(--blue); margin-top: -8px; }
.ol-live-vals { display: flex; flex-direction: column; gap: 3px; border-top: 1px solid var(--line); padding-top: 8px; }
.ol-live-row { display: flex; justify-content: space-between; font-size: 13.5px; }
.ol-live-row dt { color: var(--muted); }
.ol-f { color: var(--faint); font-size: 11.5px; }
.ol-live-act { display: flex; gap: 8px; align-items: flex-end; border-top: 1px solid var(--line); padding-top: 8px; }
.ol-live-prev { border: 1px solid var(--line); padding: 8px; background: var(--panel2); }
.ol-prev-t { font-size: 15px; font-weight: 600; }
.ol-prev-s { font-size: 13.5px; color: var(--muted); margin-top: 2px; }
.ol-live-foot { margin-top: auto; display: flex; flex-direction: column; gap: 6px; }
.ol-hint { font-size: 13.5px; color: var(--amber); }

.ol-btn { background: transparent; border: 1px solid var(--line2); color: var(--muted);
  padding: 5px 11px; font-size: 13.5px; }
.ol-btn:hover:not(:disabled) { color: var(--text); }
.ol-btn--acc { border-color: var(--acc); color: var(--acc); }
.ol-btn:disabled { opacity: .4; }
.ol-create { background: var(--acc); border: 1px solid var(--acc); color: var(--on-acc);
  padding: 8px 14px; font-size: 15px; font-weight: 600; }
.ol-create:disabled { opacity: .4; }
.ol-create--link { display: block; text-align: center; text-decoration: none; }
/* Итог расчёта над кнопкой «Открыть расчёт»: цифра, ради которой лист и заполняют. */
.ol-live-price { display: flex; justify-content: space-between; align-items: baseline;
  border-top: 1px solid var(--line); padding-top: 8px; }
.ol-live-price strong { font-size: 18px; }

/* Доставка: список маршрутов не растягивает сетку по самому длинному названию */
.dl-city { min-width: 0; }
.dl-city select { width: 100%; min-width: 0; max-width: 100%; text-overflow: ellipsis; }

/* Доставка: расклад по столбцам тарифа */
.dl-t { width: 100%; border-collapse: collapse; font-size: 13.5px; margin: 4px 0 6px; }
.dl-t td { padding: 3px 0; border-bottom: 1px solid var(--line); }
.dl-t td.num { text-align: right; white-space: nowrap; padding-left: 12px; font-variant-numeric: tabular-nums; }

/* Модал */

@media (max-width: 1100px) {
  .ol-steps { display: none; }
  .ol-cards { grid-template-columns: 1fr; }
}
</style>
