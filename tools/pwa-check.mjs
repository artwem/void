// Переход с исходной версии плана 2.0. Требуется история Git с 20b4040.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { serve, CHROME } from './harness.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const version = html.match(/id="app-version"[^>]*>([^<]+)/)[1];
let legacy = true;
const { srv, port } = await serve(file => {
  if (!legacy) return readFile(file);
  const path = relative(root, file).replaceAll('\\', '/');
  return execFileSync('git', ['show', '20b4040:' + path], { cwd: root, maxBuffer: 8e6 });
});
const url = 'http://127.0.0.1:' + port + '/';
let browser;
try {
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(url);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.evaluate(() => {
    const demo = buildDemoDB(new Date());
    demo.theme = 'sepia';
    uiSet('privacyMode', '1');
    demo.expenses[0].amount = 123.45;
    localStorage.setItem('budgetDB_v2', JSON.stringify(demo));
    uiSet('voidScreensMobile', JSON.stringify({day:[{id:'templates',on:false}]}));
  });
  await page.reload();
  const snapshot = () => page.evaluate(() => ({
    payload: JSON.parse(JSON.stringify(buildPayload())),
    theme: DB.theme, privacy: DB.privacyMode,
    histories: ['voidInsightHistory','voidForecastHistory'].map(k => localStorage.getItem(k))
  }));
  assert.equal(await page.$eval('#app-version', e => e.textContent), 'v1.114.4');
  const before = await snapshot();
  assert.ok(before.payload.expenses.length && before.privacy && before.histories.every(Boolean));
  legacy = false;
  await page.evaluate(async () => (await navigator.serviceWorker.ready).update().then(() => true));
  await page.waitForFunction(v => document.querySelector('#app-version')?.textContent === v &&
    !!navigator.serviceWorker.controller && typeof buildPayload === 'function', {}, version);
  const verify = async () => {
    const after = await snapshot();
    for (const key of Object.keys(before.payload))
      assert.deepEqual(after.payload[key], before.payload[key], key);
    assert.deepEqual(after.histories, before.histories);
    assert.equal(after.theme, before.theme);
    assert.equal(after.privacy, before.privacy);
    assert.equal(await page.evaluate(() => screenSaved.day.find(b => b.id === 'templates').on), false);
  };
  await verify();
  assert.deepEqual(await page.evaluate(() => caches.keys().then(keys => keys.filter(k => k.startsWith('app-')).map(k => k.split(' ').pop()))), [version]);
  // Отключаем и браузерный HTTP-кеш, и сам сервер, включая сеть воркера.
  await page.setCacheEnabled(false);
  await page.setOfflineMode(true);
  srv.close();
  srv.closeAllConnections();
  for (const tab of ['day','calendar','assets','stats']) {
    await page.goto(url + (tab === 'day' ? '' : '?tab=' + tab));
    await page.waitForSelector('#page-' + tab + '.active', {visible:true});
    assert.equal(await page.$eval('#app-version', e => e.textContent), version);
    assert.ok(await page.evaluate(() => navigator.serviceWorker.controller &&
      document.querySelector('link[href*="app.css"]').sheet?.cssRules.length && window.Chart && window.Telegram?.WebApp != null));
    await verify();
  }
  const restored = await page.evaluate(data => {
    const backup = {...data, backupVersion:1};
    if (!_validBackup(backup)) return false;
    DB.expenses = [];
    _prepareRestoredData(backup, false);
    return true;
  }, before.payload);
  assert.ok(restored);
  await verify();
  assert.deepEqual(errors, []);
  console.log(await browser.version(), 'v1.114.4 →', version, '· обновление, офлайн, ярлыки и копия OK');
} finally {
  srv.close();
  await browser?.close();
}
