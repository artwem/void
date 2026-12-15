# Telegram Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить настраиваемые отдельные Telegram-уведомления о планах, активах, кредитах, учёте и прогнозе с хранением настроек в Drive.

**Architecture:** Клиент хранит `DB.telegramNotifs` и синхронизирует его обычным pull → merge → push. Apps Script раз в час вычисляет candidates по Drive-snapshot, фильтрует их по настройкам и отправляет через существующего бота; Script Properties хранит только маркеры доставки и состояние прогноза. Серверные чистые helpers повторяют существующие календарные и финансовые формулы и проверяются на parity с клиентом.

**Tech Stack:** Vanilla JS в `index.html`, Google Apps Script V8, существующие Node VM и Puppeteer-проверки; новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-12-15-telegram-notifications-design.md`

## Global Constraints

- Не добавлять Telegram-уведомление о превышении лимита и не менять существующие browser notifications.
- Сообщения отправляются отдельно; слоты — около 09:00 и 21:00 `Europe/Moscow`, без пользовательской настройки времени.
- Суммы в Telegram всегда видимы; текст plain text, без HTML.
- `DB.telegramNotifs` входит в Drive payload и JSON backup; bot token, markers и scheduler state туда не входят.
- Все обычные изменения настроек идут через `saveDB()` и общий `syncCycle()`; прямого push до pull нет.
- Backend становится `11.4`; старый не-force payload без `telegramNotifs` не затирает Drive-поле.
- Не создавать отдельные клиентские JS-файлы и не добавлять библиотеки или build step.
- Сохранить формулы `_calendarOccurrences()`, `depositValueAt()` и `_monthForecast()`, включая `specPlan`, tombstones и чистые календарные даты.
- Не выполнять git commit/push без отдельного явного запроса пользователя.

## Review Focus

- Повреждённые записи с пустой или невалидной датой: пропускать только такую запись, не прерывая остальные уведомления; проверки в Tasks 3–5.
- Старый backup без нового поля: не включать отправку неожиданно; текущие настройки сохраняются, backup с полем восстанавливает его — проверка в Task 1.
- Бот без token/allowed user ID: планировщик завершается без Bot API и без sent-markers — проверка в Task 2.
- Очень длинные пользовательские названия: текст ограничивается безопасной длиной до Bot API, остальные сообщения продолжают отправляться — проверка в Task 2.
- Сбой сети после части успешных отправок: успешные keys не повторяются, failed key остаётся для retry — проверка в Task 2.

---

### Task 1: Drive-настройки и совместимость

**Files:**
- Modify: `index.html:1650-1810`, `index.html:10264-10290`, `index.html:12560-12654`
- Modify: `apps-script/Code.gs:66-105`
- Test: `tools/dt-check.mjs` рядом с sync/backup suites
- Test: `tools/gs-check.mjs` рядом с `saveData` checks

**Interfaces:**
- Produces: `_defaultTelegramNotifs()` возвращает новый объект `{enabled:false, updatedAt:0, types:{...}}` со всеми 11 типами `true`.
- Produces: `_mergeTelegramNotifs(d)` сравнивает `updatedAt`; remote выигрывает только при строго большем значении и возвращает `changed`.
- Produces: `_preserveTelegramNotifs(currentDb, incomingDb)` сохраняет Drive-поле только когда входящее поле отсутствует.

- [ ] **Step 1: Write failing client tests**

Добавить проверки: defaults не делят ссылки между вызовами; все ключи `plannedExpenses`, `plannedIncomes`, `deposits`, `grace`, `splits`, `assets`, `investments`, `missedExpenses`, `dailySummary`, `weeklySummary`, `negativeForecast` присутствуют; `buildPayload()` содержит объект; remote `updatedAt:200` заменяет local `100`, local `200` не заменяется remote `100` или равным `200`; отсутствующее remote-поле сохраняет local.

Backup с `telegramNotifs` восстанавливает объект, при `makeAuthoritative=true` получает свежий `updatedAt`; backup без поля сохраняет текущие настройки. Полная очистка возвращает `enabled:false`.

- [ ] **Step 2: Run client tests to verify failure**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: новые checks FAIL из-за отсутствия `_defaultTelegramNotifs` и merge-семантики.

- [ ] **Step 3: Write failing backend compatibility tests**

В `gs-check` создать Drive DB с `telegramNotifs.enabled:true`. Не-force `saveData()` payload без поля сохраняет его; payload с `enabled:false` принимает новое значение; force payload без поля полностью заменяет DB. Проверить, что `_mergeTelegramExpenses()` не удаляет поле.

- [ ] **Step 4: Run backend tests to verify failure**

Run: `node tools/gs-check.mjs`
Expected: старый payload теряет `telegramNotifs`, новые checks FAIL.

- [ ] **Step 5: Implement model, merge and preservation**

Инициализировать поле в `loadDB()` без включения отправки для старой базы. Подключить `_mergeTelegramNotifs(d)` к `mergePullData()` и его `changed` к `_ensureCatIds()`-гейту. Восстановление и очистка используют defaults; старый backup сохраняет текущее поле. В `saveData()` вызвать preservation до bot-expense merge, только для не-force.

- [ ] **Step 6: Run both suites**

Run both commands from Steps 2 and 4.
Expected: все новые и прежние checks PASS.

### Task 2: Планировщик, фильтры и надёжная доставка

**Files:**
- Modify: `apps-script/Telegram.gs:19-55`
- Test: `tools/gs-check.mjs:160-177`, setup checks и новая notification suite

**Interfaces:**
- Consumes: `db.telegramNotifs` из Task 1.
- Produces: `_telegramNotifConfig(db)` — sanitized `{enabled, types}` с defaults из спецификации.
- Produces: `_telegramNotificationSlot(dayKey, hour)` — `'morning'` для 9, `'evening'` для 21, иначе `null`.
- Produces candidate shape: `{key:string, type:string, text:string, cooldownDays:number}`; `cooldownDays:0` означает одноразовый key.
- Produces: `sendTelegramNotifications()`; позже использует `_telegramNotificationCandidates(db, dayKey, slot)` и `_telegramNegativeForecast(db, dayKey)`.
- Produces marker prefix `telegram-notif:` и state key `telegram-notif-forecast-state`.

- [ ] **Step 1: Extend harness and write failing scheduler tests**

Добавить mock `everyHours(1)` и `Utilities.formatDate(..., 'H')`. Обновить существующие setup expectations: один polling trigger плюс один `sendTelegramNotifications`; повторный setup не дублирует оба, disable удаляет оба и сохраняет unrelated.

Checks: час 8/10/20/22 не отправляет; 9 даёт morning, 21 evening; отсутствующие token или allowed ID, `enabled:false`, выключенный type и отсутствующий Drive file не вызывают `sendMessage`; включённые типы проходят независимо.

- [ ] **Step 2: Write failing delivery and cleanup tests**

Подменять `_telegramNotificationCandidates` fixture-функцией. Проверить отдельные `sendMessage` для двух candidates, повтор часа без дублей, `cooldownDays:3` до/после 72 часов, очистку только marker keys старше 120 дней и сохранение unrelated properties. Один failed `sendMessage` не ставит marker и не мешает следующему; повтор отправляет только failed. Название длиной 5000 символов ограничивается итоговый text до 4000 символов.

- [ ] **Step 3: Run backend tests to verify failure**

Run: `node tools/gs-check.mjs`
Expected: FAIL по `everyHours`, новому trigger и отсутствующему dispatcher.

- [ ] **Step 4: Implement trigger, config and dispatcher**

`setupTelegramPolling()` идемпотентно создаёт hourly trigger; `disableTelegram()` удаляет оба handler. Dispatcher получает dayKey через существующий `yyyy-MM-dd`, hour через `'H'`, читает Drive один раз, фильтрует config/types и markers. Marker ставится только после успешного `_telegramApi('sendMessage')`; chat ID — `TELEGRAM_ALLOWED_USER_ID`, parse mode не задаётся. Ошибки отдельных отправок накапливаются для журнала без токена; успешные не откатываются.

Оставить вызов forecast за отдельной веткой `if (type === 'negativeForecast')`, реализацию которой добавит Task 6; до неё morning candidates продолжают работать.

- [ ] **Step 5: Run backend suite**

Run: `node tools/gs-check.mjs`
Expected: все scheduler/delivery и прежние bot checks PASS.

### Task 3: Календарные occurrence и напоминания планов

**Files:**
- Modify: `apps-script/Telegram.gs`
- Test: `tools/gs-check.mjs`

**Interfaces:**
- Consumes: candidate shape и config из Task 2.
- Produces: `_telegramCalendarOccurrences(db, y, m)` — массив occurrence с `key`, `planId`, `originDate`, `date`, `type`, `title`, `amount`, `factId`, `confirmed`.
- Produces: `_telegramDatedCandidates(db, dayKey)` — планы и позднее системные события.
- Produces: `_telegramNotificationCandidates(db, dayKey, slot)` — в morning включает dated candidates; вечером их не возвращает.

- [ ] **Step 1: Write failing occurrence parity tests**

Проверить none/weekly/monthly/yearly, 31-е число с возвратом к 31 после февраля, 29 февраля, inclusive `until`, перенос внутри и между месяцами, skip и локальные amount/title. `factId` на неудалённый факт подтверждает occurrence; tombstone снова открывает план; snapshot подтверждённого переноса сохраняется. Пустые/невалидные `startDate`, exception date и записи `null` пропускаются без исключения.

- [ ] **Step 2: Write failing dated-candidate tests**

Для expense и income отдельно: diff `-3` даёт `upcoming`, `0` — `due`, `1` — overdue с `cooldownDays:3`, `4`, `30` — тот же overdue key, `31` — нет candidate. Подтверждённые, skipped и `_deleted` не возвращаются. Keys содержат plan ID, origin date и stage; text содержит название, сумму, дату и статус.

- [ ] **Step 3: Run backend tests to verify failure**

Run: `node tools/gs-check.mjs`
Expected: FAIL из-за отсутствующих calendar helpers/candidates.

- [ ] **Step 4: Implement pure calendar and candidate helpers**

Перенести правила `_calDate*`, `_calMatchesDate()` и `_calendarOccurrences()` с явным `db` вместо глобального `DB`. Не использовать локальные браузерные `Date` или UTC-парсинг ISO. Добавить общий dated-stage builder с горизонтом 30 дней и cooldown 3 для просрочки; expense/income получают разные type keys.

- [ ] **Step 5: Run backend suite**

Run: `node tools/gs-check.mjs`
Expected: все calendar/candidate checks PASS.

### Task 4: Вклады, грейс, сплиты, счета и инвестиции

**Files:**
- Modify: `apps-script/Telegram.gs`
- Test: `tools/gs-check.mjs`

**Interfaces:**
- Consumes: `_telegramDatedCandidates(db, dayKey)` и dated-stage builder из Task 3.
- Produces: `_telegramDepositValueAt(d, dateStr)` — число по правилам `depositValueAt()`.
- Produces: `_telegramActivityCandidates(db, dayKey, slot)` — assets 1/16 и investments старше 30 дней; позднее также вечерние activity/summary candidates.
- Extends: `_telegramDatedCandidates()` добавляет deposits/grace/splits; `_telegramNotificationCandidates()` добавляет asset routine candidates.

- [ ] **Step 1: Write failing deposit valuation tests**

Проверить simple interest `'end'`, monthly capitalization с короткими месяцами, contribution со своей даты, ручную accrual correction и точный `finalAmount` на/после `endDate`. Арифметические expected values берутся из существующих deposit fixtures; добавить один клиентский parity check в Task 6 через injection серверного helper.

- [ ] **Step 2: Write failing system-event tests**

Deposit/grace/split используют те же `-3/0/+1/+30/+31` правила. Закрытый или удалённый deposit, удалённый credit и `payment.paid:true` не создают candidates. Split key содержит credit ID, payment index и исходную дату. Текст вклада содержит `_telegramDepositValueAt(d,endDate)`, грейса — `payoffAmount`, сплита — payment amount.

- [ ] **Step 3: Write failing routine-asset tests**

Assets приходят только 1/16 в morning; существующий неудалённый банковский snapshot на dayKey подавляет сообщение. Investment snapshot возраста 30 дней не отправляется, 31 — отправляется с `cooldownDays:7`; новый snapshot образует новый key, отсутствие snapshots и невалидная дата пропускаются. Evening не возвращает эти types.

- [ ] **Step 4: Run backend tests to verify failure**

Run: `node tools/gs-check.mjs`
Expected: FAIL по valuation и system/routine candidates.

- [ ] **Step 5: Implement valuation and asset candidates**

Перенести `_depAccrualRows` и необходимые deposit helpers без изменения банков или DB. Использовать общий dated-stage builder. Routine helpers читают последние реальные snapshot dates, не `_buildAssetSeries()` и не производные даты.

- [ ] **Step 6: Run backend suite**

Run: `node tools/gs-check.mjs`
Expected: все asset/deposit/credit checks PASS.

### Task 5: Пропущенные расходы и сводки

**Files:**
- Modify: `apps-script/Telegram.gs`
- Test: `tools/gs-check.mjs`

**Interfaces:**
- Consumes: `_telegramActivityCandidates(db, dayKey, slot)` из Task 4.
- Produces: `_telegramSummaryCandidates(db, dayKey, slot)` — missed expenses, daily и Sunday weekly candidates.

- [ ] **Step 1: Write failing activity tests**

В evening без неудалённых расходов за dayKey появляется `missedExpenses`; любая неудалённая запись подавляет его, tombstone — нет. Morning его нет. Невалидные записи не прерывают остальные candidates.

Daily всегда имеет key даты и содержит count/sum expenses, count/sum incomes и `income-expense`; нулевой день даёт нулевую сводку. Weekly появляется только в воскресенье evening, покрывает понедельник–воскресенье, содержит итоги и не более трёх категорий по убыванию расходов; равные суммы сортируются по имени для стабильности. Планы и tombstones не учитываются, копейки округляются только при форматировании.

- [ ] **Step 2: Run backend tests to verify failure**

Run: `node tools/gs-check.mjs`
Expected: FAIL по отсутствующим summary candidates.

- [ ] **Step 3: Implement activity and summary helpers**

Фильтровать фактические коллекции по чистым day keys. Weekly boundaries вычислять календарно от воскресенья. Подключить summary candidates к общему `_telegramNotificationCandidates()` без изменения dispatcher.

- [ ] **Step 4: Run backend suite**

Run: `node tools/gs-check.mjs`
Expected: все activity/summary checks PASS.

### Task 6: Отрицательный прогноз и cross-runtime parity

**Files:**
- Modify: `apps-script/Telegram.gs`
- Test: `tools/gs-check.mjs`
- Test: `tools/dt-check.mjs` рядом с forecast/deposit suites

**Interfaces:**
- Produces: `_telegramMonthForecast(db, y, m, dayKey)` — объект как `_monthForecast()`, минимум `{total}` плюс поля, нужные внутренним helpers.
- Produces: `_telegramNegativeForecast(db, dayKey)` — `null` или `{income, expenses, deficit}`.
- Extends: `sendTelegramNotifications()` управляет `telegram-notif-forecast-state`.

- [ ] **Step 1: Write failing server forecast tests**

Прозрачный fixture: 15 декабря, один обычный расход 100 ₽ 1 декабря, без истории и особых — `total:207`; income 100 ₽ даёт `{income:100, expenses:207, deficit:107}`. Проверить income 207/208 → нет candidate, planned income не учитывается, future-dated actual income учитывается, tombstones исключаются.

Отдельные fixtures проверяют `futPlanned`, one-off, obligatory, median historical pace, mean×frequency с фильтром ≥2 месяцев и ручной `specPlan`, включая нулевой override. Невалидные расходы не ломают расчёт.

- [ ] **Step 2: Write failing forecast delivery tests**

Negative morning отправляет суммы; повтор в тот же день и через 6 дней не отправляет, через 7 — отправляет. Неотрицательный результат сбрасывает episode; новый negative отправляется сразу. Новый месяц сбрасывает state. Выключенный type и non-morning slot не меняют state. Send failure не обновляет `lastSent`.

- [ ] **Step 3: Write failing client/server parity checks**

В `dt-check` прочитать `apps-script/Telegram.gs` через Node `readFileSync`, выполнить source в isolated test page и сравнить `_telegramMonthForecast(DB,y,m,dayKey).total` с `_monthForecast(y,m).total` на fixture и demo DB; аналогично сравнить `_telegramDepositValueAt(d,d.endDate)` с `depositValueAt(d,d.endDate)` для каждого demo deposit. Использовать одинаковый текущий dayKey; не выполнять network или scheduler functions.

- [ ] **Step 4: Run both suites to verify failure**

Run: `node tools/gs-check.mjs` и полный `dt-check` с `CHROME_PATH`.
Expected: FAIL по server forecast/state/parity.

- [ ] **Step 5: Implement forecast and episode state**

Перенести существующие special/forecast helpers с явными `db` и `dayKey`; не создавать упрощённую формулу. Dispatcher хранит `{month, negative, lastSent}` только после успешной отправки, повторяет negative не чаще 7 дней и сбрасывает episode после nonnegative. Добавить candidate type `negativeForecast` в morning.

- [ ] **Step 6: Run both suites**

Run both commands from Step 4.
Expected: все forecast/parity и прежние checks PASS.

### Task 7: Страница настроек Telegram

**Files:**
- Modify: `index.html:680-744`, page markup, `showPage()` mapping и notification section `index.html:10326`
- Test: `tools/dt-check.mjs` новая settings suite на 390 и 1280 px

**Interfaces:**
- Consumes: `_defaultTelegramNotifs()` и `_mergeTelegramNotifs()` из Task 1.
- Produces: `showPage('telegram-notifs')`, `renderTelegramNotifSettings()`, `toggleTelegramNotifs()`, `toggleTelegramNotifType(type)`.

- [ ] **Step 1: Write failing UI tests**

Открыть «Настройки → Telegram» и проверить master плюс 11 rows с точными подписями. Переключатели имеют `type="button"` и `aria-pressed`; disabled master визуально отключает type controls без потери их значений. Toggle обновляет только нужное поле, ставит новый `updatedAt`, вызывает `saveDB()` и один `syncCycle()` при заданном `DB.syncUrl`; без URL сетевой вызов не выполняется. Возврат ведёт в Settings, повторный render сохраняет выбор.

Проверить подсказку о Drive/боте, расписание 09/21, отсутствие настройки лимита на этой странице, отсутствие horizontal overflow на 390 и корректную ширину на 1280. Старый browser toggle и threshold продолжают работать.

- [ ] **Step 2: Run client tests to verify failure**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: FAIL по отсутствующей странице и handlers.

- [ ] **Step 3: Implement settings page with existing patterns**

Добавить row «Telegram» в существующий раздел уведомлений и подстраницу через общий `showPage()`, без нового nav item. Использовать `.settings-list`, `.setting-row`, `.sw-track`, `.sw-thumb`; новых CSS-цветов и зависимостей нет. Изменения сохраняются локально сразу, синхронизация использует общий in-flight cycle и dirty generation.

- [ ] **Step 4: Run client suite**

Run command from Step 2.
Expected: все UI и прежние checks PASS.

### Task 8: Версии, документация и полная проверка

**Files:**
- Modify: `index.html` About, stylesheet query и `APPS_SCRIPT_VERSION`
- Modify: `apps-script/Code.gs:11-16`
- Modify: `sw.js`
- Modify: `README.md`, `AGENTS.md`, `CLAUDE.md`
- Test: `tools/gs-check.mjs`, `tools/dt-check.mjs`, `tools/shots.mjs`

**Interfaces:**
- Consumes: полный dispatcher и UI из Tasks 1–7.
- Produces: client `v1.96.0`, backend `11.4`, повторная установка hourly trigger через `setupTelegramPolling()`.

- [ ] **Step 1: Add remaining integration assertions**

Проверить полный morning и evening run на одной Drive DB: каждое включённое событие — отдельный `sendMessage`, выключенные типы отсутствуют, budget-limit notification не создаётся, payload/логи не содержат bot token или sync token. Проверить backend `VERSION === '11.4'` и клиентский `APPS_SCRIPT_VERSION === '11.4'`.

- [ ] **Step 2: Update versions and operator documentation**

Обновить видимую версию, `const V`, CSS query `v=1.96.0`. README/AGENTS/CLAUDE: 11 типов, отдельные сообщения, расписание, всегда видимые суммы, Drive freshness, LWW/backup semantics, 30-дневный overdue horizon, backend 11.4 и обязательный повторный `setupTelegramPolling()` после deployment. Новых PRECACHE resources не добавлять.

- [ ] **Step 3: Run syntax and all automated checks**

Run:
```bash
node -e "const html=require('fs').readFileSync('index.html','utf8');const re=/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g;let m,ok=true;while((m=re.exec(html))){try{new Function(m[1])}catch(e){ok=false;console.log('FAIL:',e.message)}};console.log(ok?'syntax OK':'ERRORS');process.exit(ok?0:1)"
node tools/gs-check.mjs
CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs
```
Expected: `syntax OK`, все server/browser checks PASS.

- [ ] **Step 4: Run and inspect screenshots**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/shots.mjs`
Inspect Settings/Telegram на 390/1280/1600 и существующие страницы на регрессии. Удалить только созданные проверкой снимки/временные файлы, если они не нужны; `tools/shots/` не коммитить.

- [ ] **Step 5: Check final workspace and record manual deployment requirement**

Run: `git status --short`
Expected: только исходные изменения пользователя, утверждённые spec/plan и перечисленные deliverables; тестовых логов и screenshots нет. Не развёртывать Apps Script и не отправлять реальные Telegram-сообщения без явного запроса. В финальном отчёте отдельно указать, что реальная доставка требует backend deployment, повторного setup и ручной проверки с личным ботом.
