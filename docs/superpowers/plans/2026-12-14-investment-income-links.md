# Investment Income Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Исключить повторную запись купонов и других уже учтённых доходов при автоматическом создании прибыли при полном выводе инвестсчёта.

**Architecture:** Добавить обычным записям `DB.incomes` необязательный `invId` и выбор счёта в существующей модалке дохода. При полном выводе один общий расчёт сравнит итоговую прибыль с неудалёнными связанными доходами до даты закрытия и создаст только положительный неучтённый остаток.

**Tech Stack:** Ванильный JavaScript и HTML в `index.html`, Node VM/Puppeteer-проверки в `tools/dt-check.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-14-investment-income-links-design.md`

## Global Constraints

- Не менять снимки, пополнения/выводы, банковские переводы, архив и XIRR.
- Сохранять копейки через `parseMoney()`; не создавать нулевые или отрицательные доходы.
- Не угадывать `invId` по тегам или источникам; старые доходы связываются только пользователем.
- Все новые и изменённые записи получают стандартный `updatedAt`; `invId` естественно входит в существующий payload и LWW-merge.
- Не добавлять зависимости, отдельные JS-файлы или сборку; не выполнять git-операции без отдельного запроса пользователя.

## Review Focus

- Доход без связи или со связью с другим счётом не должен уменьшать прибыль — проверка в Task 2, Step 1.
- Tombstone и доход после даты закрытия не должны вычитаться — проверка в Task 2, Step 1.
- Полностью или избыточно учтённая прибыль не должна создавать доход, тег или отрицательный остаток — проверка в Task 2, Step 1.
- Повторный цикл пополнения и полного вывода должен учитывать ранее автоматически созданную прибыль — проверка в Task 2, Step 1.
- Очистка связи при редактировании должна перезаписывать старый `invId`, а не сохранять его через spread — проверка в Task 1, Step 1.

---

### Task 1: Связь дохода с инвестсчётом

**Files:**
- Modify: `index.html:767-781`, `index.html:3862-3908`
- Test: `tools/dt-check.mjs`, новая сюита рядом с проверками доходов либо инвестиций

**Interfaces:**
- Consumes: существующие `openAddIncome()`, `editIncome(id, e)`, `saveIncome()`, `DB.investments`, `DB.incomes`.
- Produces: `_fillIncomeInvestmentSelect(selectedInvId)` заполняет `#inc-investment`; сохранённый доход имеет необязательный `invId: string`. Пустой select очищает связь.

- [x] **Step 1: Добавить failing-проверки выбора и редактирования связи**

Проверить:
- `openAddIncome()` показывает select с пустым вариантом и двумя неудалёнными счетами; выбор `inv-test`, источник `Купон ОФЗ`, сумма `50.25` и сохранение создают один доход с `invId === 'inv-test'` и точной суммой.
- `editIncome()` подставляет существующий `invId`; смена на второй счёт обновляет ту же запись по `id`, не добавляет новую и обновляет `updatedAt`.
- Повторное редактирование с пустым select удаляет связь (`!inc.invId`), а обычный доход без выбора сохраняется без `invId`.
- Для уже связанного дохода недоступный/удалённый выбранный счёт не теряется при открытии модалки.

- [x] **Step 2: Запустить браузерные проверки и убедиться в ожидаемом FAIL**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: новые проверки FAIL из-за отсутствующего `#inc-investment`; существующие проверки остаются PASS.

- [x] **Step 3: Добавить select и сохранение `invId`**

В `modal-income` добавить select `#inc-investment` с пустым вариантом «— не связан —» и подсказкой, что связь нужна для купона, дивиденда или прибыли. `_fillIncomeInvestmentSelect(selectedInvId)` сортирует неудалённые счета по имени, включает текущие и архивные, а при редактировании сохраняет выбранный недоступный `invId` отдельным вариантом.

Вызывать helper из `openAddIncome()` с пустым значением и из `editIncome()` с `inc.invId`. В `saveIncome()` записывать `invId: value || undefined`, чтобы spread при редактировании действительно очищал прежнюю связь. Не менять остальные поля и общий `saveDB()`.

- [x] **Step 4: Запустить проверки задачи**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все проверки PASS; новые доходы и редактирование старых работают через реальные DOM-обработчики.

### Task 2: Только неучтённый остаток при полном выводе

**Files:**
- Modify: `index.html:7357-7379`, `index.html:7436-7483`
- Test: `tools/dt-check.mjs:2999-3119`
- Modify: `AGENTS.md`, раздел «Прогнозы и активы»
- Modify: `.claude/skills/void-assets/SKILL.md:15`

**Interfaces:**
- Consumes: `invId` из Task 1, `_invDraft(inv)`, `_invCashTotals(inv, dateStr)`, `invValueAt(inv, dateStr)`.
- Produces: `_invRecordedIncome(invId, dateStr)` → сумма подходящих доходов; `_invCloseIncome(draft, dateStr)` → `{profit, recorded, remaining}` с копейками и `remaining = max(0, profit − recorded)`.

- [x] **Step 1: Добавить failing-проверки защиты от задвоения**

Использовать существующий `reset(p, true)`: внесено `800.25`, полная стоимость/вывод `1000.55`, прибыль `200.30`.

Проверить:
- связанный доход `50.25` оставляет автоматический доход `150.05`; preview показывает прибыль, вычет и остаток;
- связанные `200.30` и отдельно `250` дают ноль новых доходов, disabled checkbox и скрытый выбор тега; справочник тегов не меняется;
- доход без `invId`, доход другого счёта, tombstone и связанный доход с датой позже закрытия не вычитаются — автоматическая прибыль остаётся `200.30`;
- обычный полный вывод без связанных доходов по-прежнему создаёт `200.30`, теперь с `invId === 'inv-test'`;
- после первого закрытия и автоматического дохода `200.30`, нового пополнения `1000`, снимка `1200` и повторного полного вывода создаётся только новый остаток `200`, а не вся накопленная прибыль `400.30`;
- частичный вывод, убыток, нулевой результат, снятая галочка и задний вывод сохраняют прежнее поведение.

- [x] **Step 2: Запустить браузерные проверки и убедиться в ожидаемом FAIL**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: новые проверки FAIL, потому что полный вывод пока записывает всю прибыль и не ставит `invId`.

- [x] **Step 3: Централизовать расчёт остатка и обновить preview**

`_invRecordedIncome(invId, dateStr)` суммирует только `!_deleted`, совпадающий `invId`, валидную дату `<= dateStr` и положительную сумму; результат пропускает через `parseMoney()`. `_invCloseIncome(draft, dateStr)` использует текущее условие нулевого остатка на `today()` и `_invCashTotals()`, затем возвращает `profit`, `recorded`, `remaining`.

В `_updateInvCloseIncome()` использовать общий объект расчёта. При `recorded > 0` выводить три понятные суммы; при нулевом `remaining` сообщить, что прибыль уже учтена. Checkbox доступен только при `remaining > 0`, выбор тега виден только при включённой галочке и положительном остатке.

- [x] **Step 4: Создавать только остаток с `invId`**

В `saveInvContribution()` рассчитывать `_invCloseIncome(draft, date)` до мутации исходного счёта. Заменить условие создания дохода на `remaining > 0 && checked`, сохранить запись с `amount: remaining` и `invId: v.id`. Не добавлять тег «Инвестиции», если доход не создаётся. Обновить toast, чтобы он сообщал фактически записанный остаток.

- [x] **Step 5: Обновить доменную документацию**

В `AGENTS.md` и `.claude/skills/void-assets/SKILL.md` зафиксировать необязательный `DB.incomes[].invId`, ручное связывание старых доходов, фильтры вычета и создание только неучтённого остатка. Сохранить правило, что последующие правки снимков и операций не пересчитывают созданный доход.

- [x] **Step 6: Прогнать полную проверку deliverable**

Run: `CHROME_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node tools/dt-check.mjs`
Expected: все браузерные проверки PASS, включая fixture и demo.

Run: `node -e "const html=require('fs').readFileSync('index.html','utf8');const re=/<script(?![^>]*src)[^>]*>([\\s\\S]*?)<\\/script>/g;let m,ok=true;while((m=re.exec(html))){try{new Function(m[1])}catch(e){ok=false;console.log('FAIL:',e.message)}};console.log(ok?'syntax OK':'ERRORS')"`
Expected: `syntax OK`.

Run: `node tools/gs-check.mjs`
Expected: все серверные проверки PASS; backend не изменялся.

- [x] **Step 7: Проверить итоговый набор файлов**

Run: `git status --short`
Expected: только утверждённые design/plan-документы, `index.html`, `tools/dt-check.mjs`, `AGENTS.md`, `.claude/skills/void-assets/SKILL.md` и ранее существовавшие пользовательские изменения. Удалить только созданные проверками ненужные артефакты.
