// Проверки Apps Script без развёртывания и сети: node tools/gs-check.mjs
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function loadGs(options = {}) {
  const files = {};
  const properties = {
    TELEGRAM_BOT_TOKEN: 'test-token',
    TELEGRAM_ALLOWED_USER_ID: '42',
    ...(options.properties || {}),
  };
  const cache = {};
  const cacheExpires = {};
  const calls = { drive: [], urlFetch: [], cache: [] };
  let nextFileId = 1;
  let nextUuid = 1;
  const currentTime = () => options.now === undefined
    ? Date.now()
    : new Date(typeof options.now === 'function' ? options.now() : options.now).getTime();
  class GsDate extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(currentTime());
    }
    static now() { return currentTime(); }
  }

  function addFile(name, content) {
    const id = 'file-' + nextFileId++;
    const file = {
      id, name, content: String(content), trashed: false, updated: new Date(0),
      getId() { return id; },
      getName() { return name; },
      isTrashed() { return this.trashed; },
      setTrashed(value) { this.trashed = !!value; },
      getSize() { return this.content.length; },
      setContent(value) {
        calls.drive.push({ method: 'setContent', args: [id, value] });
        const fail = typeof options.failWrite === 'function' ? options.failWrite() : options.failWrite;
        if (fail) throw new Error('Тестовый сбой записи Drive');
        this.content = String(value);
        this.updated = new Date(currentTime());
      },
      getLastUpdated() { return this.updated; },
      getBlob() { return { getDataAsString: () => this.content }; },
    };
    files[id] = file;
    return file;
  }
  if (options.db !== null) addFile('nto_data.json', JSON.stringify(options.db || { templates: [], expenses: [] }));

  function iterator(list) {
    let i = 0;
    return { hasNext: () => i < list.length, next: () => list[i++] };
  }
  const scriptProperties = {
    getProperty: key => Object.prototype.hasOwnProperty.call(properties, key) ? properties[key] : null,
    getProperties: () => ({ ...properties }),
    setProperty(key, value) {
      const fail = typeof options.failPropertySet === 'function' ? options.failPropertySet(key) : options.failPropertySet;
      if (fail) throw new Error('Тестовый сбой записи Properties');
      properties[key] = String(value);
    },
    deleteProperty(key) { delete properties[key]; },
  };
  const sandbox = {
    Date: GsDate,
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput(content) {
        return {
          content, mimeType: null,
          getData() { return this.content; },
          getMimeType() { return this.mimeType; },
          setMimeType(value) { this.mimeType = value; return this; },
        };
      },
    },
    DriveApp: {
      getFileById(id) {
        calls.drive.push({ method: 'getFileById', args: [id] });
        if (!files[id]) throw new Error('Файл не найден');
        return files[id];
      },
      getFilesByName(name) {
        calls.drive.push({ method: 'getFilesByName', args: [name] });
        return iterator(Object.values(files).filter(f => f.name === name));
      },
      createFile(name, content) {
        calls.drive.push({ method: 'createFile', args: [name, content] });
        return addFile(name, content);
      },
      searchFiles(query) {
        calls.drive.push({ method: 'searchFiles', args: [query] });
        const match = query.match(/title contains '([^']+)'/);
        const filesFound = Object.values(files).filter(f => !match || f.name.includes(match[1]));
        return iterator(filesFound);
      },
    },
    PropertiesService: { getScriptProperties: () => scriptProperties },
    CacheService: {
      getScriptCache: () => ({
        get(key) {
          if (cacheExpires[key] && cacheExpires[key] <= currentTime()) {
            delete cache[key];
            delete cacheExpires[key];
          }
          return Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null;
        },
        put(key, value, expirationInSeconds) {
          calls.cache.push({ method: 'put', key, value: String(value), expirationInSeconds });
          const fail = typeof options.failCachePut === 'function' ? options.failCachePut(key) : options.failCachePut;
          if (fail) throw new Error('Тестовый сбой записи Cache');
          cache[key] = String(value);
          cacheExpires[key] = currentTime() + expirationInSeconds * 1000;
        },
        remove(key) { delete cache[key]; delete cacheExpires[key]; },
      }),
    },
    LockService: {
      getUserLock: () => ({ tryLock: () => true, releaseLock() {} }),
      getScriptLock: () => ({
        waitLock() { if (options.onLockWait) options.onLockWait(); },
        releaseLock() {},
      }),
    },
    UrlFetchApp: {
      fetch(url, fetchOptions = {}) {
        calls.urlFetch.push({ url, options: fetchOptions });
        const method = url.slice(url.lastIndexOf('/') + 1);
        const payload = JSON.parse(fetchOptions.payload || '{}');
        const fail = typeof options.failTelegram === 'function'
          ? options.failTelegram(method, payload)
          : options.failTelegram;
        const custom = typeof options.telegramResponse === 'function'
          ? options.telegramResponse(method, payload)
          : options.telegramResponses && options.telegramResponses[method];
        return { getContentText: () => JSON.stringify(fail
          ? { ok: false, error_code: 500, description: 'Тестовый сбой Telegram ' + method }
          : { ok: true, result: custom === undefined ? {} : custom }) };
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid() { return 'uuid-' + nextUuid++; },
      computeDigest(_algorithm, value) {
        return [...createHash('sha256').update(String(value), 'utf8').digest()];
      },
      formatDate(date, timeZone, format) {
        if (format === 'H') return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(date);
        if (format !== 'yyyy-MM-dd') throw new Error('Неизвестный формат даты: ' + format);
        return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
      },
    },
    Session: { getScriptTimeZone: () => 'Europe/Moscow' },
    ScriptApp: {
      getProjectTriggers: () => (options.triggers || []).slice(),
      deleteTrigger(trigger) {
        const triggers = options.triggers || (options.triggers = []);
        const index = triggers.indexOf(trigger);
        if (index >= 0) triggers.splice(index, 1);
      },
      newTrigger: name => ({
        timeBased: () => ({
          everyHours: hours => ({
            create: () => {
              const trigger = { handlerFunction: name, hours, getHandlerFunction: () => name };
              (options.triggers || (options.triggers = [])).push(trigger);
              return trigger;
            },
          }),
          everyMinutes: minutes => ({
            create: () => {
              const trigger = { handlerFunction: name, minutes, getHandlerFunction: () => name };
              (options.triggers || (options.triggers = [])).push(trigger);
              return trigger;
            },
          }),
        }),
      }),
    },
    Logger: { log: (...args) => calls.urlFetch.push({ log: args.map(String).join(' ') }) },
    MimeType: { PLAIN_TEXT: 'text/plain' },
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(ROOT, 'apps-script/Code.gs'), 'utf8'), context, { filename: 'Code.gs' });
  const telegramPath = join(ROOT, 'apps-script/Telegram.gs');
  if (options.telegram !== false && existsSync(telegramPath)) {
    vm.runInContext(readFileSync(telegramPath, 'utf8'), context, { filename: 'Telegram.gs' });
  }
  const state = {
    files, properties, cache,
    get db() {
      const file = Object.values(files).find(f => f.name === 'nto_data.json' && !f.trashed);
      return file ? JSON.parse(file.content) : null;
    },
  };
  return { context, state, calls };
}

function eq(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: ожидалось ${expected}, получено ${actual}`);
}

const checks = [];
function check(name, fn) { checks.push({ name, fn }); }

const db = { templates: [
  { id: 't1', name: 'Кофе', amount: 350, cat: 1, catId: 'c1' },
  { id: 't2', name: 'Такси', amount: 12.5, cat: 2, catId: 'c2' },
  { id: 't3', name: 'Удалён', amount: 999, _deleted: true },
], expenses: [] };

function message(text, overrides = {}) {
  return {
    message_id: 1,
    from: { id: 42, first_name: 'Тест' },
    chat: { id: 42, type: 'private' },
    text,
    ...overrides,
  };
}

function post(context, body) {
  return context.doPost({
    postData: { contents: JSON.stringify(body) },
    parameter: {},
  });
}

function sentPayload(calls, index = 0) {
  eq(calls.urlFetch[index].url, 'https://api.telegram.org/bottest-token/sendMessage', 'URL Bot API');
  return JSON.parse(calls.urlFetch[index].options.payload);
}

check('backend без Telegram.gs сохраняет Drive API и не обрабатывает Telegram updates', () => {
  const { context, state, calls } = loadGs({ db, telegram: false });
  const pulled = JSON.parse(post(context, { action: 'pull' }).getData());
  eq(pulled.templates.length, 3, 'pull без Telegram-модуля');
  const pushed = JSON.parse(post(context, {
    action: 'push',
    data: { templates: [], expenses: [{ id: 'pwa', amount: 10, updatedAt: 1 }] },
  }).getData());
  eq(pushed.ok, true, 'push без Telegram-модуля');
  eq(state.db.expenses[0].id, 'pwa', 'push сохранил payload');
  const fetchCount = calls.urlFetch.length;
  const writeCount = calls.drive.filter(call => call.method === 'setContent').length;
  const ignored = JSON.parse(post(context, { message: message('/start') }).getData());
  eq(ignored.error, 'Unknown action: ', 'Telegram update не является Drive action');
  eq(calls.urlFetch.length, fetchCount, 'нет обращения к Bot API');
  eq(calls.drive.filter(call => call.method === 'setContent').length, writeCount, 'нет записи Drive из Telegram update');
});

check('delete отключает webhook без раскрытия токена', () => {
  const { context, calls } = loadGs({ db });
  const result = context.deleteTelegramWebhook();
  eq(result, undefined, 'delete не возвращает ответ Bot API');
  eq(calls.urlFetch.length, 1, 'один вызов Bot API');
  eq(calls.urlFetch[0].url, 'https://api.telegram.org/bottest-token/deleteWebhook', 'метод deleteWebhook');
  eq(calls.urlFetch[0].options.payload, '{}', 'пустой payload');
  eq(calls.urlFetch.filter(call => call.log).length, 0, 'delete ничего не печатает');
});

check('polling setup отключает webhook и создаёт polling и notification триггеры', () => {
  const triggers = [];
  const { context, calls } = loadGs({ db, triggers });
  context.setupTelegramPolling();
  eq(calls.urlFetch[0].url, 'https://api.telegram.org/bottest-token/deleteWebhook', 'webhook отключён');
  eq(triggers.length, 2, 'два триггера');
  eq(triggers[0].handlerFunction, 'pollTelegramUpdates', 'обработчик polling');
  eq(triggers[0].minutes, 1, 'интервал минуты');
  eq(triggers[1].handlerFunction, 'sendTelegramNotifications', 'обработчик уведомлений');
  eq(triggers[1].hours, 1, 'интервал уведомлений — час');
  context.setupTelegramPolling();
  eq(triggers.length, 2, 'повторный setup не дублирует триггеры');
});

check('disable удаляет polling и webhook, сохраняет настройки и позволяет включить бота снова', () => {
  const trigger = handlerFunction => ({ handlerFunction, getHandlerFunction: () => handlerFunction });
  const triggers = [trigger('pollTelegramUpdates'), trigger('sendTelegramNotifications'), trigger('unrelated'), trigger('pollTelegramUpdates'), trigger('sendTelegramNotifications')];
  const { context, state, calls } = loadGs({ db, triggers });
  context.disableTelegram();
  eq(triggers.length, 1, 'удалены все polling-триггеры');
  eq(triggers[0].handlerFunction, 'unrelated', 'посторонний триггер сохранён');
  eq(calls.urlFetch[0].url, 'https://api.telegram.org/bottest-token/deleteWebhook', 'webhook отключён');
  context.disableTelegram();
  eq(triggers.length, 1, 'повторное отключение не меняет триггеры');
  eq(state.properties.TELEGRAM_BOT_TOKEN, 'test-token', 'токен сохранён');
  eq(state.properties.TELEGRAM_ALLOWED_USER_ID, '42', 'user ID сохранён');
  context.setupTelegramPolling();
  eq(triggers.filter(item => item.handlerFunction === 'pollTelegramUpdates').length, 1, 'повторное включение создаёт один polling-триггер');
  eq(triggers.filter(item => item.handlerFunction === 'sendTelegramNotifications').length, 1, 'повторное включение создаёт один notification-триггер');
  eq(triggers.some(item => item.handlerFunction === 'unrelated'), true, 'повторное включение сохраняет посторонний триггер');
});

check('disable останавливает polling даже при ошибке deleteWebhook', () => {
  const triggers = [{ handlerFunction: 'pollTelegramUpdates', getHandlerFunction: () => 'pollTelegramUpdates' }];
  const { context } = loadGs({ db, triggers, failTelegram: method => method === 'deleteWebhook' });
  let threw = false;
  try { context.disableTelegram(); } catch (_) { threw = true; }
  eq(threw, true, 'ошибка Bot API не скрыта');
  eq(triggers.length, 0, 'polling-триггер удалён до ошибки Bot API');
});

check('polling обрабатывает сообщения и продвигает offset', () => {
  const update = { update_id: 100, message: { message_id: 1, from: { id: 42 }, chat: { id: 42, type: 'private' }, text: '/start' } };
  const { context, state, calls } = loadGs({ db, telegramResponses: { getUpdates: [update] } });
  context.pollTelegramUpdates();
  eq(state.properties.TELEGRAM_UPDATE_OFFSET, '101', 'следующий offset');
  const payload = JSON.parse(calls.urlFetch[0].options.payload);
  eq(payload.offset, 0, 'первый запуск без смещения');
  eq(payload.allowed_updates.join(','), 'message,callback_query', 'типы обновлений');
  const reply = sentPayload(calls, 1);
  eq(reply.text.includes('такси 450'), true, 'ответ на /start');
  eq(reply.reply_markup.is_persistent, true, 'постоянная клавиатура');
});

check('polling после ошибки повторяет update и подтверждает только после успеха', () => {
  let fail = true;
  const update = { update_id: 100, message: { message_id: 1, from: { id: 42 }, chat: { id: 42, type: 'private' }, text: '/start' } };
  const { context, state, calls } = loadGs({
    db,
    properties: { TELEGRAM_UPDATE_OFFSET: '100' },
    telegramResponses: { getUpdates: [update] },
    failTelegram: method => fail && method === 'sendMessage',
  });
  let threw = false;
  try { context.pollTelegramUpdates(); } catch (_) { threw = true; }
  eq(threw, true, 'ошибка отправки видна триггеру');
  eq(state.properties.TELEGRAM_UPDATE_OFFSET, '100', 'offset не продвинут после ошибки');
  fail = false;
  context.pollTelegramUpdates();
  eq(state.properties.TELEGRAM_UPDATE_OFFSET, '101', 'offset после успешной обработки');
  eq(calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage')).length, 2, 'одна повторная отправка');
});

check('подпись клавиатуры учитывает поля шаблонов и сохраняется после /start', () => {
  const { context, state, calls } = loadGs({ db });
  const initial = context._telegramKeyboardSignature(db);
  eq(initial.includes('Удалён'), false, 'удалённый шаблон не входит в подпись');
  const changed = JSON.parse(JSON.stringify(db));
  changed.templates[0].comment = 'Другой';
  eq(context._telegramKeyboardSignature(changed) === initial, false, 'комментарий меняет подпись');
  changed.templates.reverse();
  eq(context._telegramKeyboardSignature(changed) === initial, false, 'порядок меняет подпись');
  context._telegramHandleMessage(message('/start'));
  eq(state.properties.TELEGRAM_KEYBOARD_SIGNATURE, initial, 'подпись после успешного /start');
  eq(calls.urlFetch.length, 1, 'одно сообщение /start');
});

check('изменение суммы обновляет клавиатуру один раз', () => {
  const fixture = expenseFixture();
  const { context, state, calls } = loadGs({ db: fixture });
  context._telegramRememberKeyboard(fixture);
  const previous = state.properties.TELEGRAM_KEYBOARD_SIGNATURE;
  fixture.templates[0].amount = 20;
  Object.values(state.files)[0].content = JSON.stringify(fixture);
  context._telegramHandleMessage(message('Кофе — 20 ₽'));
  eq(calls.urlFetch.length, 2, 'клавиатура и подтверждение');
  eq(sentPayload(calls, 0).text, 'Шаблоны обновлены:', 'сообщение обновления');
  eq(state.properties.TELEGRAM_KEYBOARD_SIGNATURE === previous, false, 'подпись обновлена');
});

check('сбой клавиатуры не фиксирует подпись и повторяется без дубля расхода', () => {
  let fail = true;
  const fixture = expenseFixture();
  const { context, state, calls } = loadGs({
    db: fixture,
    failTelegram: method => fail && method === 'sendMessage',
  });
  context._telegramRememberKeyboard(fixture);
  const previous = state.properties.TELEGRAM_KEYBOARD_SIGNATURE;
  fixture.templates[0].amount = 20;
  Object.values(state.files)[0].content = JSON.stringify(fixture);
  let threw = false;
  try { context._telegramHandleMessage(message('Кофе — 20 ₽')); } catch (_) { threw = true; }
  eq(threw, true, 'ошибка отправки клавиатуры');
  eq(state.properties.TELEGRAM_KEYBOARD_SIGNATURE, previous, 'подпись не обновлена');
  eq(state.db.expenses.length, 1, 'расход уже сохранён');
  fail = false;
  context._telegramHandleMessage(message('Кофе — 20 ₽'));
  eq(state.db.expenses.length, 1, 'повтор не дублирует расход');
  eq(calls.urlFetch.length, 3, 'одна ошибка, затем клавиатура и подтверждение повторно доставлены');
});

check('старая operation не вызывает клавиатуру при актуальной подписи', () => {
  const fixture = expenseFixture();
  fixture.expenses.push({ id: 'existing', amount: 12.5, cat: 0, catId: 'c1', source: 'telegram' });
  const { context, state, calls } = loadGs({
    db: fixture,
    properties: {
      'operation:message:42:1': JSON.stringify({ id: 'existing', label: 'Кофе — 12,50 ₽', committed: true, notifications: { keyboard: false, confirmation: false }, createdAt: Date.now() }),
    },
  });
  context._telegramRememberKeyboard(fixture);
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(state.db.expenses.length, 1, 'повторная запись не создана');
  eq(calls.urlFetch.length, 1, 'только повторное подтверждение');
  eq(sentPayload(calls).reply_markup.inline_keyboard[0][0].callback_data, 'undo:existing', 'undo прежнего расхода');
});

check('подписи шаблонов и активная клавиатура', () => {
  const { context } = loadGs({ db });
  eq(context._telegramTemplateLabel(db.templates[0]), 'Кофе — 350 ₽', 'целая сумма');
  eq(context._telegramTemplateLabel(db.templates[1]), 'Такси — 12,50 ₽', 'копейки');
  eq(context._telegramKeyboard(db, 0).keyboard.flat().map(b => b.text).join('|'),
    'Кофе — 350 ₽|Такси — 12,50 ₽', 'активные шаблоны');
});

check('одиннадцать шаблонов разбиваются на две страницы', () => {
  const many = { templates: Array.from({ length: 11 }, (_, i) => ({ id: 't' + i, name: 'Шаблон ' + (i + 1), amount: i + 1 })) };
  const { context } = loadGs({ db: many });
  const first = context._telegramKeyboard(many, 0);
  const second = context._telegramKeyboard(many, 1);
  eq(first.keyboard.length, 6, 'пять строк шаблонов и навигация');
  eq(first.keyboard[5][0].text, 'Ещё 2/2', 'кнопка следующей страницы');
  eq(second.keyboard[0][0].text, 'Шаблон 11 — 11 ₽', 'одиннадцатый шаблон');
  eq(second.keyboard[1][0].text, 'Назад 1/2', 'кнопка предыдущей страницы');
});

check('/start отправляет постоянную клавиатуру', () => {
  const { context, calls } = loadGs({ db });
  context._telegramHandleMessage(message('/start'));
  eq(calls.urlFetch.length, 1, 'один вызов Telegram');
  const payload = sentPayload(calls);
  eq(payload.chat_id, 42, 'chat_id');
  eq(payload.reply_markup.resize_keyboard, true, 'resize_keyboard');
  eq(payload.reply_markup.is_persistent, true, 'is_persistent');
  eq(payload.reply_markup.one_time_keyboard, false, 'one_time_keyboard');
});

check('Ещё и Назад меняют только страницу клавиатуры', () => {
  const many = { templates: Array.from({ length: 11 }, (_, i) => ({ id: 't' + i, name: 'Шаблон ' + (i + 1), amount: i + 1 })), expenses: [] };
  const { context, state, calls } = loadGs({ db: many });
  context._telegramHandleMessage(message('Ещё 2/2'));
  let payload = sentPayload(calls);
  eq(payload.reply_markup.keyboard[0][0].text, 'Шаблон 11 — 11 ₽', 'вторая страница');
  eq(payload.reply_markup.keyboard[1][0].text, 'Назад 1/2', 'возврат на первую страницу');
  context._telegramHandleMessage(message('Назад 1/2'));
  payload = sentPayload(calls, 1);
  eq(payload.reply_markup.keyboard[5][0].text, 'Ещё 2/2', 'первая страница');
  eq(state.db.expenses.length, 0, 'расходы не созданы');
});

function expenseFixture() {
  return {
    categories: ['Еда', 'Такси'],
    catIds: ['c1', 'c2'],
    templates: [{ id: 't1', name: 'Кофе', amount: 12.5, cat: 0, catId: 'c1', comment: 'Латте', oneoff: true }],
    expenses: [],
  };
}

function pick(prompt, index, overrides = {}) {
  const button = prompt.reply_markup.inline_keyboard.flat().at(index);
  eq(Buffer.byteLength(button.callback_data) <= 64, true, 'размер callback');
  return { id:'pick-'+index, from:{id:42}, message:message(prompt.text,{message_id:100}),
    data:button.callback_data, ...overrides };
}

check('свободный текст без шаблонов проходит polling, повтор, stale push и отмену', () => {
  const fixture = {...expenseFixture(), templates:[], categories:['Еда','Транспорт и такси']};
  const updates = [
    message('такси 1', {from:{id:43}, message_id:2}),
    message('такси 2', {chat:{id:-42,type:'group'}, message_id:3}),
    message('такси 450'), message('такси 450'),
  ].map((message,i)=>({update_id:i+1,message}));
  const {context,state,calls} = loadGs({db:fixture,telegramResponses:{getUpdates:updates}});
  context.pollTelegramUpdates();
  eq(state.db.expenses.length,0,'до выбора записей нет');
  eq(calls.urlFetch.length,2,'один запрос выбора');
  const prompt = sentPayload(calls,1);
  eq(prompt.reply_markup.inline_keyboard.flat().map(b=>b.text).join('|'),'Еда|Транспорт и такси|Отменить ввод','актуальные категории');
  updates.splice(0,updates.length,...[
    pick(prompt,0,{from:{id:43}}),pick(prompt,0,{message:message('',{chat:{id:42,type:'group'}})}),
    pick(prompt,1),pick(prompt,1),pick(prompt,0,{id:'again'})
  ].map((callback_query,i)=>({update_id:5+i,callback_query})));
  context.pollTelegramUpdates();
  eq(state.db.expenses.length,1,'одна запись');
  const rec = state.db.expenses[0];
  eq(rec.catId,'c2','стабильный id'); eq(rec.cat,1,'позиция');
  eq(rec.comment,'такси','название'); eq(rec.amount,450,'сумма');
  eq(rec.source,'telegram','источник');
  const reply = sentPayload(calls,4);
  eq(reply.text.includes('Транспорт и такси'),true,'видна категория');
  const data = reply.reply_markup.inline_keyboard[0][0].callback_data;
  eq(data,'undo:'+rec.id,'отмена');
  eq(context._mergeTelegramExpenses(state.db,fixture).expenses[0].id,rec.id,'защита от stale push');
  context._telegramUndo({id:'cb',from:{id:42},message:message(reply.text),data});
  const deleted = context._mergeTelegramExpenses(state.db,{expenses:[rec]}).expenses[0];
  eq(deleted._deleted,true,'удаление побеждает');
  eq(deleted.amount,0,'обнуление'); eq(deleted._trash.amount,450,'корзина');
  eq(deleted._trash.comment,'такси','комментарий в корзине');
});

check('после удаления последней кнопки текстовый расход убирает клавиатуру один раз', () => {
  const fixture = expenseFixture();
  const {context,calls,state} = loadGs({db:{...fixture,templates:[]}});
  context._telegramRememberKeyboard(fixture);
  context._telegramHandleMessage(message('такси 15'));
  context._telegramHandleMessage(message('такси 16',{message_id:2}));
  context._telegramPick(pick(sentPayload(calls,0),0));
  context._telegramPick(pick(sentPayload(calls,1),1));
  eq(sentPayload(calls,3).reply_markup.remove_keyboard,true,'убрана клавиатура');
  eq(calls.urlFetch.length,9,'одно обновление и два подтверждения с обработкой callback');
  eq(state.db.expenses.length,2,'оба расхода сохранены');
});

check('независимые черновики, копейки, выбор после перестановки и смены дня', () => {
  let now = Date.parse('2026-11-12T20:59:00Z');
  const fixture = expenseFixture();
  const {context,state,calls} = loadGs({db:fixture,now:()=>now});
  context._telegramRememberKeyboard(fixture);
  [' КОФЕ 125,05 ₽ ','10.5 обед в кафе','450','450 такси','Такси 120'].forEach((text,i)=>
    context._telegramHandleMessage(message(text,{message_id:i+1})));
  eq(state.db.expenses.length,0,'даже точное совпадение ждёт выбора');
  state.files['file-1'].content=JSON.stringify({...fixture,categories:['Такси','Еда'],catIds:['c2','c1']});
  now += 120000;
  for (const i of [2,0,1,3,4]) context._telegramPick(pick(sentPayload(calls,i),0));
  const [empty,a,b,c,d] = state.db.expenses;
  eq(empty.comment,'','пустой комментарий'); eq(empty.amount,450,'только сумма');
  eq(empty.date,'2026-11-12','дата ввода');
  eq(a.cat,1,'индекс по catId'); eq(a.amount,125.05,'своя сумма');
  eq(a.comment,'КОФЕ','свой текст'); eq(a.oneoff,null,'без флагов шаблона');
  eq(b.comment,'обед в кафе','комментарий'); eq(b.amount,10.5,'точка'); eq(b.catId,'c1','категория');
  eq(c.comment,'такси','сумма в начале'); eq(d.catId,'c1','выбор важнее текста');
});

check('отмена ввода, удаление категории и истечение срока кнопок', () => {
  let now = Date.now();
  const fixture = expenseFixture();
  const {context,state,calls} = loadGs({db:fixture,now:()=>now});
  for (let i=1;i<=3;i++) context._telegramHandleMessage(message('0,01',{message_id:i}));
  const prompts = [0,1,2].map(i=>sentPayload(calls,i));
  context._telegramPick(pick(prompts[0],-1));
  context._telegramPick(pick(prompts[0],0));
  context._telegramHandleMessage(message('0,01'));
  eq(state.properties['operation:message:42:1'],undefined,'отмена окончательна');
  state.files['file-1'].content=JSON.stringify({...fixture,categories:['Новая','Такси'],catIds:['new','c2']});
  context._telegramPick(pick(prompts[1],0));
  eq(state.db.expenses.length,0,'замена по индексу запрещена');
  context._telegramPick(pick(prompts[1],1));
  eq(state.db.expenses[0].amount,0.01,'другая кнопка работает');
  now += 86400000;
  context._telegramPick(pick(prompts[2],1));
  eq(state.db.expenses.length,1,'просроченная кнопка не пишет');
});

check('длинный список категорий листается без записи расходов', () => {
  const categories = Array.from({length:21},(_,i)=>'Категория '+i);
  const {context,state,calls} = loadGs({db:{categories,catIds:categories.map((_,i)=>'id'+i),expenses:[]}});
  context._telegramHandleMessage(message('450'));
  const first = sentPayload(calls);
  context._telegramPick(pick(first,-2));
  const second = JSON.parse(calls.urlFetch.at(-1).options.payload);
  eq(second.reply_markup.inline_keyboard.flat().map(b=>b.text).join('|'),'Категория 20|Назад|Отменить ввод','вторая страница');
  eq(state.db.expenses.length,0,'пока черновик');
  context._telegramPick(pick(second,0));
  eq(state.db.expenses[0].catId,'id20','выбор со второй страницы');
});

check('сбой Drive и просроченный ответ Telegram допускают повтор выбора', () => {
  let fail = true;
  const {context,state,calls} = loadGs({db:expenseFixture(),failWrite:()=>fail,failTelegram:m=>m==='answerCallbackQuery'});
  context._telegramHandleMessage(message('450'));
  const query = pick(sentPayload(calls),1);
  context._telegramPick(query);
  eq(state.db.expenses.length,0,'сбой');
  fail = false;
  context._telegramPick(query);
  context._telegramPick(query);
  eq(state.db.expenses.length,1,'один расход');
});

check('неясная категория, устаревшие кнопки и некорректные суммы не создают расходов', () => {
  const fixture = {...expenseFixture(), categories:['Еда и такси','Транспорт и такси']};
  const {context,state,calls} = loadGs({db:fixture});
  ['такси 450','неизвестно 20','Кофе — 99 ₽','Удалён — 999 ₽','кофе 0','кофе -1','кофе 1.234',
    'кофе 1 200','кофе 99999999999999999','/start 10','кофе 12abc','кофе 10\nтакси 20']
    .forEach((text,i)=>context._telegramHandleMessage(message(text,{message_id:i+1})));
  eq(state.db.expenses.length,0,'нет записей');
  eq(calls.urlFetch.filter(c=>JSON.parse(c.options.payload).reply_markup?.inline_keyboard).length,2,'только корректные суммы получают кнопки');
});

check('расход из шаблона сохраняет копейки, категорию и московскую дату', () => {
  const expenseDb = expenseFixture();
  const now = new Date('2026-11-12T21:30:00Z');
  const { context } = loadGs({ db: expenseDb, now });
  const rec = context._telegramExpenseFromTemplate(expenseDb.templates[0], expenseDb, now);
  eq(rec.cat, 0, 'позиция категории');
  eq(rec.catId, 'c1', 'постоянный id категории');
  eq(rec.amount, 12.5, 'сумма без округления');
  eq(rec.date, '2026-11-13', 'дата Europe/Moscow');
  eq(rec.comment, 'Кофе: Латте', 'комментарий');
  eq(rec.oneoff, true, 'разовый расход');
  eq(rec.source, 'telegram', 'источник записи');
  eq(typeof rec.id, 'string', 'строковый id');
  eq(rec.id, 'uuid-1', 'id из Utilities.getUuid');
  eq(rec.updatedAt > 0, true, 'время изменения');
});

check('legacy special и пустой комментарий соответствуют addFromTemplate', () => {
  const expenseDb = expenseFixture();
  const template = { ...expenseDb.templates[0], catId: undefined, comment: '', oneoff: null, special: true };
  const { context } = loadGs({ db: expenseDb, now: '2026-11-12T21:30:00Z' });
  const legacy = context._telegramExpenseFromTemplate(template, expenseDb, new Date('2026-11-12T21:30:00Z'));
  eq(legacy.catId, 'c1', 'catId из текущего справочника');
  eq(legacy.comment, 'Кофе', 'название без двоеточия');
  eq(legacy.oneoff, true, 'legacy special');
  const regular = context._telegramExpenseFromTemplate({ ...template, special: false }, expenseDb, new Date('2026-11-12T21:30:00Z'));
  eq(regular.oneoff, null, 'обычный расход');
  const obligatoryDb = { ...expenseDb, catOblig: { c1: true } };
  const obligatory = context._telegramExpenseFromTemplate(template, obligatoryDb, new Date('2026-11-12T21:30:00Z'));
  eq(obligatory.oneoff, null, 'legacy special игнорируется в обязательной категории');
});

check('кнопка шаблона пишет расход и шлёт только подтверждение при неизменной клавиатуре', () => {
  const fixture = expenseFixture();
  const { context, state, calls } = loadGs({ db: fixture, now: '2026-11-12T21:30:00Z' });
  context._telegramRememberKeyboard(fixture);
  calls.urlFetch.length = 0;
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(state.db.expenses.length, 1, 'расход сохранён на Drive');
  eq(state.db.expenses[0].source, 'telegram', 'источник сохранённой записи');
  eq(state.db.expenses[0].date, '2026-11-13', 'дата сохранённой записи');
  eq(calls.urlFetch.length, 1, 'одно подтверждение без обновления клавиатуры');
  const confirmation = sentPayload(calls, 0);
  eq(confirmation.text.includes('Кофе'), true, 'название в подтверждении');
  eq(confirmation.text.includes('12,50'), true, 'сумма в подтверждении');
  eq(confirmation.reply_markup.inline_keyboard[0][0].callback_data, 'undo:' + state.db.expenses[0].id, 'callback отмены');
  eq(confirmation.reply_markup.keyboard, undefined, 'без смешения типов markup');
});

check('повтор message_id не дублирует расход, новый message_id создаёт второй', () => {
  const { context, state, calls } = loadGs({ db: expenseFixture(), now: '2026-11-12T21:30:00Z' });
  const key = 'message:42:1';
  state.properties['message:42:old'] = '0';
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(state.db.expenses.length, 1, 'первая запись');
  eq(state.cache[key], '1', 'done-маркер Cache');
  eq(calls.cache.find(call => call.key === key).expirationInSeconds, 600, 'TTL Cache');
  eq(Number(state.properties[key]), Date.parse('2026-11-12T21:30:00Z'), 'done-маркер Properties');
  eq(state.properties['message:42:old'], undefined, 'устаревшие ключи очищены');
  delete state.cache[key];
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(state.db.expenses.length, 1, 'Properties тоже блокирует повтор');
  eq(calls.urlFetch.length, 2, 'повтор не шлёт второе подтверждение');
  context._telegramHandleMessage(message('Кофе — 12,50 ₽', { message_id: 2 }));
  eq(state.db.expenses.length, 2, 'новое нажатие создаёт второй расход');
  eq(calls.urlFetch.length, 3, 'одна клавиатура и два подтверждения для двух нажатий');
  eq(state.db.expenses[0].id === state.db.expenses[1].id, false, 'разные id расходов');
});

check('ошибка Drive не оставляет done-маркер и допускает повтор', () => {
  let failWrite = true;
  const { context, state, calls } = loadGs({
    db: expenseFixture(),
    now: '2026-11-12T21:30:00Z',
    failWrite: () => failWrite,
  });
  const key = 'message:42:1';
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(state.db.expenses.length, 0, 'запись не сохранена');
  eq(calls.urlFetch.length, 1, 'только сообщение об ошибке');
  const failure = sentPayload(calls);
  eq(failure.text.includes('повтор'), true, 'просьба повторить позже');
  eq(failure.reply_markup && failure.reply_markup.inline_keyboard, undefined, 'нет кнопки отмены');
  eq(state.cache[key], undefined, 'нет done-маркера Cache');
  eq(state.properties[key], undefined, 'нет done-маркера Properties');
  failWrite = false;
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(state.db.expenses.length, 1, 'повторная доставка записана');
  eq(calls.urlFetch.length, 3, 'после повтора клавиатура и подтверждение');
});

const messageMarkerFailures = [
  { name: 'Cache', option: 'failCachePut' },
  { name: 'Properties', option: 'failPropertySet' },
];
for (const failure of messageMarkerFailures) {
  check('сбой done-маркера ' + failure.name + ' не дублирует расход при повторе', () => {
    let fail = true;
    const { context, state, calls } = loadGs({
      db: expenseFixture(),
      now: '2026-11-12T21:30:00Z',
      [failure.option]: key => fail && key === 'message:42:1',
    });
    const key = 'message:42:1';
    context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
    eq(state.db.expenses.length, 1, 'Drive-запись уже выполнена');
    const committedId = state.db.expenses[0].id;
    eq(calls.urlFetch.length, 1, 'только сообщение об ошибке маркера');
    eq(sentPayload(calls).text.includes('повтор'), true, 'просьба повторить позже');
    eq(state.cache[key], undefined, 'частичный Cache-маркер удалён');
    eq(state.properties[key], undefined, 'частичный Properties-маркер удалён');

    fail = false;
    context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
    eq(state.db.expenses.length, 1, 'повтор не создаёт второй расход');
    eq(state.db.expenses[0].id, committedId, 'повтор использует committed id');
    eq(calls.drive.filter(call => call.method === 'setContent').length, 1, 'Drive перезаписан только один раз');
    eq(calls.urlFetch.length, 3, 'повтор восстанавливает клавиатуру и подтверждение');
  });
}

for (const notification of ['keyboard', 'confirmation']) {
  check('сбой sendMessage (' + notification + ') восстанавливается повтором без записи Drive', () => {
    let fail = true;
    const { context, state, calls } = loadGs({
      db: expenseFixture(),
      now: '2026-11-12T21:30:00Z',
      failTelegram: (method, payload) => fail && method === 'sendMessage' &&
        (notification === 'keyboard'
          ? payload.text === 'Шаблоны обновлены:'
          : payload.text.indexOf('Добавлен расход:') === 0),
    });
    let firstError = '';
    try { context._telegramHandleMessage(message('Кофе — 12,50 ₽')); } catch (err) { firstError = err.message; }
    eq(firstError.includes('sendMessage'), true, 'первая обработка сообщает об ошибке sendMessage');
    eq(state.db.expenses.length, 1, 'расход уже сохранён');
    const committed = JSON.stringify(state.db);
    const committedId = state.db.expenses[0].id;

    fail = false;
    context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
    eq(JSON.stringify(state.db), committed, 'повтор не перезаписывает расход');
    eq(calls.drive.filter(call => call.method === 'setContent').length, 1, 'Drive не перезаписан повтором');
    eq(calls.urlFetch.length, 3, 'повтор отправляет только недоставленные уведомления');
    const confirmation = sentPayload(calls, calls.urlFetch.length - 1);
    eq(confirmation.text.indexOf('Добавлен расход:'), 0, 'подтверждение восстановлено');
    eq(confirmation.reply_markup.inline_keyboard[0][0].callback_data, 'undo:' + committedId, 'восстановлена отмена committed id');
  });
}

check('одинаковые подписи активных шаблонов не создают неоднозначный расход', () => {
  const fixture = expenseFixture();
  fixture.templates.push({
    ...fixture.templates[0], id: 't2', cat: 1, catId: 'c2', comment: 'Другой комментарий', oneoff: false,
  });
  const { context, state, calls } = loadGs({ db: fixture });
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(state.db.expenses.length, 0, 'неоднозначная кнопка ничего не записывает');
  eq(calls.urlFetch.length, 1, 'только просьба устранить неоднозначность');
  const payload = sentPayload(calls);
  eq(payload.text.includes('одинаков'), true, 'объяснение неоднозначности');
  eq(payload.reply_markup.keyboard.length > 0, true, 'свежая клавиатура возвращена');
});

check('изменение шаблона между выбором и блокировкой отменяет запись', () => {
  let harness;
  let mutate = true;
  harness = loadGs({
    db: expenseFixture(),
    onLockWait() {
      if (!mutate) return;
      mutate = false;
      const changed = harness.state.db;
      changed.templates[0].amount = 99;
      harness.state.files['file-1'].content = JSON.stringify(changed);
    },
  });
  harness.context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  eq(harness.state.db.expenses.length, 0, 'устаревший выбор не создаёт расход');
  eq(harness.calls.urlFetch.length, 1, 'только свежая клавиатура');
  const payload = sentPayload(harness.calls);
  eq(payload.reply_markup.keyboard[0][0].text, 'Кофе — 99 ₽', 'клавиатура отражает изменённый шаблон');
});

check('пустая клавиатура предлагает создать шаблоны в приложении', () => {
  const { context, calls } = loadGs({ db: { templates: [], expenses: [] } });
  context._telegramHandleMessage(message('/start'));
  const payload = sentPayload(calls);
  eq(payload.text.includes('создайте шаблоны в приложении'), true, 'инструкция для пустого списка');
  eq(payload.reply_markup.remove_keyboard, true, 'убираем старую клавиатуру');
});

check('неизвестный текст возвращает подсказку и клавиатуру', () => {
  const { context, state, calls } = loadGs({ db });
  context._telegramHandleMessage(message('что-то другое'));
  const payload = sentPayload(calls);
  eq(payload.text.includes('такси 450'), true, 'подсказка');
  eq(payload.reply_markup.keyboard.flat().map(b => b.text).join('|'), 'Кофе — 350 ₽|Такси — 12,50 ₽', 'шаблоны');
  eq(state.db.expenses.length, 0, 'расходы не созданы');
});

check('доступ разрешён только пользователю 42 в личном чате', () => {
  const { context } = loadGs({ db });
  eq(context._telegramAllowed({ id: 42 }, { id: 42, type: 'private' }), true, 'разрешённый пользователь');
  eq(context._telegramAllowed({ id: 43 }, { id: 43, type: 'private' }), false, 'чужой пользователь');
  eq(context._telegramAllowed({ id: 42 }, { id: -100, type: 'group' }), false, 'группа');
});

check('polling игнорирует чужого пользователя без Drive и ответа', () => {
  const update = { update_id: 100, message: message('/start', { from: { id: 43 }, chat: { id: 43, type: 'private' } }) };
  const { context, state, calls } = loadGs({ db, telegramResponses: { getUpdates: [update] } });
  context.pollTelegramUpdates();
  eq(calls.drive.length, 0, 'Drive не вызывался');
  eq(calls.urlFetch.length, 1, 'только getUpdates');
  eq(state.properties.TELEGRAM_UPDATE_OFFSET, '101', 'чужой update подтверждён');
});

check('polling игнорирует групповой чат без Drive и ответа', () => {
  const update = { update_id: 100, message: message('/start', { chat: { id: -100, type: 'group' } }) };
  const { context, state, calls } = loadGs({ db, telegramResponses: { getUpdates: [update] } });
  context.pollTelegramUpdates();
  eq(calls.drive.length, 0, 'Drive не вызывался');
  eq(calls.urlFetch.length, 1, 'только getUpdates');
  eq(state.properties.TELEGRAM_UPDATE_OFFSET, '101', 'групповой update подтверждён');
});

check('callback отменяет только bot-расход и идемпотентен', () => {
  let now = Date.parse('2026-11-12T21:30:00Z');
  const fixture = expenseFixture();
  fixture.expenses.push({ id: 'client300', amount: 300, updatedAt: 300 });
  const { context, state, calls } = loadGs({ db: fixture, now: () => now });
  context._telegramHandleMessage(message('Кофе — 12,50 ₽'));
  const rec = state.db.expenses.find(e => e.source === 'telegram');
  const callback = {
    id: 'cb-undo',
    from: { id: 42 },
    message: { message_id: 77, chat: { id: 42, type: 'private' } },
    data: 'undo:' + rec.id,
  };

  const beforeForeign = JSON.stringify(state.db);
  context._telegramUndo({
    ...callback,
    id: 'cb-foreign',
    from: { id: 43 },
    message: { message_id: 77, chat: { id: 43, type: 'private' } },
  });
  eq(JSON.stringify(state.db), beforeForeign, 'чужой callback не меняет DB');
  eq(calls.urlFetch.length, 2, 'чужой callback не имеет побочных эффектов');

  now += 1000;
  context._telegramUndo(callback);
  const undone = state.db.expenses.find(e => e.id === rec.id);
  eq(undone._deleted, true, 'мягкое удаление');
  eq(undone._trash.amount, 12.5, 'сумма в корзине');
  eq(undone._trash.deletedAt, now, 'дата удаления');
  eq(undone.amount, 0, 'сумма обнулена');
  eq(undone.updatedAt, now, 'новый updatedAt');
  eq(state.cache['callback:cb-undo'], '1', 'done-маркер callback в Cache');
  eq(Number(state.properties['callback:cb-undo']), now, 'done-маркер callback в Properties');
  eq(calls.cache.find(call => call.key === 'callback:cb-undo').expirationInSeconds, 600, 'TTL callback');
  eq(calls.urlFetch.length, 4, 'ответ на callback и редактирование сообщения');
  eq(calls.urlFetch[2].url, 'https://api.telegram.org/bottest-token/answerCallbackQuery', 'answerCallbackQuery');
  const answer = JSON.parse(calls.urlFetch[2].options.payload);
  eq(answer.callback_query_id, 'cb-undo', 'id отвеченного callback');
  eq(calls.urlFetch[3].url, 'https://api.telegram.org/bottest-token/editMessageText', 'editMessageText');
  const edit = JSON.parse(calls.urlFetch[3].options.payload);
  eq(edit.chat_id, 42, 'чат редактируемого подтверждения');
  eq(edit.message_id, 77, 'сообщение редактируемого подтверждения');
  eq(edit.text.includes('Отмен'), true, 'подтверждение отмены');
  eq(!edit.reply_markup || !edit.reply_markup.inline_keyboard || edit.reply_markup.inline_keyboard.length === 0,
    true, 'inline-кнопка удалена');

  const afterUndo = JSON.stringify(state.db);
  now += 1000;
  context._telegramUndo(callback);
  eq(JSON.stringify(state.db), afterUndo, 'повтор callback не меняет updatedAt и DB');
  eq(calls.urlFetch.length, 4, 'повтор callback не имеет побочных эффектов');

  const beforeClient = JSON.stringify(state.db);
  context._telegramUndo({ ...callback, id: 'cb-client', data: 'undo:client300' });
  eq(JSON.stringify(state.db), beforeClient, 'обычная клиентская запись не изменена');
  eq(calls.urlFetch.length, 5, 'ошибка отмены отвечает на callback');
  eq(calls.urlFetch[4].url, 'https://api.telegram.org/bottest-token/answerCallbackQuery', 'ответ на отказ отмены');
  const rejected = JSON.parse(calls.urlFetch[4].options.payload);
  eq(rejected.callback_query_id, 'cb-client', 'id отклонённого callback');
  eq(typeof rejected.text, 'string', 'текст ошибки отмены');
});

check('сценарии переживают старый клиент и параллельный push, force заменяет их', () => {
  for(const telegram of [true,false]){
    const now=Date.now(), db={expenses:[],scenarios:[{id:'a',updatedAt:now,_deleted:true},{id:'b',updatedAt:1}]};
    const {context,state}=loadGs({db,telegram});
    context.saveData(JSON.stringify({expenses:[]}),false);
    eq(state.db.scenarios.length,2,'старый клиент');
    context.saveData(JSON.stringify({expenses:[],scenarios:[{id:'a',updatedAt:now-1},{id:'b',updatedAt:2}]}),false);
    eq(state.db.scenarios[0]._deleted,true,'удаление побеждает');
    eq(state.db.scenarios[1].updatedAt,2,'новое изменение');
    context.saveData(JSON.stringify({expenses:[],scenarios:[]}),true);
    eq(state.db.scenarios.length,0,'force');
  }
});

check('не-force push старого клиента сохраняет plannedEvents независимо от Telegram.gs', () => {
  for (const telegram of [true, false]) {
    const current = { plannedEvents: [{ id: 'plan1', updatedAt: 100 }], expenses: [] };
    const { context, state } = loadGs({ db: current, telegram });
    const result = context.saveData(JSON.stringify({ expenses: [] }), false);
    eq(result.ok, true, 'не-force push старого клиента принят');
    eq(state.db.plannedEvents?.[0]?.id, 'plan1', 'plannedEvents сохранены без Telegram.gs: ' + !telegram);
  }
});

check('не-force push нового клиента сохраняет явный пустой plannedEvents', () => {
  const current = { plannedEvents: [{ id: 'plan1', updatedAt: 100 }], expenses: [] };
  const { context, state } = loadGs({ db: current });
  const result = context.saveData(JSON.stringify({ expenses: [], plannedEvents: [] }), false);
  eq(result.ok, true, 'не-force push нового клиента принят');
  eq(state.db.plannedEvents.length, 0, 'явный пустой plannedEvents не восстановлен с Drive');
});

check('force-restore без plannedEvents полностью заменяет файл', () => {
  const current = { plannedEvents: [{ id: 'plan1', updatedAt: 100 }], expenses: [] };
  const { context, state } = loadGs({ db: current });
  const result = context.saveData(JSON.stringify({ expenses: [] }), true);
  eq(result.ok, true, 'force-restore принят');
  eq(Object.prototype.hasOwnProperty.call(state.db, 'plannedEvents'), false, 'старая коллекция plannedEvents не сохранена');
});

check('не-force push сохраняет bot-записи по id и updatedAt', () => {
  const current = { expenses: [
    { id: 'add100', amount: 100, updatedAt: 100, source: 'telegram' },
    { id: 'del200', amount: 0, _deleted: true, updatedAt: 200, source: 'telegram' },
    { id: 'client300', amount: 300, updatedAt: 300 },
  ] };
  const incoming = { expenses: [
    { id: 'del200', amount: 0, _deleted: true, updatedAt: 150, source: 'telegram' },
    { id: 'client300', amount: 300, updatedAt: 300 },
  ] };
  const { context, state } = loadGs({ db: current });
  const result = context.saveData(JSON.stringify(incoming), false);
  eq(result.ok, true, 'не-force push принят');
  const merged = state.db;
  eq(merged.expenses.filter(e => e.id === 'add100').length, 1, 'старый push не теряет bot add');
  eq(merged.expenses.find(e => e.id === 'del200').updatedAt, 200, 'новая отмена бота побеждает');
  eq(merged.expenses.find(e => e.id === 'client300').source, undefined, 'обычные записи не смешиваем');

  const newer = loadGs({ db: { expenses: [
    { id: 'add200', amount: 200, updatedAt: 200, source: 'telegram' },
  ] } });
  newer.context.saveData(JSON.stringify({ expenses: [
    { id: 'add200', amount: 0, _deleted: true, updatedAt: 250, source: 'telegram' },
  ] }), false);
  const winner = newer.state.db.expenses.find(e => e.id === 'add200');
  eq(winner._deleted, true, 'входящий tombstone с updatedAt 250 побеждает bot add 200');
  eq(winner.updatedAt, 250, 'updatedAt входящего tombstone');
});

check('force-restore не подмешивает текущие bot-записи', () => {
  const { context, state } = loadGs({ db: { expenses: [
    { id: 'add100', amount: 100, updatedAt: 100, source: 'telegram' },
  ] } });
  const incoming = { expenses: [{ id: 'client300', amount: 300, updatedAt: 300 }] };
  const result = context.saveData(JSON.stringify(incoming), true);
  eq(result.ok, true, 'force-restore принят');
  eq(state.db.expenses.length, 1, 'force оставляет только входящий payload');
  eq(state.db.expenses[0].id, 'client300', 'текущий bot-расход не восстановлен');
});

function undoCallback(id, data) {
  return {
    id,
    from: { id: 42 },
    message: { message_id: 77, chat: { id: 42, type: 'private' }, text: 'Добавлен расход: Кофе — 100 ₽' },
    data,
  };
}

function undoDb() {
  return { expenses: [
    { id: 'bot100', amount: 100, updatedAt: 100, source: 'telegram' },
    { id: 'deleted200', amount: 0, _deleted: true, updatedAt: 200, source: 'telegram' },
    { id: 'client300', amount: 300, updatedAt: 300 },
  ] };
}

const terminalCallbacks = [
  { name: 'malformed', data: 'not-undo' },
  { name: 'nonexistent', data: 'undo:missing' },
  { name: 'client', data: 'undo:client300' },
  { name: 'deleted', data: 'undo:deleted200' },
];
for (const scenario of terminalCallbacks) {
  check('terminal callback дедуплицируется: ' + scenario.name, () => {
    const { context, state, calls } = loadGs({ db: undoDb(), now: 1000 });
    const callback = undoCallback('cb-' + scenario.name, scenario.data);
    const before = JSON.stringify(state.db);
    context._telegramUndo(callback);
    eq(calls.urlFetch.length, 1, 'первый terminal callback получил ответ');
    eq(state.cache['callback:cb-' + scenario.name], '1', 'terminal marker Cache');
    eq(Number(state.properties['callback:cb-' + scenario.name]), 1000, 'terminal marker Properties');
    context._telegramUndo(callback);
    eq(calls.urlFetch.length, 1, 'повтор terminal callback не имеет побочных эффектов');
    eq(JSON.stringify(state.db), before, 'terminal callback не меняет DB');
  });
}

const undoWriteFailures = [
  { name: 'Cache', option: 'failCachePut' },
  { name: 'Properties', option: 'failPropertySet' },
  { name: 'Drive', option: 'failWrite' },
];
for (const failure of undoWriteFailures) {
  check('сбой ' + failure.name + ' не оставляет частичную отмену и допускает retry', () => {
    let fail = true;
    const { context, state, calls } = loadGs({
      db: undoDb(),
      now: 1000,
      [failure.option]: failure.option === 'failPropertySet'
        ? key => fail && key === 'callback:cb-retry'
        : () => fail,
    });
    const callback = undoCallback('cb-retry', 'undo:bot100');
    const before = JSON.stringify(state.db);
    context._telegramUndo(callback);
    eq(JSON.stringify(state.db), before, 'DB не изменена после сбоя ' + failure.name);
    eq(state.cache['callback:cb-retry'], undefined, 'частичный Cache-маркер удалён');
    eq(state.properties['callback:cb-retry'], undefined, 'частичный Properties-маркер удалён');
    eq(calls.urlFetch.length, 1, 'только честный ответ об ошибке');
    eq(JSON.parse(calls.urlFetch[0].options.payload).text.includes('повтор'), true, 'ответ предлагает retry');

    fail = false;
    context._telegramUndo(callback);
    const rec = state.db.expenses.find(e => e.id === 'bot100');
    eq(rec._deleted, true, 'retry сохраняет tombstone');
    eq(rec.amount, 0, 'retry обнуляет сумму');
    eq(state.cache['callback:cb-retry'], '1', 'retry сохраняет marker');
    eq(calls.urlFetch.length, 3, 'retry отвечает и обновляет подтверждение');
    eq(calls.urlFetch[2].url.endsWith('/editMessageText'), true, 'retry убирает кнопку через editMessageText');
  });
}

check('равный updatedAt не воскрешает текущий bot tombstone', () => {
  const { context, state } = loadGs({ db: { expenses: [
    { id: 'del200', amount: 0, _deleted: true, updatedAt: 200, source: 'telegram' },
  ] } });
  context.saveData(JSON.stringify({ expenses: [
    { id: 'del200', amount: 200, updatedAt: 200, source: 'telegram' },
  ] }), false);
  eq(state.db.expenses[0]._deleted, true, 'при tie остаётся текущий tombstone');
  eq(state.db.expenses[0].amount, 0, 'сумма tombstone не восстановлена');
});

check('undo в ту же миллисекунду увеличивает updatedAt', () => {
  const fixture = undoDb();
  fixture.expenses[0].updatedAt = 1000;
  const { context, state } = loadGs({ db: fixture, now: 1000 });
  context._telegramUndo(undoCallback('cb-same-ms', 'undo:bot100'));
  eq(state.db.expenses[0].updatedAt, 1001, 'updatedAt строго больше прежнего значения');
  eq(state.db.expenses[0]._deleted, true, 'tombstone сохранён');
});

for (const method of ['answerCallbackQuery', 'editMessageText']) {
  check('сбой Telegram ' + method + ' сохраняет tombstone и idempotency, но возвращает ошибку', () => {
    const { context, state, calls } = loadGs({
      db: undoDb(),
      now: 1000,
      failTelegram: called => called === method,
    });
    const callback = undoCallback('cb-api-' + method, 'undo:bot100');
    let response = '';
    try { context._telegramUndo(callback); } catch (err) { response = err.message; }
    eq(response.includes(method), true, 'ошибка называет failed Bot API method');
    const rec = state.db.expenses.find(e => e.id === 'bot100');
    eq(rec._deleted, true, 'durable tombstone сохранён');
    eq(rec.amount, 0, 'durable сумма сохранена');
    eq(state.cache['callback:cb-api-' + method], '1', 'idempotency marker сохранён');
    eq(Number(state.properties['callback:cb-api-' + method]), 1000, 'Properties marker сохранён');
    const after = JSON.stringify(state.db);
    const callCount = calls.urlFetch.length;
    context._telegramUndo(callback);
    eq(calls.urlFetch.length, callCount, 'повтор не вызывает Telegram после post-commit сбоя');
    eq(JSON.stringify(state.db), after, 'повтор не меняет durable tombstone');
  });
}

function notificationDb(enabled = true) {
  return { expenses:[], telegramNotifs:{ enabled, updatedAt:1, types:{ assets:true, investments:true } } };
}

function notificationCandidate(overrides = {}) {
  return { key:'asset:one', type:'assets', text:'Проверка', cooldownDays:0, ...overrides };
}

check('notification slots и setup часового триггера', () => {
  const { context } = loadGs({ db:notificationDb() });
  eq(context._telegramNotificationSlot('2026-12-15', 9), 'morning', 'утренний слот');
  eq(context._telegramNotificationSlot('2026-12-15', 21), 'evening', 'вечерний слот');
  [10,11].forEach(hour => eq(context._telegramNotificationSlot('2026-12-15', hour), 'morning', 'утренний повтор'));
  eq(context._telegramNotificationSlot('2026-12-15', 22), 'evening', 'вечерний повтор');
  [0,8,12,20,23].forEach(hour => eq(context._telegramNotificationSlot('2026-12-15', hour), null, 'нет слота для ' + hour));
});

check('dispatcher фильтрует config и передаёт dayKey и slot', () => {
  const { context, calls } = loadGs({ db:notificationDb(), now:'2026-12-15T09:30:00+03:00' });
  let received;
  context._telegramNotificationCandidates = (db, dayKey, slot) => {
    received = dayKey + '|' + slot;
    return [notificationCandidate()];
  };
  context.sendTelegramNotifications();
  eq(received, '2026-12-15|morning', 'аргументы candidates');
  eq(sentPayload(calls).text, 'Проверка', 'сообщение отправлено');
  context.sendTelegramNotifications();
  eq(calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage')).length, 1, 'повтор часа не дублирует');

  const disabled = loadGs({ db:notificationDb(false), now:'2026-12-15T09:30:00+03:00' });
  disabled.context._telegramNotificationCandidates = () => [notificationCandidate()];
  disabled.context.sendTelegramNotifications();
  eq(disabled.calls.urlFetch.length, 0, 'общий выключатель');

  const offDb = notificationDb();
  offDb.telegramNotifs.types.assets = false;
  const typeOff = loadGs({ db:offDb, now:'2026-12-15T09:30:00+03:00' });
  typeOff.context._telegramNotificationCandidates = () => [notificationCandidate()];
  typeOff.context.sendTelegramNotifications();
  eq(typeOff.calls.urlFetch.length, 0, 'выключенный тип');

  const noToken = loadGs({ db:notificationDb(), properties:{ TELEGRAM_BOT_TOKEN:null }, now:'2026-12-15T09:30:00+03:00' });
  noToken.context._telegramNotificationCandidates = () => [notificationCandidate()];
  noToken.context.sendTelegramNotifications();
  eq(noToken.calls.urlFetch.length, 0, 'нет token — нет Bot API');

  const noUser = loadGs({ db:notificationDb(), properties:{ TELEGRAM_ALLOWED_USER_ID:null }, now:'2026-12-15T09:30:00+03:00' });
  noUser.context._telegramNotificationCandidates = () => [notificationCandidate()];
  noUser.context.sendTelegramNotifications();
  eq(noUser.calls.urlFetch.length, 0, 'нет user ID — нет Bot API');

  const noFile = loadGs({ db:null, now:'2026-12-15T09:30:00+03:00' });
  noFile.context._telegramNotificationCandidates = () => [notificationCandidate()];
  noFile.context.sendTelegramNotifications();
  eq(noFile.calls.urlFetch.length, 0, 'нет Drive file — нет Bot API');
});

check('notification cooldown и 120-дневная очистка markers', () => {
  let now = new Date('2026-12-15T09:00:00+03:00').getTime();
  const { context, state, calls } = loadGs({ db:notificationDb(), now:() => now });
  context._telegramNotificationCandidates = () => [notificationCandidate({ key:'repeat', cooldownDays:3 })];
  context.sendTelegramNotifications();
  now = new Date('2026-12-17T09:00:00+03:00').getTime();
  context.sendTelegramNotifications();
  eq(calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage')).length, 1, '48 часов — cooldown активен');
  now = new Date('2026-12-18T09:00:00+03:00').getTime();
  context.sendTelegramNotifications();
  eq(calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage')).length, 2, '72 часа — повтор разрешён');

  state.properties['telegram-notif:old'] = String(now - 121 * 86400000);
  state.properties['telegram-notif:new'] = String(now - 86400000);
  state.properties.unrelated = 'keep';
  context._telegramNotificationCandidates = () => [];
  context.sendTelegramNotifications();
  eq(state.properties['telegram-notif:old'], undefined, 'старый marker удалён');
  eq(typeof state.properties['telegram-notif:new'], 'string', 'свежий marker сохранён');
  eq(state.properties.unrelated, 'keep', 'постороннее свойство сохранено');
});

check('ошибка одной отправки оставляет retry и не блокирует остальные', () => {
  let hour = 9;
  const { context, state, calls } = loadGs({
    db:notificationDb(), now:() => new Date('2026-12-15T00:00:00+03:00').getTime() + hour * 3600000,
    failTelegram:(method, payload) => method === 'sendMessage' && payload.text === 'fail' && hour === 9,
  });
  context._telegramNotificationCandidates = () => [
    notificationCandidate({ key:'failed', text:'fail' }),
    notificationCandidate({ key:'sent', type:'investments', text:'ok' }),
  ];
  context.sendTelegramNotifications();
  eq(state.properties['telegram-notif:failed'], undefined, 'failed key без marker');
  eq(typeof state.properties['telegram-notif:sent'], 'string', 'successful key получил marker');
  hour = 10;
  context.sendTelegramNotifications();
  hour = 11;
  context.sendTelegramNotifications();
  const texts = calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage')).map(call => JSON.parse(call.options.payload).text);
  eq(texts.join(','), 'fail,ok,fail', 'повторяется только failed');
});

check('notification text ограничен 4000 символами', () => {
  const { context, calls } = loadGs({ db:notificationDb(), now:'2026-12-15T09:00:00+03:00' });
  context._telegramNotificationCandidates = () => [notificationCandidate({ text:'x'.repeat(5000) })];
  context.sendTelegramNotifications();
  eq(sentPayload(calls).text.length, 4000, 'длина до Bot API');
});

function plannedDb(plans, extra = {}) {
  return { plannedEvents:plans, expenses:[], incomes:[], ...extra };
}

check('calendar occurrences: повторения, короткие месяцы и until', () => {
  const { context } = loadGs({ db:plannedDb([]) });
  const monthly = { id:'m', type:'expense', title:'Месяц', amount:1, startDate:'2026-01-31', repeat:'monthly', until:'2026-05-31' };
  eq(context._telegramCalendarOccurrences(plannedDb([monthly]), 2026, 1).map(o => o.date).join(','), '2026-02-28', '31-е в феврале');
  eq(context._telegramCalendarOccurrences(plannedDb([monthly]), 2026, 2).map(o => o.date).join(','), '2026-03-31', 'возврат к 31-му');
  eq(context._telegramCalendarOccurrences(plannedDb([monthly]), 2026, 4).map(o => o.date).join(','), '2026-05-31', 'until включительно');
  eq(context._telegramCalendarOccurrences(plannedDb([monthly]), 2026, 5).length, 0, 'после until пусто');

  const yearly = { id:'y', type:'income', title:'Год', amount:1, startDate:'2024-02-29', repeat:'yearly', until:null };
  eq(context._telegramCalendarOccurrences(plannedDb([yearly]), 2026, 1)[0].date, '2026-02-28', '29 февраля в невисокосном году');
  const weekly = { id:'w', type:'expense', title:'Неделя', amount:1, startDate:'2026-12-01', repeat:'weekly', until:'2026-12-15' };
  eq(context._telegramCalendarOccurrences(plannedDb([weekly]), 2026, 11).map(o => o.date).join(','), '2026-12-01,2026-12-08,2026-12-15', 'weekly и until');
  const once = { id:'o', type:'expense', title:'Раз', amount:1, startDate:'2026-12-09', repeat:'none', until:null };
  eq(context._telegramCalendarOccurrences(plannedDb([once]), 2026, 11).map(o => o.date).join(','), '2026-12-09', 'одноразовый план');
});

check('calendar occurrences: переносы, skip, overrides и подтверждение', () => {
  const plan = { id:'p', type:'income', title:'База', amount:100, startDate:'2026-01-10', repeat:'monthly', until:null, exceptions:{
    '2026-01-10':{ date:'2026-02-11', amount:123, title:'Перенос' },
    '2026-03-10':{ skip:true },
  } };
  const { context } = loadGs({ db:plannedDb([plan]) });
  eq(context._telegramCalendarOccurrences(plannedDb([plan]), 2026, 0).length, 0, 'исходная дата перенесена');
  const feb = context._telegramCalendarOccurrences(plannedDb([plan]), 2026, 1);
  eq(feb.length, 2, 'перенесённый январь и обычный февральский occurrence');
  const moved = feb.find(o => o.originDate === '2026-01-10');
  eq(moved.originDate + '|' + moved.date + '|' + moved.title + '|' + moved.amount, '2026-01-10|2026-02-11|Перенос|123', 'override переноса');
  eq(context._telegramCalendarOccurrences(plannedDb([plan]), 2026, 2).length, 0, 'skip исключает occurrence');

  const confirmedPlan = { id:'c', type:'income', title:'База', amount:100, startDate:'2026-01-10', repeat:'monthly', until:null, exceptions:{
    '2026-01-10':{ date:'2026-02-11', factId:'fact', snapshot:{ date:'2026-02-11', amount:555, title:'Snapshot' } },
  } };
  const active = plannedDb([confirmedPlan], { incomes:[{ id:'fact', amount:555, _deleted:false }] });
  const confirmed = context._telegramCalendarOccurrences(active, 2026, 1).find(o => o.originDate === '2026-01-10');
  eq(confirmed.confirmed, true, 'активный факт подтверждает');
  eq(confirmed.title + '|' + confirmed.amount, 'Snapshot|555', 'snapshot после подтверждения');
  const deleted = plannedDb([confirmedPlan], { incomes:[{ id:'fact', amount:0, _deleted:true }] });
  const reopened = context._telegramCalendarOccurrences(deleted, 2026, 1).find(o => o.originDate === '2026-01-10');
  eq(reopened.confirmed, false, 'tombstone открывает план');
  eq(reopened.amount, 100, 'snapshot не применяется без факта');
});

check('calendar occurrences игнорируют повреждённые записи', () => {
  const { context } = loadGs({ db:plannedDb([]) });
  const db = plannedDb([null, { id:'bad', startDate:'не-дата', repeat:'monthly' }, { id:'ok', type:'expense', title:'Ок', amount:1, startDate:'2026-12-01', repeat:'none', exceptions:{ '2026-12-01':{ date:'bad' } } }]);
  eq(context._telegramCalendarOccurrences(db, 2026, 11).length, 0, 'невалидные даты пропущены без исключения');
});

check('dated candidates: расходы и доходы только в день плана', () => {
  const { context } = loadGs({ db:plannedDb([]) });
  const expense = { id:'p1', type:'expense', title:'Аренда', amount:42000.50, startDate:'2026-12-18', repeat:'none', until:null };
  const db = plannedDb([expense]);
  const due = context._telegramDatedCandidates(db, '2026-12-18')[0];
  eq(due.key, 'plan:p1:2026-12-18:due', 'due key');
  eq(due.type, 'plannedExpenses', 'expense type');
  eq(due.cooldownDays, 0, 'напоминание одноразовое');
  eq(['Аренда','42 000,50','18.12.2026','Сегодня'].every(s => due.text.includes(s)), true, 'текст напоминания');
  ['2026-12-15','2026-12-19','2026-12-22','2027-01-17'].forEach(day => {
    eq(context._telegramDatedCandidates(db, day).length, 0, 'без напоминания ' + day);
  });
  eq(context._telegramNotificationCandidates(db, '2026-12-18', 'morning').length, 1, 'morning включает планы');
  const evening = context._telegramNotificationCandidates(db, '2026-12-18', 'evening');
  eq(evening.some(c => c.type === 'plannedExpenses' || c.type === 'plannedIncomes'), false, 'evening исключает планы');

  const income = { id:'i1', type:'income', title:'Зарплата', amount:100000, startDate:'2026-12-18', repeat:'none', until:null };
  eq(context._telegramDatedCandidates(plannedDb([income]), '2026-12-18')[0].type, 'plannedIncomes', 'income type');
  const inactive = plannedDb([
    { ...expense, id:'deleted', _deleted:true },
    { ...expense, id:'skip', exceptions:{ '2026-12-18':{ skip:true } } },
    { ...expense, id:'confirmed', exceptions:{ '2026-12-18':{ factId:'f' } } },
  ], { expenses:[{ id:'f', amount:1, _deleted:false }] });
  eq(context._telegramDatedCandidates(inactive, '2026-12-18').length, 0, 'deleted, skip и confirmed исключены');
});

check('dated candidates: однозначный факт, повторения и неоднозначные совпадения', () => {
  const { context } = loadGs({ db:{} });
  const day = '2027-01-01';
  const income = { id:'i', type:'income', title:'Моя зарплата', amount:1234.56, startDate:'2026-12-31', repeat:'none', exceptions:{ '2026-12-31':{ date:day } } };
  const expense = { id:'e', type:'expense', title:'Аренда', catId:'rent', amount:5000, startDate:day, repeat:'monthly' };
  const actualIncome = { id:'income', source:'  МОЯ  зарплата ', amount:1234.56, date:day };
  const actualExpense = { id:'expense', source:'telegram', comment:'Аренда', catId:'rent', amount:5000, date:day };
  const db = plannedDb([income, expense], { incomes:[actualIncome], expenses:[actualExpense] });
  const before = JSON.stringify(db);
  eq(context._telegramDatedCandidates(db, day).length, 0, 'оба факта совпали, доход перенесён с прошлого месяца');
  eq(JSON.stringify(db), before, 'совпадение не сохраняет связь');
  eq(context._telegramDatedCandidates(db, '2027-02-01').length, 1, 'факт не закрывает следующее повторение');
  db.incomes.push({ ...actualIncome, id:'duplicate' });
  db.expenses = [{ ...actualExpense, catId:'other' }];
  eq(context._telegramDatedCandidates(db, day).length, 2, 'два дохода и расход другой категории не засчитываются');
  db.incomes = [{ ...actualIncome, _deleted:true }, { ...actualIncome, id:'other-amount', amount:1234.57 }, { ...actualIncome, id:'other-day', date:'2026-12-31' }];
  eq(context._telegramDatedCandidates(db, day).length, 2, 'удалённый факт, другая сумма или дата не подходят');
  db.incomes = [actualIncome];
  db.plannedEvents.push({ ...income, id:'another-plan' });
  eq(context._telegramDatedCandidates(db, day).filter(c => c.type === 'plannedIncomes').length, 2, 'одна запись не закрывает два одинаковых плана');
  db.plannedEvents.pop();
  db.plannedEvents.push({ ...income, id:'prior', startDate:'2026-12-31', exceptions:{ '2026-12-31':{ factId:actualIncome.id } } });
  eq(context._telegramDatedCandidates(db, day).filter(c => c.type === 'plannedIncomes').length, 1, 'запись уже связана с другим планом');
});

check('deposit valuation: end, contribution и finalAmount', () => {
  const { context } = loadGs({ db:{} });
  const deposit = { amount:100000, rate:10, openDate:'2025-01-01', endDate:'2026-01-01', capitalization:'end', contributions:[] };
  eq(context._telegramDepositValueAt(deposit, '2025-12-31'), 100000, 'до окончания тело');
  eq(context._telegramDepositValueAt(deposit, '2026-01-01'), 110000, 'simple interest за 365 дней');
  const withContribution = { ...deposit, contributions:[{ date:'2025-07-02', amount:10000 }] };
  eq(context._telegramDepositValueAt(withContribution, '2026-01-01'), 120501, 'пополнение растёт со своей даты');
  eq(context._telegramDepositValueAt({ ...deposit, finalAmount:123456 }, '2026-01-02'), 123456, 'finalAmount точный после endDate');
});

check('deposit valuation: monthly, короткий месяц и ручное начисление', () => {
  const { context } = loadGs({ db:{} });
  const deposit = { amount:100000, rate:12, openDate:'2025-01-31', endDate:'2025-04-30', capitalization:'monthly', contributions:[] };
  eq(context._telegramDepositValueAt(deposit, '2025-04-30'), 102955, 'капитализация 28/31/30 дней');
  const corrected = { ...deposit, contributions:[{ date:'2025-02-15', amount:10000 }], accruals:{ '2025-02-28':1000 } };
  eq(context._telegramDepositValueAt(corrected, '2025-02-28'), 111000, 'manual accrual заменяет расчёт');
  eq(context._telegramDepositValueAt(corrected, '2025-03-31'), 112131, 'override компаундится дальше');
});

function systemEventDb() {
  return {
    plannedEvents:[], expenses:[], incomes:[],
    deposits:[{ id:'d1', name:'Годовой', amount:100000, rate:10, openDate:'2025-12-18', endDate:'2026-12-18', capitalization:'end', contributions:[], _deleted:false }],
    credits:[
      { id:'g1', kind:'grace', bank:'Банк', payoffAmount:50000, graceEnd:'2026-12-18', _deleted:false },
      { id:'s1', kind:'split', name:'Телефон', payments:[{ date:'2026-12-18', amount:25000, paid:false }, { date:'2026-12-18', amount:25000, paid:true }], _deleted:false },
    ],
  };
}

check('system dated candidates: deposit, grace и split', () => {
  const { context } = loadGs({ db:systemEventDb() });
  const db = systemEventDb();
  const due = context._telegramDatedCandidates(db, '2026-12-18');
  eq(due.length, 3, 'три системных события');
  const deposit = due.find(c => c.type === 'deposits');
  const grace = due.find(c => c.type === 'grace');
  const split = due.find(c => c.type === 'splits');
  eq(deposit.key, 'deposit:d1:2026-12-18:due', 'deposit key');
  eq(deposit.text.includes('110 000,00'), true, 'deposit amount to end');
  eq(grace.key, 'grace:g1:2026-12-18:due', 'grace key');
  eq(grace.text.includes('50 000,00'), true, 'grace amount');
  eq(split.key, 'split:s1:0:2026-12-18:due', 'split key');
  eq(split.text.includes('25 000,00'), true, 'split amount');
  ['2026-12-15','2026-12-19','2027-01-17'].forEach(day => {
    eq(context._telegramDatedCandidates(db, day).length, 0, 'без напоминания ' + day);
  });
});

check('system dated candidates исключают закрытые, удалённые и оплаченные', () => {
  const { context } = loadGs({ db:{} });
  const db = systemEventDb();
  db.deposits[0]._deleted = true;
  db.deposits[0].closedAt = '2026-12-18';
  db.credits[0]._deleted = true;
  db.credits[1].payments[0].paid = true;
  db.deposits.push({ id:'bad', name:'Bad', amount:1, openDate:'bad', endDate:'bad', capitalization:'end' });
  eq(context._telegramDatedCandidates(db, '2026-12-18').length, 0, 'нет активных системных событий');
});

check('routine candidates: активы 1/16 и suppression снимком', () => {
  const { context } = loadGs({ db:{} });
  const db = { assets:[], investments:[] };
  eq(context._telegramActivityCandidates(db, '2026-12-01', 'morning').filter(c => c.type === 'assets').length, 1, 'первое число');
  eq(context._telegramActivityCandidates(db, '2026-12-16', 'morning').filter(c => c.type === 'assets').length, 1, 'шестнадцатое число');
  eq(context._telegramActivityCandidates(db, '2026-12-02', 'morning').filter(c => c.type === 'assets').length, 0, 'обычный день');
  eq(context._telegramActivityCandidates(db, '2026-12-01', 'evening').filter(c => c.type === 'assets').length, 0, 'не evening');
  db.assets.push({ id:'snap', bank:'A', date:'2026-12-01', amount:100, _deleted:false });
  eq(context._telegramActivityCandidates(db, '2026-12-01', 'morning').filter(c => c.type === 'assets').length, 0, 'снимок уже внесён');
  eq(context._telegramNotificationCandidates({ plannedEvents:[], ...db }, '2026-12-16', 'morning').some(c => c.type === 'assets'), true, 'общий morning включает активы');
});

check('routine candidates: инвестиции старше 30 дней и новый key снимка', () => {
  const { context } = loadGs({ db:{} });
  const inv = { id:'inv1', name:'Брокер', snapshots:{ '2026-11-14':100, 'bad':50 }, contributions:[], _deleted:false };
  const db = { assets:[], investments:[inv] };
  eq(context._telegramActivityCandidates(db, '2026-12-14', 'morning').filter(c => c.type === 'investments').length, 0, '30 дней — рано');
  const stale = context._telegramActivityCandidates(db, '2026-12-15', 'morning').find(c => c.type === 'investments');
  eq(stale.key, 'investment:inv1:2026-11-14', 'key последнего валидного снимка');
  eq(stale.cooldownDays, 7, 'повтор через неделю');
  inv.snapshots['2026-11-20'] = 200;
  eq(context._telegramActivityCandidates(db, '2026-12-21', 'morning').find(c => c.type === 'investments').key, 'investment:inv1:2026-11-20', 'новый снимок — новый key');
  eq(context._telegramActivityCandidates({ assets:[], investments:[{ id:'empty', snapshots:{} }] }, '2026-12-21', 'morning').filter(c => c.type === 'investments').length, 0, 'без снимков пусто');
  eq(context._telegramActivityCandidates(db, '2026-12-21', 'evening').filter(c => c.type === 'investments').length, 0, 'не evening');
});

check('missed expenses: evening, активная запись и tombstone', () => {
  const { context } = loadGs({ db:{} });
  const empty = { expenses:[], incomes:[], plannedEvents:[] };
  const missed = context._telegramSummaryCandidates(empty, '2026-12-20', 'evening').find(c => c.type === 'missedExpenses');
  eq(missed.key, 'missed:2026-12-20', 'key пропущенного дня');
  eq(context._telegramSummaryCandidates(empty, '2026-12-20', 'morning').some(c => c.type === 'missedExpenses'), false, 'morning не напоминает');
  eq(context._telegramSummaryCandidates({ ...empty, expenses:[{ id:'e', date:'2026-12-20', amount:1 }] }, '2026-12-20', 'evening').some(c => c.type === 'missedExpenses'), false, 'активный расход подавляет');
  eq(context._telegramSummaryCandidates({ ...empty, expenses:[{ id:'e', date:'2026-12-20', amount:0, _deleted:true }] }, '2026-12-20', 'evening').some(c => c.type === 'missedExpenses'), true, 'tombstone не подавляет');
  const malformed = context._telegramSummaryCandidates({ ...empty, expenses:[null, { date:'bad', amount:10 }] }, '2026-12-20', 'evening');
  eq(malformed.some(c => c.type === 'dailySummary'), true, 'повреждённые записи не блокируют сводку');
});

check('наблюдения: все типы, единый расчёт, настройки и воскресная сводка', () => {
  const {context}=loadGs();
  const html=readFileSync(join(ROOT,'index.html'),'utf8');
  eq(html.includes(context.financialInsights.toString().replace(/\r/g,'')),true,'формулы клиента и бота');
  const data={catIds:['a','b','c'],categories:['Дом','Кафе','Мелочи'],catOblig:{a:true},
    expenses:[],incomes:[],limits:{'2026-11':{a:31000.55}}};
  for(const m of ['09','10','11','12']){
    const now=m==='12', date='2026-'+m+'-06';
    const add=(catId,amount,day=date)=>data.expenses.push({catId,cat:2,amount,date:day});
    add('a',now?15000:1000);
    add('a',now?15000:1000,date.slice(0,8)+'13');
    add('b',now?1000:5000);
    for(let i=0;i<(now?5:1);i++) add('c',500);
    add('b',80000,date.slice(0,8)+'21');
    data.incomes.push({date,amount:now?25000:20000});
  }
  data.expenses.push({date:'2026-12-01',amount:999999,_deleted:true,catId:'a'},
    {date:'2026-12-02',amount:90000,catId:'b',oneoff:true});
  const rows=()=>context._telegramInsights(data,'2026-12-20');
  eq([...new Set(rows().map(r=>r.type))].sort().join(','),'check,drivers,fall,fixed,income,large,limit,pace,rise,share,small,weekday','12 типов');
  eq(rows().find(r=>r.type==='fall').b,500000,'без будущих дат и разовых');
  eq(rows().find(r=>r.type==='limit').daily,8337,'остаток в копейках на 12 дней вниз');
  const usual=structuredClone(data);
  usual.expenses=usual.expenses.filter(e=>!e.oneoff);
  for(const e of usual.expenses) if(e.catId==='a') e.amount=35000;
  eq(context._telegramInsights(usual,'2026-12-20').some(r=>r.type==='large'),false,'обычная аренда не аномалия');
  const candidates=context._telegramSummaryCandidates(data,'2026-12-20','evening');
  eq(candidates.map(r=>r.type).join(','),'missedExpenses,dailySummary,weeklySummary','нет отдельной рассылки');
  eq(candidates[2].text.split('• ').length,4,'только три наблюдения');
  eq(candidates[1].text.includes('Наблюдения'),false,'daily без наблюдений');
  data.insightPrefs={types:{limit:false},hidden:{'fall/b':'2026-12-20'},updatedAt:10};
  eq(rows().some(r=>['limit','fall'].includes(r.type)),false,'тип и скрытая карточка');
  const old=loadGs({db:data});
  for(const insightPrefs of [undefined,{updatedAt:9}]){
    old.context.saveData(JSON.stringify({...data,insightPrefs}),false);
    eq(old.state.db.insightPrefs.updatedAt,10,'старый push не сбрасывает настройки');
  }
});

function summaryDb() {
  return {
    categories:['Продукты','Кафе','Транспорт','Одежда'], catIds:['c0','c1','c2','c3'], plannedEvents:[{ id:'plan', type:'expense', amount:99999, startDate:'2026-12-20' }],
    expenses:[
      { id:'e0', date:'2026-12-14', cat:0, amount:100.10 },
      { id:'e1', date:'2026-12-15', cat:1, amount:300 },
      { id:'e2', date:'2026-12-16', cat:2, amount:300 },
      { id:'e3', date:'2026-12-20', cat:0, amount:200.20 },
      { id:'e4', date:'2026-12-20', cat:3, amount:50 },
      { id:'deleted', date:'2026-12-20', cat:1, amount:0, _deleted:true },
      { id:'before', date:'2026-12-13', cat:0, amount:999 },
    ],
    incomes:[
      { id:'i0', date:'2026-12-14', amount:1000 },
      { id:'i1', date:'2026-12-20', amount:500.25 },
      { id:'ideleted', date:'2026-12-20', amount:0, _deleted:true },
    ],
  };
}

check('daily summary: count, суммы, баланс и нулевой день', () => {
  const { context } = loadGs({ db:summaryDb() });
  const daily = context._telegramSummaryCandidates(summaryDb(), '2026-12-20', 'evening').find(c => c.type === 'dailySummary');
  eq(daily.key, 'daily:2026-12-20', 'daily key');
  eq(['2','250,20','500,25','+250,05'].every(s => daily.text.includes(s)), true, 'daily totals: ' + daily.text);
  const zero = context._telegramSummaryCandidates({ expenses:[], incomes:[] }, '2026-12-20', 'evening').find(c => c.type === 'dailySummary');
  eq(zero.text.includes('0,00'), true, 'нулевой день содержит нулевые суммы');
  eq(context._telegramNotificationCandidates(summaryDb(), '2026-12-20', 'evening').some(c => c.type === 'dailySummary'), true, 'общий evening включает daily');
});

check('weekly summary: понедельник–воскресенье и топ-3 с tie по имени', () => {
  const { context } = loadGs({ db:summaryDb() });
  const weekly = context._telegramSummaryCandidates(summaryDb(), '2026-12-20', 'evening').find(c => c.type === 'weeklySummary');
  eq(weekly.key, 'weekly:2026-12-20', 'weekly key');
  eq(['950,30','1 500,25','+549,95','14.12.2026','20.12.2026'].every(s => weekly.text.includes(s)), true, 'weekly totals и период: ' + weekly.text);
  const lines = weekly.text.split('\n').filter(line => /Продукты|Кафе|Транспорт|Одежда/.test(line));
  eq(lines.length, 3, 'только три категории');
  eq(lines[0].includes('Продукты') && lines[1].includes('Кафе') && lines[2].includes('Транспорт'), true, 'суммы desc, tie по имени: ' + lines.join('|'));
  eq(context._telegramSummaryCandidates(summaryDb(), '2026-12-21', 'evening').some(c => c.type === 'weeklySummary'), false, 'понедельник без weekly');
  eq(context._telegramSummaryCandidates(summaryDb(), '2026-12-20', 'morning').some(c => c.type === 'weeklySummary'), false, 'morning без weekly');
});

function forecastDb(expenses, incomes = []) {
  return {
    categories:['Аренда','Обычное'], catIds:['c0','c1'], catOblig:{}, specPlan:{}, plannedEvents:[],
    expenses, incomes,
  };
}

check('server forecast: прозрачный total и фактические доходы', () => {
  const { context } = loadGs({ db:{} });
  const base = forecastDb([{ id:'e', date:'2026-12-01', cat:1, catId:'c1', amount:100 }]);
  eq(context._telegramMonthForecast(base, 2026, 11, '2026-12-15').total, 207, '100 + 100/15 × 16');
  base.incomes = [{ id:'i', date:'2026-12-05', amount:100 }];
  const negative = context._telegramNegativeForecast(base, '2026-12-15');
  eq(negative.income + '|' + negative.expenses + '|' + negative.deficit, '100|207|107', 'deficit');
  base.incomes[0].amount = 207;
  eq(context._telegramNegativeForecast(base, '2026-12-15'), null, 'нулевой deficit не отправляется');
  base.incomes[0].amount = 208;
  eq(context._telegramNegativeForecast(base, '2026-12-15'), null, 'положительный баланс');
  base.incomes = [{ id:'future', date:'2026-12-25', amount:100 }, { id:'deleted', date:'2026-12-01', amount:0, _deleted:true }];
  base.plannedEvents = [{ id:'plan', type:'income', date:'2026-12-20', startDate:'2026-12-20', amount:100000 }];
  eq(context._telegramNegativeForecast(base, '2026-12-15').deficit, 107, 'future actual учитывается, planned и tombstone — нет');
  base.expenses.push(null, { id:'bad', date:'bad', amount:1000 });
  eq(context._telegramMonthForecast(base, 2026, 11, '2026-12-15').total, 207, 'повреждённые расходы пропущены');
});

check('server forecast: futPlanned, one-off и median historical pace', () => {
  const { context } = loadGs({ db:{} });
  const current = [{ id:'e', date:'2026-12-01', cat:1, catId:'c1', amount:100 }];
  const future = forecastDb(current.concat({ id:'f', date:'2026-12-20', cat:1, catId:'c1', amount:50 }));
  eq(context._telegramMonthForecast(future, 2026, 11, '2026-12-15').total, 257, 'future expense добавляется один раз');
  const oneoff = forecastDb(current.concat({ id:'o', date:'2026-12-02', cat:1, catId:'c1', amount:100, oneoff:true }));
  eq(context._telegramMonthForecast(oneoff, 2026, 11, '2026-12-15').total, 307, 'one-off в fact, но не в pace');
  const median = forecastDb(current.concat([
    { id:'h1', date:'2026-11-01', cat:1, catId:'c1', amount:300 },
    { id:'h2', date:'2026-10-01', cat:1, catId:'c1', amount:620 },
    { id:'h3', date:'2026-09-01', cat:1, catId:'c1', amount:900 },
  ]));
  eq(context._telegramMonthForecast(median, 2026, 11, '2026-12-15').total, 292, 'median pace 20: (100+200)/25');
});

check('server forecast: obligatory history ≥2 и specPlan overrides', () => {
  const { context } = loadGs({ db:{} });
  const current = [{ id:'e', date:'2026-12-01', cat:1, catId:'c1', amount:100 }];
  const oneHistory = forecastDb(current.concat({ id:'h1', date:'2026-11-01', cat:0, catId:'c0', amount:1000 }));
  oneHistory.catOblig = { c0:true };
  eq(context._telegramMonthForecast(oneHistory, 2026, 11, '2026-12-15').total, 164, 'одна особая история не резервируется');
  const twoHistory = forecastDb(current.concat([
    { id:'h1', date:'2026-11-01', cat:0, catId:'c0', amount:1000 },
    { id:'h2', date:'2026-10-01', cat:0, catId:'c0', amount:1000 },
  ]));
  twoHistory.catOblig = { c0:true };
  eq(context._telegramMonthForecast(twoHistory, 2026, 11, '2026-12-15').total, 1164, 'mean×frequency = 1000');
  twoHistory.specPlan = { '2026-12':{ c0:0 } };
  eq(context._telegramMonthForecast(twoHistory, 2026, 11, '2026-12-15').total, 164, 'нулевой override');
  twoHistory.specPlan['2026-12'].c0 = 500;
  eq(context._telegramMonthForecast(twoHistory, 2026, 11, '2026-12-15').total, 664, 'ручная бронь 500');
  twoHistory.specPlan = {};
  twoHistory.expenses.push({ id:'future-oblig', date:'2026-12-20', cat:0, catId:'c0', amount:2000 });
  eq(context._telegramMonthForecast(twoHistory, 2026, 11, '2026-12-15').total, 2164, 'future obligatory гасит reserve и живёт в futPlanned');
});

check('forecast delivery: episode, 7 дней, reset и месяц', () => {
  let now = new Date('2026-12-15T09:00:00+03:00').getTime();
  const db = forecastDb([{ id:'e', date:'2026-12-01', cat:1, catId:'c1', amount:100 }], [{ id:'i', date:'2026-12-01', amount:100 }]);
  db.telegramNotifs = { enabled:true, updatedAt:1, types:{ negativeForecast:true } };
  const { context, state, calls } = loadGs({ db, now:() => now });
  const sendCount = () => calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage') && JSON.parse(call.options.payload).text.indexOf('Прогноз месяца') === 0).length;
  context.sendTelegramNotifications();
  eq(sendCount(), 1, 'negative отправлен');
  eq(sentPayload(calls).text.includes('107,00'), true, 'сумма дефицита');
  let episode = JSON.parse(state.properties['telegram-notif-forecast-state']);
  eq(episode.month + '|' + episode.negative, '2026-12|true', 'negative episode');
  ['2026-12-16','2026-12-21'].forEach(day => { now = new Date(day + 'T09:00:00+03:00').getTime(); context.sendTelegramNotifications(); });
  eq(sendCount(), 1, '6 дней — без повтора');
  now = new Date('2026-12-22T09:00:00+03:00').getTime();
  context.sendTelegramNotifications();
  eq(sendCount(), 2, '7 дней — повтор');

  db.incomes[0].amount = 500;
  Object.values(state.files)[0].setContent(JSON.stringify(db));
  now = new Date('2026-12-23T09:00:00+03:00').getTime();
  context.sendTelegramNotifications();
  episode = JSON.parse(state.properties['telegram-notif-forecast-state']);
  eq(episode.negative, false, 'неотрицательный результат сбрасывает episode');
  db.incomes[0].amount = 100;
  Object.values(state.files)[0].setContent(JSON.stringify(db));
  now = new Date('2026-12-24T09:00:00+03:00').getTime();
  context.sendTelegramNotifications();
  eq(sendCount(), 3, 'новый negative сразу');

  db.expenses[0].date = '2027-01-01';
  db.incomes = [];
  Object.values(state.files)[0].setContent(JSON.stringify(db));
  now = new Date('2027-01-01T09:00:00+03:00').getTime();
  context.sendTelegramNotifications();
  eq(sendCount(), 4, 'новый месяц отправляет независимо');
  eq(JSON.parse(state.properties['telegram-notif-forecast-state']).month, '2027-01', 'месяц state обновлён');
});

check('forecast delivery: type off, non-morning и send failure', () => {
  const make = (options = {}, typeEnabled = false) => {
    const db = forecastDb([{ id:'e', date:'2026-12-01', cat:1, catId:'c1', amount:100 }]);
    db.telegramNotifs = { enabled:true, updatedAt:1, types:{ negativeForecast:typeEnabled } };
    return loadGs({ db, now:'2026-12-15T09:00:00+03:00', ...options });
  };
  const off = make();
  off.context.sendTelegramNotifications();
  eq(off.state.properties['telegram-notif-forecast-state'], undefined, 'type off не меняет state');
  const evening = make({ now:'2026-12-15T21:00:00+03:00' });
  evening.context.sendTelegramNotifications();
  eq(evening.state.properties['telegram-notif-forecast-state'], undefined, 'morning-only');
  const failed = make({ failTelegram:method => method === 'sendMessage' }, true);
  failed.context.sendTelegramNotifications();
  const state = failed.state.properties['telegram-notif-forecast-state'];
  eq(!state || !JSON.parse(state).lastSent, true, 'failure не ставит lastSent');
});

check('review: невалидные даты внутри месяца не влияют на прогноз и доходы', () => {
  const { context } = loadGs({ db:{} });
  const db = forecastDb([{ id:'valid', date:'2026-12-01', cat:1, catId:'c1', amount:100 }], [{ id:'income', date:'2026-12-01', amount:100 }]);
  ['2026-12-xx','2026-12-00',''].forEach((date, index) => {
    db.expenses.push({ id:'bad-exp-' + index, date, cat:1, catId:'c1', amount:1000 });
    db.incomes.push({ id:'bad-inc-' + index, date, amount:10000 });
  });
  eq(context._telegramMonthForecast(db, 2026, 11, '2026-12-15').total, 207, 'только валидный расход');
  eq(context._telegramNegativeForecast(db, '2026-12-15').deficit, 107, 'только валидный доход');
});

check('review: вклад с невалидным openDate пропускается, валидный план остаётся', () => {
  const { context } = loadGs({ db:{} });
  const db = plannedDb([{ id:'valid', type:'expense', title:'План', amount:100, startDate:'2026-12-18', repeat:'none', until:null }]);
  db.deposits = [
    { id:'bad-open', name:'Broken', amount:1000, openDate:'bad', endDate:'2026-12-18', capitalization:'end' },
    { id:'reverse', name:'Reverse', amount:1000, openDate:'2027-01-01', endDate:'2026-12-18', capitalization:'end' },
  ];
  const candidates = context._telegramDatedCandidates(db, '2026-12-18');
  eq(candidates.length, 1, 'только валидный план');
  eq(candidates[0].type, 'plannedExpenses', 'повреждённые вклады не создают 0 ₽');
});

check('review: архивные инвестиции не напоминают, пополнение реактивирует', () => {
  const { context } = loadGs({ db:{} });
  const old = '2026-11-01';
  const db = { assets:[], investments:[
    { id:'archived-zero', name:'Zero', snapshots:{ [old]:0 }, contributions:[], _deleted:false },
    { id:'archived-withdrawn', name:'Withdrawn', snapshots:{ [old]:100 }, contributions:[{ id:'w', date:'2026-11-02', amount:-100 }], _deleted:false },
    { id:'active', name:'Active', snapshots:{ [old]:100 }, contributions:[], _deleted:false },
    { id:'reactivated', name:'Reactivated', snapshots:{ [old]:0 }, contributions:[{ id:'r', date:'2026-11-02', amount:50 }], _deleted:false },
    { id:'included', name:'Included', snapshots:{ [old]:0 }, snapshotContribs:{ [old]:['c'] }, contributions:[{ id:'c', date:old, amount:100 }], _deleted:false },
  ] };
  const candidates = context._telegramActivityCandidates(db, '2026-12-15', 'morning').filter(c => c.type === 'investments');
  eq(candidates.map(c => c.key).join(','), 'investment:active:2026-11-01,investment:reactivated:2026-11-01', 'только ненулевые счета');
});

check('review: ошибка с Bot API URL не пишет token в журнал', () => {
  const { context, calls } = loadGs({ db:notificationDb(), now:'2026-12-15T09:00:00+03:00' });
  const error = new Error('Address unavailable: https://api.telegram.org/bottest-token/sendMessage');
  eq(context._telegramSafeError(error).includes('test-token'), false, 'sanitized error');
  context._telegramApi = () => { throw error; };
  context._telegramNotificationCandidates = () => [notificationCandidate()];
  context.sendTelegramNotifications();
  const logs = calls.urlFetch.filter(call => call.log).map(call => String(call.log)).join('\n');
  eq(logs.includes('test-token'), false, 'journal без token');
  eq(logs.includes('asset:one'), true, 'есть обычный candidate error');
});

check('полный morning/evening run: отдельные сообщения, фильтры и отсутствие budget-limit', () => {
  let now = new Date('2026-12-15T09:00:00+03:00').getTime();
  const db = forecastDb([{ id:'e', date:'2026-12-01', cat:1, catId:'c1', amount:100 }]);
  db.plannedEvents = [{ id:'p', type:'expense', title:'Аренда', amount:1000, startDate:'2026-12-15', repeat:'none', until:null }];
  db.investments = [{ id:'inv', name:'Брокер', snapshots:{ '2026-11-01':100 }, _deleted:false }];
  db.limits = { '2026-12':{ c1:1 } };
  db.syncToken = 'secret-sync';
  db.telegramNotifs = { enabled:true, updatedAt:1, types:{ dailySummary:false } };
  const { context, calls } = loadGs({ db, now:() => now });
  context.sendTelegramNotifications();
  let payloads = calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage')).map(call => JSON.parse(call.options.payload));
  eq(payloads.length, 3, 'план, инвестиция и прогноз отдельно');
  eq(payloads.some(p => p.text.includes('Аренда')), true, 'план отправлен');
  eq(payloads.some(p => p.text.includes('Брокер')), true, 'инвестиция отправлена');
  eq(payloads.some(p => p.text.includes('Прогноз месяца')), true, 'прогноз отправлен');
  eq(payloads.some(p => p.text.includes('Бюджет:')), false, 'budget-limit не создаётся');
  eq(payloads.every(p => !p.text.includes('test-token') && !p.text.includes('secret-sync')), true, 'payload без токенов');
  eq(calls.urlFetch.filter(call => call.log).every(call => !String(call.log).includes('test-token') && !String(call.log).includes('secret-sync')), true, 'логи без токенов');

  now = new Date('2026-12-15T21:00:00+03:00').getTime();
  context.sendTelegramNotifications();
  payloads = calls.urlFetch.filter(call => call.url && call.url.endsWith('/sendMessage')).map(call => JSON.parse(call.options.payload));
  eq(payloads.length, 4, 'вечером добавлен только missedExpenses');
  eq(payloads[3].text.includes('Сегодня нет расходов'), true, 'без трат сегодня missedExpenses приходит');
  eq(payloads.some(p => p.text.includes('Сводка за')), false, 'dailySummary выключен');
  eq(payloads.length, 4, 'выключенные daily/missed не добавляют вечерние сообщения');
  const result = JSON.parse(post(context, { action:'ping' }).getData());
  eq(result.version, '11.11', 'backend version');
});

check('старый клиент не затирает Telegram-настройки, явное поле и force сохраняют семантику', () => {
  const settings = { enabled:true, updatedAt:100, types:{assets:true} };
  const oldClient = loadGs({ db:{ expenses:[], telegramNotifs:settings } });
  const preserved = oldClient.context.saveData(JSON.stringify({ expenses:[] }), false);
  eq(preserved.ok, true, 'не-force push старого клиента принят');
  eq(oldClient.state.db.telegramNotifs.enabled, true, 'Drive-настройки сохранены без поля в payload');

  const explicit = oldClient.context.saveData(JSON.stringify({ expenses:[], telegramNotifs:{ enabled:false, updatedAt:200, types:{assets:true} } }), false);
  eq(explicit.ok, true, 'явное поле принято');
  eq(oldClient.state.db.telegramNotifs.enabled, false, 'явное выключение не заменяется Drive-значением');

  const forced = oldClient.context.saveData(JSON.stringify({ expenses:[{ id:'new', amount:1 }] }), true);
  eq(forced.ok, true, 'force-restore принят');
  eq(oldClient.state.db.telegramNotifs, undefined, 'force полностью заменяет базу');
});

check('merge bot-расходов сохраняет Telegram-настройки', () => {
  const current = { expenses:[{ id:'bot', amount:10, updatedAt:100, source:'telegram' }], telegramNotifs:{ enabled:true, updatedAt:100, types:{} } };
  const incoming = { expenses:[], telegramNotifs:{ enabled:false, updatedAt:200, types:{} } };
  const { context } = loadGs({ db:current });
  const merged = context._mergeTelegramExpenses(current, incoming);
  eq(merged.telegramNotifs.enabled, false, 'настройки входящего snapshot сохранены');
  eq(merged.expenses[0].id, 'bot', 'bot-расход по-прежнему объединён');
});

check('прежний action ping продолжает работать', () => {
  const { context } = loadGs({ db });
  const result = context.doPost({ postData: { contents: JSON.stringify({ action: 'ping' }) }, parameter: {} });
  eq(JSON.parse(result.getData()).ok, true, 'ping');
  eq(result.getMimeType(), 'application/json', 'MIME ответа');
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    fn();
    console.log('  ok   ' + name);
  } catch (error) {
    failed++;
    console.log(' FAIL  ' + name + '\n       ' + error.message);
  }
}
console.log(`\n${checks.length - failed} из ${checks.length} прошло`);
process.exit(failed ? 1 : 0);
