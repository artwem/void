# Финансовый календарь — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить в «Бюджет» календарь ручных планов и системных событий с повторениями, синхронизацией и ручным внесением факта, не меняя существующие прогнозы и отчёты.

**Architecture:** Ручные планы живут в новой ID-based коллекции `DB.plannedEvents`; одна запись описывает разовое событие или серию, а occurrence вычисляются для видимого месяца. Системные события только читаются из `DB.credits` и `DB.deposits`. Разметка, стили и прикладной JS остаются в существующих `index.html` и `css/app.css`; новая секция `calendar.js` добавляется внутрь основного скрипта.

**Tech Stack:** Ванильный JavaScript, HTML, CSS, localStorage, Google Apps Script, существующие Node VM и Puppeteer-проверки.

**Spec:** `docs/superpowers/specs/2026-12-14-financial-calendar-design.md`

## Global Constraints

- Не добавлять зависимости, сборщик, отдельные `js/*.js` или второй демо-генератор.
- Планы не меняют `_monthForecast()`, дневной конверт, фактические доходы/расходы, поиск, отчёты, Excel и существующие уведомления.
- Факт создаётся только после явного сохранения пользователем; автоматических проводок нет.
- Все денежные суммы проходят через `parseMoney()`/`formatMoneyInput()` и приватность-aware вывод.
- Все пользовательские строки экранируются через `esc()`; разрушительные действия используют `confirmDialog()`.
- Категории планов ключуются по `catId`; записи с неизвестным `catId` не затираются.
- Создание и любое изменение плана обновляют `updatedAt`; удаления мягкие.
- `Code.gs` и `APPS_SCRIPT_VERSION` получают версию `11.3`; защиты синхронизации не ослабляются.
- Сохранить мобильную навигацию из шести пунктов, safe-area, pinch-zoom и `prefers-reduced-motion`.
- Каждая задача сначала получает failing test, затем минимальную реализацию и зелёный соответствующий прогон.
- Git commit не выполнять без отдельного явного разрешения пользователя; контрольные точки задач не являются таким разрешением.

## Review Focus

- Повреждённые или старые данные (`plannedEvents: null`, отсутствующие `exceptions`) должны безопасно мигрировать в пустую рабочую коллекцию — проверка в Task 2.
- Перенос occurrence через границу месяца должен исчезнуть из исходного месяца и появиться в целевом ровно один раз — проверка в Task 2.
- Удаление категории между созданием и подтверждением не должно молча привязать расход к другой категории — проверка в Task 6.
- HTML в названии плана не должен выполняться, а приватный режим обязан скрывать суммы календаря — проверки в Task 4.
- Push старого клиента без `plannedEvents` не должен стереть Drive-данные, тогда как явный `plannedEvents: []` и force-restore сохраняют свою разную семантику — проверки в Task 1.

---

## File Structure

- `index.html` — новая подстраница и модалки, иконка, навигация, данные, recurrence/occurrence engine, CRUD и подтверждение факта; версия `11.3` backend и видимая версия приложения.
- `css/app.css` — сетка календаря, события, выбранный день, адаптивная раскладка и состояния.
- `apps-script/Code.gs` — сохранение `plannedEvents` при push старого клиента; версия `11.3`.
- `tools/gs-check.mjs` — VM-проверки совместимости Drive push.
- `tools/dt-check.mjs` — новые сюиты чистой логики, DOM, CRUD, факта, синхронизации и геометрии.
- `tools/shots.mjs` — добавление `calendar` в существующий список страниц для визуальной проверки.
- `README.md`, `AGENTS.md` — пользовательская возможность и актуальная версия.
- `sw.js`, query CSS в `index.html` — обновление PWA при публикации.

### Task 1: Защита планов на Drive от старых клиентов

**Files:**
- Modify: `apps-script/Code.gs:1,66-97`
- Modify: `index.html:10404`
- Test: `tools/gs-check.mjs` рядом с существующими проверками `saveData`

**Interfaces:**
- Produces: `VERSION === '11.3'`, `APPS_SCRIPT_VERSION === '11.3'`.
- Produces: `_preservePlannedEvents(currentDb, incomingDb)` — возвращает `incomingDb`; если у входящего объекта отсутствует собственное свойство `plannedEvents`, копирует его из `currentDb`.

- [ ] **Step 1: Написать failing server checks**

Добавить три проверки, которые вызывают реальный `context.saveData()`:
1. Drive содержит `plannedEvents: [{id:'plan1', updatedAt:100}]`; не-force payload старого клиента содержит только `expenses`. После push `state.db.plannedEvents[0].id === 'plan1'`.
2. Не-force payload нового клиента содержит явный `plannedEvents: []`; после push массив пуст, а не восстановлен с Drive.
3. Force payload без `plannedEvents` полностью заменяет файл и не сохраняет старую коллекцию.

Прогнать сценарий 1 и с `loadGs({telegram:false})`, чтобы сохранение не зависело от Telegram-модуля.

- [ ] **Step 2: Убедиться, что проверки падают**

Run: `node tools/gs-check.mjs`
Expected: FAIL — старый не-force payload удаляет `plannedEvents`; остальные проверки не затронуты.

- [ ] **Step 3: Реализовать сохранение поля и версии**

В `saveData()` при `!force` один раз прочитать текущий и входящий JSON. Сначала применить `_preservePlannedEvents()`, затем существующий `_mergeTelegramExpenses()`, если он доступен. Не выполнять ни одно из этих преобразований при force. Обновить комментарии и `VERSION` до `11.3`, а ожидаемую клиентскую версию — в `index.html`.

- [ ] **Step 4: Прогнать серверные проверки**

Run: `node tools/gs-check.mjs`
Expected: все проверки PASS, включая backend без `Telegram.gs`.

- [ ] **Step 5: Контрольная точка**

Проверить diff: force-restore и защита от подозрительно маленького push не изменились. Commit только при отдельном разрешении.

### Task 2: Коллекция, синхронизация и чистый recurrence engine

**Files:**
- Modify: `index.html:1547-1564,1615-1698,10243-10279,11706-11728`; новая секция `// ═══ calendar.js ═══` между `budget.js` и `day.js`
- Test: `tools/dt-check.mjs`, новая сюита `календарь — даты и данные`

**Interfaces:**
- Produces: `_calDateStr(date: Date): string`, `_calAddDays(dateStr: string, days: number): string`.
- Produces: `_calMatchesDate(series, dateStr): boolean` — учитывает `startDate`, inclusive `until`, `none|weekly|monthly|yearly`.
- Produces: `_calendarOccurrences(y, m, plans = DB.plannedEvents): Array<occurrence>`.
- Occurrence: `{key, planId, originDate, date, type, title, amount, catId, tag, comment, factId, confirmed, system:false}`; `key = planId + ':' + originDate`.
- Produces: `_calendarFact(occurrence, db = DB)` — возвращает связанный неудалённый расход/доход или `null`.

- [ ] **Step 1: Написать failing checks дат и хранения**

Проверить точными массивами дат:
- monthly с `startDate:'2026-01-31'`: `2026-02-28`, затем `2026-03-31`; в феврале 2028 — `2028-02-29`.
- yearly с `2028-02-29`: в 2029 occurrence имеет дату `2029-02-28`.
- weekly идёт каждые 7 дней и не выходит за inclusive `until`.
- Перенос occurrence `2026-01-31 → 2026-02-02`: в январе его нет, в феврале один, `originDate` остаётся `2026-01-31`.
- `plannedEvents:null` после `loadDB()` становится `[]`; отсутствующие `exceptions` читаются как `{}` без исключения.
- `mergePullData()` переносит более новый план и tombstone; `buildPayload()` содержит коллекцию.

- [ ] **Step 2: Убедиться, что новая сюита падает**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL по `_calMatchesDate`/`_calendarOccurrences` или отсутствующей инициализации; старые проверки остаются зелёными.

- [ ] **Step 3: Реализовать данные и вычисление occurrence**

Инициализировать коллекцию, добавить её в tombstone purge, сброс данных и ID-based LWW merge. Для видимого месяца проверять каждую календарную дату через `_calMatchesDate()` вместо разворачивания бессрочной серии с её начала. Затем добавить moved-in исключения, чья эффективная дата попала в месяц; исключить `skip` и moved-out. Применять локальные override, а для валидно подтверждённого occurrence — `snapshot`.

Использовать локальный полдень для разбора дат, не `toISOString()`. Неизвестный `catId` сохранять в occurrence. Подтверждение вычислять через `_calendarFact()`; удалённый факт даёт `confirmed:false`.

- [ ] **Step 4: Добавить проверку неизменности существующих расчётов и прогнать**

До и после добавления нескольких планов сравнить `_monthForecast().total`, `_dayEnvelope().left`, фактические месячные доходы и расходы.

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS.

- [ ] **Step 5: Контрольная точка**

Проверить, что UI ещё не требуется для чистой логики, а существующие расходы с будущей датой сохранили прежнюю семантику. Commit только при отдельном разрешении.

### Task 3: Системные события и итоги месяца

**Files:**
- Modify: `index.html`, секция `calendar.js`
- Test: `tools/dt-check.mjs`, сюита `календарь — системные события`

**Interfaces:**
- Consumes: `_calendarOccurrences(y, m)` из Task 2.
- Produces: `_calendarSystemEvents(y, m, db = DB): Array<event>`.
- System event: `{key, system:true, kind:'split'|'grace'|'deposit', sourceId, paymentIndex?, date, type:'expense'|'event', title, amount}`; ключи `split:id:paymentIndex`, `grace:id:graceEnd`, `deposit:id:endDate`.
- Produces: `_calendarMonthEvents(y, m): Array<event>` — ручные и системные события, отсортированные по дате, затем названию.
- Produces: `_calendarMonthTotals(events): {income:number, payments:number}`.

- [ ] **Step 1: Написать failing checks источников и сумм**

Создать внутри проверки минимальные записи: сплит с paid/unpaid платежами, активный грейс, открытый и закрытый вклад. Утверждать:
- unpaid сплит и грейс дают `type:'expense'` и входят в `payments`;
- paid сплит, удалённые записи и закрытый вклад не создают событий;
- вклад даёт `type:'event'`, сумму через `depositValueAt()` и не меняет итоги;
- ручной `income` входит в `income`, ручной `expense` — в `payments`;
- два вызова без изменения источника возвращают одинаковые stable keys без дублей.

- [ ] **Step 2: Убедиться в FAIL**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL — `_calendarSystemEvents` ещё не определён.

- [ ] **Step 3: Реализовать адаптеры только для чтения**

Не копировать системные записи в `plannedEvents`. Использовать существующие фильтры `_deleted`, `paid`, `graceEnd`, `endDate` и `depositValueAt()`. Суммы округлить до копеек только на границе отображения/итога, не меняя исходные записи.

- [ ] **Step 4: Прогнать проверки**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS.

- [ ] **Step 5: Контрольная точка**

Сверить, что оплата сплита или закрытие вклада меняет календарь только через исходную запись. Commit только при отдельном разрешении.

### Task 4: Подстраница календаря и адаптивный рендер

**Files:**
- Modify: `index.html:58-69,75-108,2345-2418,10557`; новая `page-calendar` рядом с `page-budget`
- Modify: `css/app.css`
- Modify: `tools/shots.mjs:12-13`
- Test: `tools/dt-check.mjs`, сюиты `календарь — мобильный экран` (390) и `календарь — широкий экран` (1280)

**Interfaces:**
- Consumes: `_calendarMonthEvents()`, `_calendarMonthTotals()` из Task 3.
- Produces: `openCalendar()`, `changeCalendarMonth(delta)`, `selectCalendarDay(dateStr)`, `renderCalendar()`.
- Produces: DOM `#calendar-grid`, `#calendar-day-list`, `#calendar-income-total`, `#calendar-payments-total`, `#calendar-month-label`.

- [ ] **Step 1: Написать failing DOM checks**

Проверить:
- кнопка в заголовке бюджета открывает `page-calendar`, подсвечивает `nav-budget`, не добавляет седьмой пункт навигации;
- вход сохраняет `currentMonth`; стрелки меняют только календарь; «‹» возвращает в бюджет;
- сетка начинается с понедельника, выбранный день имеет `aria-pressed='true'`, список показывает его события;
- в 390 px нет горизонтального переполнения, в 1280 px контент остаётся в рабочей области;
- название `<img src=x onerror=...>` выводится текстом и не создаёт элемент `img`;
- клик по системному событию вызывает `openSplitView(id)`, `openGraceModal(id)` или `openDepositModal(id)` у исходной записи, а не редактор ручного плана;
- после `mergePullData()` активный календарь перерисовывается через `renderCurrentPage()`;
- суммы имеют приватность-aware разметку и скрываются существующим privacy CSS.

- [ ] **Step 2: Убедиться в FAIL**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL — страница и кнопка календаря отсутствуют.

- [ ] **Step 3: Реализовать разметку, навигацию и стили**

Добавить `i-calendar` в существующий SVG-спрайт. В `showPage()` относить `calendar` к активному бюджету и вызывать `renderCalendar()`; добавить его в `renderCurrentPage()` для перерисовки после merge. Использовать кнопки дней, существующие карточки/модальные стили и переменные темы. На мобильном показывать компактные отметки; полные названия и суммы — только в списке дня.

Добавить `calendar` в `PAGES` скриншотера. Кнопка добавления пока вызывает интерфейс Task 5; отдельного нерабочего визуального состояния в финальном прогоне не останется.

- [ ] **Step 4: Прогнать проверки**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS.

- [ ] **Step 5: Контрольная точка**

Открыть 390 и 1280 px, проверить выбранный день, пустой день, today вне видимого месяца и отсутствие пересечения с `sync-widget`. Commit только при отдельном разрешении.

### Task 5: Создание и редактирование ручных планов

**Files:**
- Modify: `index.html`, новые модалки плана/occurrence и секция `calendar.js`
- Modify: `index.html`, `buildDemoDB()` — несколько арифметически понятных ручных планов
- Test: `tools/dt-check.mjs`, сюита `календарь — ручные планы`

**Interfaces:**
- Consumes: модель `plannedEvents` и occurrence engine из Task 2, страница из Task 4.
- Produces: `openCalendarPlanModal(planId = '', originDate = '', scope = 'series')`.
- Produces: `saveCalendarPlan()`.
- Produces: `openCalendarEvent(planId, originDate)`.
- Produces: `skipCalendarOccurrence(planId, originDate)`, `endCalendarSeries(planId, originDate)`, `deleteCalendarSeries(planId)`.
- Produces: `changeCalendarSchedule(planId, newStartDate, newRepeat)` — завершает старую серию и создаёт новую, если уже есть исключения/подтверждения.

- [ ] **Step 1: Написать failing CRUD checks**

Через DOM создать расход `12,50` и доход; проверить `catId`, `tag`, копейки и `updatedAt`. Затем проверить:
- weekly/monthly/yearly и необязательное `until`;
- редактирование одной даты не меняет серию;
- перенос и пропуск обновляют occurrence и итоги;
- изменение общих полей серии не меняет подтверждённый `snapshot`;
- смена расписания с даты создаёт новую серию, сохраняет старую историю и `factId`;
- удаление/завершение спрашивают через `confirmDialog()`, отказ ничего не меняет;
- удаление серии ставит tombstone, но не удаляет фактические операции.

- [ ] **Step 2: Убедиться в FAIL**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL — модалка и CRUD-функции отсутствуют.

- [ ] **Step 3: Реализовать формы и действия**

Использовать существующие сегменты типа, селекты категорий/тегов и денежные поля. Для occurrence хранить исключение по исходной дате. При новом расписании не переносить исключения в новую серию. Не давать завершить серию раньше последнего подтверждённого occurrence.

Добавить демо-планы только через `buildDemoDB()`; существующие суммы FIXTURE не менять. Проверки подтверждённых occurrence на этом шаге создают связанные записи прямо в данных; пользовательский переход к факту появляется в Task 6.

- [ ] **Step 4: Прогнать проверки**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS.

- [ ] **Step 5: Контрольная точка**

Проверить «Отмена» в форме, незаполненную сумму, `until` раньше `startDate`, удалённую категорию и пустую серию. Commit только при отдельном разрешении.

### Task 6: Ручное внесение факта

**Files:**
- Modify: `index.html:2982-3041,3878-3927`, секция `calendar.js`
- Test: `tools/dt-check.mjs`, сюита `календарь — внесение факта`

**Interfaces:**
- Consumes: ручные occurrence и CRUD из Tasks 2 и 5.
- Produces: `openCalendarFact(planId, originDate)`.
- Extends: `openAddExpense(prefillCat, prefill = null)` и `openAddIncome(prefill = null)` обратносовместимо.
- Internal context: `{planId, originDate}` до закрытия формы; факт получает `planId` и `planDate`, occurrence — `factId` и `snapshot`.

- [ ] **Step 1: Написать failing checks подтверждения**

Проверить реальным сохранением форм:
- расход и доход предзаполнены датой, суммой, названием/комментарием, категорией/тегом;
- отмена не меняет ни план, ни операции;
- сохранение создаёт ровно один факт с `planId`/`planDate`, `factId`/`snapshot`, и календарь остаётся активной страницей;
- повторный клик открывает существующий факт, а не создаёт второй;
- изменение факта не пересчитывает план;
- удалённый факт даёт `confirmed:false` и позволяет внести факт заново;
- если `catId` уже отсутствует, форма требует явно выбрать существующую категорию и не подставляет индекс `0` молча;
- подтверждённый перенесённый occurrence остаётся в целевом месяце.

- [ ] **Step 2: Убедиться в FAIL**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL — `openCalendarFact` и prefill дохода отсутствуют.

- [ ] **Step 3: Реализовать связь плана и факта**

Расширить существующие формы без нового параллельного сохранения. При сохранении из календаря создать факт и связать occurrence в том же пользовательском действии, обновив `updatedAt` плана. Для остальных вызовов сохранить прежнее поведение. После сохранения вызвать `renderCalendar()`, если активен календарь; не перерисовывать скрытый бюджет/доходы вместо него.

- [ ] **Step 4: Прогнать полные проверки**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS, включая прежние проверки расходов, доходов и прогноза.

- [ ] **Step 5: Контрольная точка**

Вручную выполнить сценарий «создать план → увидеть в месяце → внести факт → открыть факт → удалить факт → повторно внести». Commit только при отдельном разрешении.

### Task 7: Версии, документация и полная приёмка

**Files:**
- Modify: `index.html:34,1455`, `sw.js:5`, `README.md`, `AGENTS.md`
- Verify: все изменённые файлы

**Interfaces:**
- Consumes: рабочий календарь из Tasks 1–6.
- Produces: видимая версия `v1.94.0`, CSS query `v=1.94.0`, SW cache `2026-12-14 v1.94.0`, backend `11.3`.

- [ ] **Step 1: Обновить пользовательское описание и версии**

В README добавить календарь планов и системных событий, ручное «Внести факт» и необходимость развернуть Apps Script 11.3 для защиты синхронизации со старыми клиентами. Обновить видимую версию в About, `sw.js`, query CSS, видимую версию `v1.94.0` и ожидаемый Apps Script `11.3` в `AGENTS.md`. Не менять `PRECACHE`: новых runtime-ресурсов нет. Заодно обновить комментарии, которые описывают старое число коллекций или навигацию.

- [ ] **Step 2: Прогнать синтаксис и серверные проверки**

Run:
```bash
node -e "const html=require('fs').readFileSync('index.html','utf8');const re=/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g;let m,ok=true;while((m=re.exec(html))){try{new Function(m[1])}catch(e){ok=false;console.log('FAIL:',e.message)}};console.log(ok?'syntax OK':'ERRORS')"
node tools/gs-check.mjs
```
Expected: `syntax OK`, все server checks PASS.

- [ ] **Step 3: Прогнать полный браузерный набор**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все сюиты PASS, без новых ошибок консоли.

- [ ] **Step 4: Снять и просмотреть интерфейс**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/shots.mjs`
Expected: сняты все прежние страницы и `calendar` на 390/1000/1280/1440/1600 px; просмотреть календарь и его модалки минимум на 390, 1280 и 1600 px.

- [ ] **Step 5: Очистка и финальный diff**

Удалить только созданные прогоном `tools/shots/*.png`. Выполнить `git status --short` и сверить diff со спецификацией. Не коммитить и не публиковать без отдельного запроса.

В финальном сообщении отдельно указать: для защиты от старых клиентов пользователь должен создать новую версию развёртывания Apps Script 11.3; одного push в GitHub Pages недостаточно.
