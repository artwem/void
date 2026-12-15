// Скриншоты всех вкладок на всех ширинах. Запуск: node tools/shots.mjs
// Снимается полный демо-набор (buildDemoDB в index.html), а не минимальная
// FIXTURE: на ней вклады, инвестиции, кредиты и шаблоны были пустыми, и
// половина интерфейса на скриншотах просто не существовала.
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { withPage } from './harness.mjs';

const WIDTHS = [390, 1000, 1280, 1440, 1600];
// Шесть вкладок навбара плюс шесть подстраниц, у которых своей кнопки нет:
// без них календарь, вклады, инвестиции, отчёт, калькулятор и Telegram-настройки не попадали в съёмку.
const PAGES = ['day', 'budget', 'income', 'stats', 'assets', 'settings',
               'calendar', 'deposits', 'investments', 'report', 'calc', 'telegram-notifs'];
const OUT = new URL('shots/', import.meta.url);

await mkdir(OUT, { recursive: true });
await withPage(WIDTHS, async (page, { width }) => {
  await page.addStyleTag({ content:
    // fullPage-скриншот перелейаутит страницу и перезапускает CSS-анимации,
    // из-за чего кадр ловит fadeIn в полёте и выходит выцветшим.
    '*,*::before,*::after{animation:none!important;transition:none!important}' });
  for (const name of PAGES) {
    await page.evaluate(n => window.showPage(n, document.getElementById('nav-' + n) || undefined), name);
    await new Promise(r => setTimeout(r, 350)); // дать Chart.js дорисоваться
    await page.screenshot({
      path: fileURLToPath(new URL(`${String(width).padStart(4, '0')}-${name}.png`, OUT)),
      fullPage: true,
    });
  }
  console.log('снято', width);
}, { demo: true });

// Все оверлеи в трёх амплуа — основная визуальная проверка задачи 7
const MODALS = await (async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  return [...html.matchAll(/<div class="overlay"[^>]*id="([^"]+)"/g)].map(m => m[1]);
})();

await withPage([390, 1280, 1600], async (page, { width }) => {
  for (const id of MODALS) {
    await page.evaluate(i => {
      if(i === 'modal-purchase-price'){
        window.openPurchasePrice();
        window.setMoneyInput('pp-amount',20000);
        window.renderPurchasePrice();
      } else if(i === 'modal-calendar-plan') window.openCalendarPlanModal();
      else if(i === 'modal-calendar-event'){
        const plan = DB.plannedEvents.find(p => p.id === 'demo-plan-salary');
        window.openCalendarEvent(plan.id, plan.startDate);
      } else window.openModal(i);
    }, id);
    await new Promise(r => setTimeout(r, 120));
    await page.screenshot({
      path: fileURLToPath(new URL(`m-${String(width).padStart(4, '0')}-${id}.png`, OUT)),
    });
    await page.evaluate(i => window.closeModal(i), id);
  }
  console.log('модалки сняты', width);
}, { demo: true });
console.log('готово:', OUT.pathname);
