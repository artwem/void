# Цена покупки — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить отдельную оценку покупки в часах трудового дохода, днях текущего дневного бюджета и изменении существующего прогноза месяца с необязательным переходом к обычной форме расхода.

**Architecture:** Новая секция `purchase-price.js` в `index.html` содержит чистые расчёты и UI отдельной модалки. `_monthForecast()` получает необязательный массив виртуальных расходов; существующие вызовы и данные не меняются. Настройки дохода/часов device-local, новой синхронизируемой коллекции и backend-изменений нет.

**Tech Stack:** Ванильный JavaScript, HTML, CSS, существующие Node VM и Puppeteer-проверки.

**Spec:** `docs/superpowers/specs/2026-12-15-purchase-price-design.md`

## Global Constraints

- Не добавлять зависимости, сборщик, отдельные JS-файлы или новую коллекцию `DB`.
- Оценка не создаёт факт и не мутирует `DB`, массивы расходов, baselines или payload.
- Использовать только тег `Оплата труда`, завершённые месяцы и существующий `_dayEnvelope().cap`.
- `_monthForecast(y,m,extraExps=[])` остаётся единственным источником прогноза; вызовы без `extraExps` сохраняют прежний результат.
- Факт создаётся только через существующие `openAddExpense()`/`saveExpense()` после явного подтверждения.
- Настройки `purchasePriceIncomePeriod` и `purchasePriceWorkHours` device-local; по умолчанию 6 месяцев и 160 часов, часы `(0;744]`.
- Нейтральная подача без оценок «хорошо/плохо»; деньги через `fmtH()`, пользовательские строки через `esc()`.
- Apps Script остаётся `11.3`; новых runtime-ресурсов и backend-деплоя нет.
- Сохранить шесть пунктов нижней навигации, safe-area, privacy CSS и адаптивный inspector.
- TDD: сначала новая проверка и подтверждённый RED, затем минимальная реализация и полный зелёный прогон.
- Не делать commit/push/merge без отдельного выбора пользователя при завершении ветки.

## Review Focus

- Неполный текущий доход с тегом `Оплата труда` не должен завышать почасовую ставку — проверка в Task 1.
- Месяцы с другими тегами или без дохода не должны ни попадать в среднее, ни достраиваться за пределами окна — проверка в Task 1.
- Виртуальный расход не должен оставаться в `DB` даже при обязательной категории и исходном пустом месяце — проверка в Task 2.
- Просмотр прошлого дня не должен переносить оценку в прошлое: моделируется именно `today()` — проверки в Tasks 3 и 4.
- Удалённая между оценкой и переходом категория не должна молча превращаться в категорию 0 — проверка в Task 4.

---

## File Structure

- `index.html` — новая модалка и иконка, секция `purchase-price.js`, необязательные виртуальные расходы прогноза и `prefill.oneoff` в форме расхода.
- `css/app.css` — карточки результата и адаптивная модалка.
- `tools/dt-check.mjs` — чистая арифметика, отсутствие мутаций, DOM, факт и геометрия.
- `tools/shots.mjs` — реальная инициализация модалки на демо-данных.
- `README.md`, `AGENTS.md`, `sw.js` — описание и версии публикации.
- `apps-script/*`, `manifest.json` и `PRECACHE` не меняются.

### Task 1: Средний трудовой доход и почасовая ставка

**Files:**
- Modify: `index.html`, новая секция `// ═══ purchase-price.js ═══` после `calendar.js`
- Test: `tools/dt-check.mjs`, новая сюита `цена покупки — трудовой доход`

**Interfaces:**
- Produces: `_purchaseLaborRate(months = 6, hoursPerMonth = 160, now = new Date())`.
- Returns: `null` при отсутствии трудового дохода или невалидных часах; иначе `{hourlyRate, averageIncome, monthsUsed, totalIncome}`.
- Consumes: существующие `DB.incomes`, `monthKey()` и денежные значения без изменения источника.

- [ ] **Step 1: Написать failing checks с фиксированным `now = 2026-12-15T12:00:00`**

Подготовить доходы: ноябрь `100000+20000` с тегом `Оплата труда`, октябрь только `Проценты`, сентябрь `60000` трудовой, июнь `30000` трудовой, текущий декабрь `500000` трудовой и удалённый ноябрьский `900000`.

Утверждать:
- для 3 месяцев: `totalIncome=180000`, `monthsUsed=2`, `averageIncome=90000`, `hourlyRate=562.5`;
- для 6 месяцев: `totalIncome=210000`, `monthsUsed=3`, `averageIncome=70000`, `hourlyRate=437.5`;
- текущий декабрь, tombstone и другие теги исключены;
- при 160 часах покупка 15000 ₽ соответствует `15000/562.5` часов в последующем интерфейсе;
- без трудовых доходов и при часах 0/отрицательных/>744/NaN возвращается `null`; источник не мутирован.

- [ ] **Step 2: Подтвердить RED**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: новые проверки FAIL из-за отсутствующей `_purchaseLaborRate`; все прежние 349 проверок PASS.

- [ ] **Step 3: Реализовать чистый расчёт**

Перебрать только N завершённых календарных месяцев. Суммировать неудалённые положительные доходы с точным тегом, делить на месяцы с таким доходом и на валидные рабочие часы. Не сканировать более ранние месяцы для пополнения выборки.

- [ ] **Step 4: Подтвердить GREEN**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS.

- [ ] **Step 5: Контрольная точка**

Проверить diff и отсутствие изменений существующих доходов. Commit только после отдельного разрешения.

### Task 2: Дневной бюджет и виртуальный прогноз

**Files:**
- Modify: `index.html:5361-5435`, секция `purchase-price.js`
- Test: `tools/dt-check.mjs`, сюита `цена покупки — бюджет и прогноз`

**Interfaces:**
- Consumes: `_purchaseLaborRate()` из Task 1.
- Extends: `_monthForecast(y, m, extraExps = [])`.
- Produces: `_purchaseEnvelopeDays(amount, envelope = _dayEnvelope())` → `number|null`.
- Produces: `_purchasePriceMetrics({amount, cat, oneoff, workMonths, workHours})` → `null` для невалидных суммы/категории, иначе `{labor, envelopeDays, forecastBefore, forecastAfter, forecastDelta}`.
- `labor`: `null` или `{...rate, hours}`; forecast-поля — числа в рублях или `null`, delta — число при доступном after.

- [ ] **Step 1: Написать failing checks**

Проверить:
- при amount 9000 и envelope `{cap:3000,left:-500}` результат ровно 3; при `null`, cap 0 и cap<0 — `null`;
- вызов `_monthForecast(y,m)` до и после добавления третьего аргумента совпадает с `_monthForecast(y,m,[])` по `_canonJSON()`;
- разовая покупка 1000 ₽ в обычной категории увеличивает total ровно на 1000;
- обычная покупка увеличивает `fact` на свою сумму и при оставшихся днях повышает `pace` и total больше своей суммы; обязательная увеличивает `fact`, не меняет `pace` и не увеличивает `specRemain`; разовая не меняет `pace`;
- при пустом `DB.expenses`: before `null`, after разовой покупки 500 ₽ равен 500;
- `_canonJSON(DB)` и длина массива расходов до/после совпадают для всех сценариев;
- `_purchasePriceMetrics()` объединяет labor/envelope/forecast и не падает при недоступных labor или envelope.

- [ ] **Step 2: Подтвердить RED**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL по отсутствующим purchase-функциям; прежние проверки PASS.

- [ ] **Step 3: Реализовать виртуальную запись и метрики**

В `_monthForecast()` конкатенировать `extraExps` с живыми месячными расходами без сортировки или записи в источник. Создать виртуальную запись с `today()`, текущими `cat`/`catId` и `oneoff`, дважды вызвать движок и вернуть сравнение. Не менять формулы pace/spec/futPlanned.

- [ ] **Step 4: Подтвердить GREEN**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS, включая все прежние прогнозы и календарь.

- [ ] **Step 5: Контрольная точка**

Сверить, что `extraExps` не утёк в другие потребители и не меняет графики. Commit только после отдельного разрешения.

### Task 3: Модалка оценки и входы из «Дня»/«Бюджета»

**Files:**
- Modify: `index.html`, заголовки Day/Budget, SVG-спрайт, новая `modal-purchase-price`, секция `purchase-price.js`
- Modify: `css/app.css`
- Modify: `tools/shots.mjs`, инициализация новой модалки
- Test: `tools/dt-check.mjs`, сюиты `цена покупки — экран` (390) и `цена покупки — десктоп` (1280)

**Interfaces:**
- Consumes: `_purchasePriceMetrics()` из Task 2.
- Produces: `openPurchasePrice()`, `renderPurchasePrice()`, `setPurchasePricePeriod(n)`, `setPurchasePriceKind(value)`.
- Produces DOM: `#pp-name`, `#pp-amount`, `#pp-cat`, `#pp-work-hours`, `#pp-result`, `#modal-purchase-price`.
- Device-local: `purchasePriceIncomePeriod` ∈ {3,6,12}, `purchasePriceWorkHours` ∈ `(0;744]`.

- [ ] **Step 1: Написать failing DOM checks**

Проверить:
- на «Дне» сумма 1234,56, выбранная категория и комментарий переходят в модалку, быстрый ввод не очищается; при просмотре прошлого дня виртуальная запись всё равно имеет `today()`;
- из «Бюджета» сумма/название пусты; нижняя навигация не меняется;
- live-обновление показывает три карточки; после подстановки относительно текущей даты двух завершённых месяцев с суммарным средним трудовым доходом 90000 ₽ и 160 часов покупка 15000 ₽ даёт 26,7 часа, а дни считаются по cap;
- 3/6/12 и рабочие часы переживают повторное открытие через uiGet/uiSet; default 6/160;
- отсутствие трудового дохода скрывает только часы, отсутствие envelope — только дни, прогноз остаётся;
- обычная/обязательная/разовая подпись следует существующей семантике категории;
- деньги используют privacy-aware разметку, название с HTML не создаёт элементов;
- на 390 px нет overflow; на 1280 открывается inspector; спрайт содержит семь иконок.

- [ ] **Step 2: Подтвердить RED**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL — модалка/иконка/обработчики отсутствуют.

- [ ] **Step 3: Реализовать модалку и стили**

Добавить нейтральные карточки «Часы работы», «Дни обычного бюджета», «Прогноз месяца», короткое объяснение pace/резерва и fallback-сообщения. Использовать `data-dt="insp"`, существующие поля/сегменты и живой рендер при корректном вводе.

В скриншотере открывать модалку через `openPurchasePrice()` на демо-странице, затем заполнить сумму 20000 ₽ и вызвать `renderPurchasePrice()`, чтобы снимок содержал реальные результаты, а не пустую разметку.

- [ ] **Step 4: Подтвердить GREEN**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS.

- [ ] **Step 5: Контрольная точка**

Проверить пустой ввод, закрытие Escape/overlay и отсутствие записей в `DB.expenses`. Commit только после отдельного разрешения.

### Task 4: Переход из оценки к обычному расходу

**Files:**
- Modify: `index.html:3062-3082`, секция `purchase-price.js`
- Test: `tools/dt-check.mjs`, сюита `цена покупки — добавление расхода`

**Interfaces:**
- Consumes: заполненная модалка из Task 3.
- Produces: `purchasePriceAddExpense()`.
- Extends: существующий `prefill` в `openAddExpense(prefillCat, prefill)` полем `oneoff`; остальные вызовы не меняются.

- [ ] **Step 1: Написать failing checks**

Через реальные кнопки проверить:
- «Добавить расход» закрывает оценку и открывает обычную форму с суммой, `catId`, названием-комментарием, `today()` и выбранной разовостью;
- при просмотре прошлого дня дата всё равно `today()`, затем пользователь может её изменить;
- отмена формы не создаёт записей и не меняет исходный быстрый ввод;
- сохранение создаёт ровно один расход с копейками, правильными `catId`/`oneoff` и без `planId`;
- повторная оценка не создаёт дубль;
- если `catId` исчез после оценки, форма показывает недоступную категорию и не подставляет индекс 0;
- календарный prefill и обычное добавление по категории сохраняют прежнее поведение.

- [ ] **Step 2: Подтвердить RED**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL по `purchasePriceAddExpense`/`prefill.oneoff`.

- [ ] **Step 3: Реализовать переход через существующую форму**

Закрыть только модалку оценки, вызвать `openAddExpense(undefined, prefill)` и учесть `prefill.oneoff` в `setExpSpecial()`. Не добавлять отдельный save и не изменять `currentPage`.

- [ ] **Step 4: Подтвердить GREEN**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS.

- [ ] **Step 5: Контрольная точка**

Выполнить полный сценарий «оценить → отменить» и «оценить → сохранить факт» через DOM. Commit только после отдельного разрешения.

### Task 5: Версии, документация и приёмка

**Files:**
- Modify: `index.html`, `css/app.css?v=`, `sw.js`, `README.md`, `AGENTS.md`
- Verify: все изменённые файлы

**Interfaces:**
- Produces: видимая версия `v1.95.0`, SW `2026-12-15 v1.95.0`, CSS query `v=1.95.0`; Apps Script остаётся `11.3`.

- [ ] **Step 1: Обновить описание и версии**

README и AGENTS описывают три показателя, вход с «Дня»/«Бюджета», device-local настройки и ручной переход к факту. Не добавлять обещания целей или backend-изменений. Обновить количество иконок/страниц в документации, если оно там зафиксировано.

- [ ] **Step 2: Прогнать синтаксис и серверный набор**

Run:
```bash
node -e "const html=require('fs').readFileSync('index.html','utf8');const re=/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g;let m,ok=true;while((m=re.exec(html))){try{new Function(m[1])}catch(e){ok=false;console.log('FAIL:',e.message)}};console.log(ok?'syntax OK':'ERRORS');if(!ok)process.exit(1)"
node tools/gs-check.mjs
```
Expected: `syntax OK`, 49/49 PASS.

- [ ] **Step 3: Прогнать полный браузерный набор**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS, включая 349 прежних и новые purchase-price checks.

- [ ] **Step 4: Снять и просмотреть интерфейс**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/shots.mjs`
Expected: полный набор страниц/модалок; визуально проверить «Цену покупки» на 390/1280/1600 px и прежний календарь.

- [ ] **Step 5: Очистка и финальный diff**

Удалить созданные `tools/shots/*.png`, проверить `git diff --check` и `git status --short`. Не публиковать без отдельного запроса. В финальном сообщении указать, что Apps Script остаётся 11.3 и дополнительного backend-деплоя не требуется.
