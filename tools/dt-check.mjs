// Проверки геометрии десктопной раскладки. Запуск: node tools/dt-check.mjs
import { withPage, rect, cssOf, isVisible, scrollDown, resetScroll } from './harness.mjs';
import { readFileSync } from 'node:fs';

const TELEGRAM_GS_SOURCE = readFileSync(new URL('../apps-script/Telegram.gs', import.meta.url), 'utf8');

const results = [];
let current = null;

// opts.demo — сюита идёт на полном демо-наборе (buildDemoDB), а не на
// минимальной FIXTURE: вклады, инвестиции, кредиты и шаблоны проверять
// больше не на чем.
export function suite(width, title, fn, opts = {}) { SUITES.push({ width, title, fn, demo: !!opts.demo }); }
export function check(name, fn) { current.checks.push({ name, fn }); }

const SUITES = [];

for(const width of [390,1440]) suite(width,'Первый запуск v1.112.0',()=>{
  check('Чистое устройство, реальные формы, прогресс и локальные настройки',async fixture=>{
    eq(await isVisible(fixture,'#first-steps'),false,'обновление не включает шаги');
    const context=await fixture.browser().createBrowserContext();
    try{
      const p=await context.newPage();
      await p.setViewport({width,height:844});
      await p.evaluateOnNewDocument(()=>Object.defineProperty(navigator,'serviceWorker',{get:()=>undefined}));
      await p.goto(fixture.url());
      const progress=()=>p.$eval('#first-steps h2',e=>e.textContent);
      const click=selector=>p.$eval(selector,e=>e.click());
      eq(await progress(),'Первые шаги · 0 из 3','начало');
      eq(await isVisible(p,'#day-welcome'),true,'приглашение');
      eq(await p.evaluate(()=>Object.keys(buildPayload().limits).length),0,'нет записи лимитов');
      await click('#day-welcome button');
      eq(await isVisible(p,'#modal-transfer'),true,'перенос');
      await click('#modal-transfer .close-btn');
      for(const [page,modal] of [['assets','banks'],['income','income'],['calendar','calendar-plan'],['budget','limits']]){
        await p.evaluate(k=>showPage(k),page);
        await click('.page.active .page-prompt button');
        eq(await isVisible(p,'#modal-'+modal),true,page);
        await p.evaluate(k=>closeModal('modal-'+k),modal);
      }
      await p.evaluate(()=>showPage('stats'));
      eq(await isVisible(p,'#page-stats .guide-empty'),true,'пустая аналитика');
      await click('#page-stats .guide-empty button');
      eq(await p.evaluate(()=>document.activeElement.id),'qa-amount','переход к расходу');
      await p.type('#qa-amount','150,25');
      await p.type('#qa-comment','Кофе');
      await click('#qa-save');
      eq(await progress(),'Первые шаги · 1 из 3','расход');
      await click('#template-hint button');
      eq(await p.evaluate(()=>DB.templates.length),0,'до подтверждения');
      await click('#modal-template .primary');
      eq(await p.evaluate(()=>{const t=DB.templates[0];return t.amount===150.25 && t.comment==='Кофе' && t.catId===DB.expenses[0].catId}),true,'шаблон');
      eq(await isVisible(p,'#template-hint'),false,'шаблон уже есть');
      await click('#first-steps .guide-row:nth-child(2)');
      await p.type('#inc-source','<img>');
      await p.type('#inc-amount','456');
      await click('#modal-income .primary');
      eq(await progress(),'Первые шаги · 2 из 3','доход');
      eq(await p.$('#first-steps img'),null,'экранирование');
      await click('#first-steps .guide-row:nth-child(3)');
      await p.$eval('#lim_0',e=>e.value='5000');
      await click('#modal-limits .primary');
      eq(await progress(),'Первые шаги · 3 из 3','лимит');
      await click('#first-steps .guide-link');
      await p.evaluate(()=>{showPage('settings');settingsGo(stSections.findIndex(s=>s.contains(document.getElementById('steps-toggle'))),-1)});
      await click('#hints-toggle');
      await p.reload();
      eq(await isVisible(p,'#first-steps'),false,'скрытие переживает перезапуск');
      eq(await isVisible(p,'#storage-hint'),false,'подсказки отключены');
      await p.evaluate(()=>{showPage('settings');document.querySelector('#steps-toggle').click()});
      eq(await progress(),'Первые шаги · 3 из 3','возврат');
      eq(await p.evaluate(()=>Object.keys(buildPayload()).some(k=>['voidHints','voidSteps','voidFreshStart'].includes(k))),false,'локально');
      await p.evaluate(()=>{DB.incomes[0]._deleted=true;renderDay()});
      eq(await progress(),'Первые шаги · 2 из 3','удалённый доход не учитывается');
    }finally{await context.close()}
  });
});


for(const width of [390,1440]) suite(width,'Настройки v1.124.0',()=>{
  check('Пять групп, отдельная очистка и доступ к сервисам',async p=>{
    await p.evaluate(()=>showPage('settings'));
    eq(await p.$$eval('#st-items .st-cap',els=>els.map(e=>e.textContent).join('|')),
      'Финансы|Интерфейс|Уведомления|Данные|О приложении','заголовки');
    eq(await p.$eval('#st-items > :last-child .setting-label',e=>e.textContent),'Очистить все данные','внизу');
    const actions={
      'Приватность':'#privacy-toggle','Настройка экранов':'[role=switch]',
      'Браузер':'#notif-toggle-btn','Telegram':'#telegram-notif-settings-row',
      'Синхронизация':'[onclick^=copyAppsScript]','Резервные копии':'[onclick^=backupDB]',
      'Экспорт Excel':'[onclick^=exportExcel]','Корзина':'[onclick^=openTrash]',
      'Проверка данных':'[onclick^=openDataAudit]','Помощь':'#steps-toggle'
    };
    for(const [name,selector] of Object.entries(actions)){
      await p.$$eval('#st-items .setting-label',(labels,n)=>labels.find(l=>l.textContent===n).click(),name);
      eq(await isVisible(p,'#st-panel section:not([hidden]) '+selector),true,name);
      if(name==='Приватность'){
        for(const on of [true,false]){
          await p.click('#privacy-toggle');
          eq(await p.evaluate(()=>document.body.classList.contains('privacy-mode')),on,'размытие');
        }
      }
      if(width<1000){
        await p.click('.st-back');
        await p.waitForSelector('#st-menu',{visible:true,timeout:2000});
      }
    }
  });
  check('Группы, поиск по синониму, переход к строке и возврат',async p=>{
    await p.evaluate(()=>showPage('settings'));
    eq(await isVisible(p,'#st-query'),false,'поиск скрыт');
    await p.click('#st-find-btn');
    eq(await p.evaluate(()=>document.activeElement===stQuery),true,'фокус в поиске');
    const counts=await p.evaluate(()=>{
      DB.syncUrl=''; renderSettings();
      const items=document.querySelector('#st-items');
      const groups=[...items.querySelectorAll('.settings-list')].map(g=>g.children.length);
      const query=document.querySelector('#st-query');
      query.value='БЭКАП'; query.dispatchEvent(new Event('input'));
      const before=items.querySelectorAll('button').length;
      DB.syncUrl='test'; renderSettings();
      const labels=[...items.querySelectorAll('button')].map(b=>b.firstElementChild.nextElementSibling.firstChild.textContent);
      return {groups,before,labels};
    });
    eq(counts.groups.join(','),'4,3,2,5,2,1','группы меню');
    eq(counts.before,3,'копии Drive скрыты без URL');
    eq(counts.labels.join('|'),'Резервные копии|Скачать резервную копию|Восстановить из файла|Копии на Drive','без дублей');
    await p.click('#st-items button:nth-child(3)');
    eq(await p.$eval('.st-hit .setting-label',el=>el.textContent),'Восстановить из файла','подсветка');
    eq(await isVisible(p,'#st-menu'),width>=1000,'две колонки на компьютере');
    if(width<1000){
      await p.click('.st-back');
      await p.waitForSelector('#st-query',{visible:true,timeout:2000});
    }
    eq(await p.$eval('#st-query',el=>el.value),'БЭКАП','сохранён запрос');
    await p.click('#st-clear');
    await p.type('#st-query','обмен данными');
    await p.keyboard.press('Enter');
    eq(await isVisible(p,'#sync-pull-row'),true,'переход по описанию');
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'без переполнения');
  });
  check('Поиск инструкции, реальный статус и очистка поиска',async p=>{
    if(width<1000) await p.goBack();
    await p.waitForSelector('#st-query',{visible:true,timeout:2000});
    await p.click('#st-clear');
    await p.type('#st-query','инструкция');
    await p.keyboard.press('Enter');
    eq(await isVisible(p,'#sync-help'),true,'раскрыта инструкция');
    eq(await p.evaluate(()=>{
      setSyncStatus('error');
      return document.querySelector('#sync-last-time').textContent.includes('Ошибка');
    }),true,'ошибка синхронизации');
    if(width<1000) await p.goBack();
    await p.waitForSelector('#st-query',{visible:true,timeout:2000});
    await p.click('#st-clear');
    await p.type('#st-query','<img>');
    eq(await p.$eval('#st-items',e=>e.textContent.includes('Ничего не найдено')),true,'пустая выдача');
    await p.keyboard.press('Escape');
    eq(await p.$eval('#st-find-btn',b=>b.getAttribute('aria-expanded')),'false','Escape закрывает поиск');
    eq(await p.$$eval('#st-items button',bs=>bs.length),17,'восстановлено меню');
  });
  check('Поиск по изменённому названию категории и экранирование',async p=>{
    const got=await p.evaluate(()=>{
      document.querySelector('#st-items button').click();
      document.querySelector('#st-cats button').click();
      document.querySelector('#cat-edit-0').value='Пёс <img>';
      saveCatName(0);
      closeModal('modal-cats');
      const query=document.querySelector('#st-query');
      query.value='пес'; query.dispatchEvent(new Event('input'));
      const items=document.querySelector('#st-items');
      return {text:items.querySelector('mark')?.textContent,safe:!items.querySelector('img')};
    });
    eq(got.text,'Пёс','новое имя и ё');
    eq(got.safe,true,'имя вставлено текстом');
  });
});

for(const width of [320,390,1440]) suite(width,'Списки аналитики',()=>{
  for(const [tab,selector] of [['income','#income-sources'],['expenses','#stats-categories']]){
    check(tab+' · три крупнейших, раскрытие и сворачивание',async p=>{
      await p.evaluate(tab=>{
        const date=today();
        DB.incomes=DB.categories.map((source,i)=>({id:'i'+i,source,date,amount:i+1}));
        DB.expenses=DB.categories.map((_,cat)=>({id:'e'+cat,cat,catId:DB.catIds[cat],date,amount:cat+1}));
        showPage('stats');
      },tab);
      const values=()=>p.$$eval(selector+' .ss-sum',rows=>rows.filter(r=>r.offsetWidth).map(r=>r.textContent).join());
      const toggle=selector+' .ss-toggle';
      eq(await values(),'7₽,6₽,5₽','первые три');
      eq(await p.$eval(toggle,el=>el.textContent),'ещё 4','счётчик');
      await p.click(toggle);
      eq(await values(),'7₽,6₽,5₽,4₽,3₽,2₽,1₽','весь список');
      await p.click(toggle);
      eq(await values(),'7₽,6₽,5₽','сворачивание');
      await p.evaluate(()=>{DB.incomes.length=4;DB.expenses.length=4;renderStats()});
      eq(await p.$eval(toggle,el=>el.textContent),'ещё 1','четвёртая строка');
      await p.evaluate(()=>{DB.incomes.length=3;DB.expenses.length=3;renderStats()});
      eq(await p.$(toggle),null,'три строки');
    });
  }
});

for(const width of [320,390,1440]) suite(width,'Динамика доходов',()=>{
  check('месяц по касанию, нулевой доход, копейки, клавиатура и приватность',async p=>{
    const expected=await p.evaluate(()=>{
      const now=new Date(), d=new Date(now.getFullYear(),now.getMonth()-1,1);
      const date=_calDateStr(d);
      DB.incomes=[{date,amount:1234.56,source:'А'},{date,amount:10.01,source:'Б'},
        {date,amount:100,_deleted:true},{date:today(),amount:9000,source:'В'}];
      showPage('stats');document.getElementById('income-fold').open=true;setStatsPeriod(6);
      return MONTHS_RU[d.getMonth()]+' '+d.getFullYear()+fmt(1244.57);
    });
    const read=()=>p.$eval('.income-picker [aria-live]',el=>el.textContent);
    const bars='#income-trend .stat-bars button';
    await p.click(bars+':nth-child(5)');
    eq(await read(),expected,'сумма выбранного месяца');
    eq(await p.$$eval(bars+'[aria-pressed=true]',els=>els.length),1,'один активный столбец');
    await p.keyboard.press('ArrowLeft');
    eq(await p.$eval('.income-picker strong',el=>el.textContent),'0₽','пустой месяц');
    await p.click('.income-picker button:last-child');
    eq(await read(),expected,'переход стрелкой');
    await p.evaluate(()=>setStatsPeriod(36));
    await p.click(bars+':first-child');
    eq(await p.$eval('.income-picker button',el=>el.disabled),true,'начало периода');
    eq(await p.$eval('#income-trend',el=>el.scrollWidth<=el.clientWidth),true,'ширина');
    await p.evaluate(()=>setPrivacyMode(true));
    eq(await cssOf(p,'.income-picker .prv','color'),'rgba(0, 0, 0, 0)','сумма скрыта');
  });
});

for(const width of [320,1440]) suite(width,'Порядок категорий и шаблонов',()=>{
  async function dragFirst(p,id){
    await p.waitForSelector(id+' .order-handle',{visible:true});
    await p.evaluate(()=>new Promise(r=>setTimeout(r,350)));
    const [a,b]=await p.$$eval(id+' .order-handle',els=>els.slice(0,2).map(el=>{
      const r=el.getBoundingClientRect();
      return [r.x+r.width/2,r.y+r.height/2];
    }));
    await p.mouse.move(...a);
    await p.mouse.down();
    await p.mouse.move(b[0],b[1]+8,{steps:10});
    await p.mouse.up();
    eq(await p.$eval(id,el=>el.scrollWidth<=el.clientWidth),true,'ширина списка');
  }
  check('Перенос сохраняет цвет, лимит и связи по catId',async p=>{
    const before=await p.evaluate(()=>{
      DB.templates=['А','Б','В'].map((name,i)=>({name,id:'t'+i,amount:i+1,cat:0,catId:DB.catIds[0],updatedAt:1}));
      addFromTemplate('t2');
      showPage('settings');
      openCatManager();
      return [DB.catIds[0],getCatColor(0),getLimits(new Date().getFullYear(),new Date().getMonth())[0]];
    });
    await dragFirst(p,'#cat-manager-list');
    const after=await p.evaluate(()=>{
      closeModal('modal-cats');
      return [DB.catIds[1],getCatColor(1),getLimits(new Date().getFullYear(),new Date().getMonth())[1],
        DB.templates[0].cat,DB.expenses.at(-1).cat,!!DB.listsMeta.categories];
    });
    eq(JSON.stringify(after),JSON.stringify([...before,1,1,true]),'связи');
  });
  check('Старые лимиты без сохранённых месяцев следуют за catId при синхронизации',async p=>{
    const ok=await p.evaluate(()=>{
      DB.limits={};
      const prior=structuredClone(DB);
      const limits=()=>getLimits(currentMonth.y,currentMonth.m);
      const id=DB.catIds[0], amount=limits()[0];
      openCatManager();
      document.querySelector('#cat-manager-list .order-handle').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}));
      closeModal('modal-cats');
      const data=structuredClone(buildPayload());
      DB=prior;
      mergePullData(data);
      return DB.catIds[1]===id && limits()[1]===amount && !Object.keys(DB.limits).length;
    });
    eq(ok,true,'старые лимиты');
  });
  check('Ручной порядок, частота, синхронизация и копия',async p=>{
    await p.evaluate(()=>openTemplatesManager());
    await p.click('#tmpl-manual');
    await dragFirst(p,'#templates-settings-list');
    const names=()=>p.evaluate(()=>orderedTemplates().map(t=>t.name).join(''));
    eq(await names(),'БАВ','мышь');
    await p.focus('#templates-settings-list .order-handle');
    await p.keyboard.press('ArrowDown');
    eq(await names(),'АБВ','клавиатура');
    await p.keyboard.press('ArrowDown');
    await p.click('#tmpl-auto');
    eq(await names(),'ВАБ','частота');
    await p.click('#tmpl-manual');
    eq(await names(),'АВБ','порядок сохранён');
    const result=await p.evaluate(()=>{
      const data=structuredClone(buildPayload());
      DB.templateManual=false; DB.templateOrder=[]; DB.listsMeta.templateOrder=0;
      mergePullData(structuredClone(data));
      const first=orderedTemplates().map(t=>t.name).join('');
      DB.templates.push({id:'extra',name:'Г',cat:1,catId:DB.catIds[1],amount:1});
      const extra=orderedTemplates().map(t=>t.name).join('');
      _applyRestoredData(data,true);
      renderTemplateChips();
      return [first,extra,[...document.querySelectorAll('#template-chips button > span')].map(e=>e.textContent).join('')];
    });
    eq(result.join(','),'АВБ,АВБГ,АВБ','синхронизация, новый шаблон и восстановление');
  });
});

for(const width of [320,390,1440]) suite(width,'День и аналитика v1.111.0',()=>{
  check('Частые шаблоны, закрепление, копейки и комментарий',async p=>{
    await p.evaluate(()=>{
      DB.templates=Array.from({length:5},(_,i)=>({id:'t'+i,cat:0,catId:DB.catIds[0],name:'Шаблон '+i,amount:i+1}));
      addFromTemplate('t4');
      for(let i=0;i<40;i++) DB.expenses.push({id:'extra'+i,cat:0,catId:DB.catIds[0],date:today(),amount:10});
      renderDay();
    });
    eq(await p.$eval('#template-chips button span',e=>e.textContent),'Шаблон 4','частый первым');
    await scrollDown(p,350);
    near((await rect(p,'#quick-entry')).y,0,'ввод закреплён',1);
    await p.type('#qa-amount','12,34');
    await p.type('#qa-comment','Тест');
    await p.click('#qa-save');
    eq(await p.evaluate(()=>{const e=DB.expenses.at(-1);return e.amount===12.34 && e.comment==='Тест' && e.catId===DB.catIds[0]}),true,'быстрый ввод');
    eq(await p.$$eval('#template-chips button',els=>els.length),5,'все шаблоны сразу');
  });
  check('Единая страница, открытые графики, период и скрытые блоки',async p=>{
    const checks=await p.evaluate(()=>{
      showPage('stats');
      const out=[!document.querySelector('#stats-tabs,#chartPie,#page-assets #chartIncomeVsExp')];
      out.push([...document.querySelectorAll('#stats-panels details[open]')].map(e=>e.id).join()==='daily-fold,comparison-fold');
      setStatsPeriod(36);
      out.push(!!charts.grouped && !!charts.weekday && charts.incVsExp.data.labels.length===36);
      out.push(!!charts.incomeTags && document.querySelectorAll('#income-trend i').length===36 && !document.querySelector('#income-trend').innerHTML.includes('undefined'));
      showPage('day');showPage('stats');
      out.push(uiGet('statsPeriod')==='36' && !('statsPeriod' in buildPayload()));
      screenSaved.stats.find(r=>r.id==='tags').on=false;
      renderStats();
      out.push(document.querySelector('#income-tags-chart-wrap').hidden && document.querySelector('#income-sources .ss-sum').offsetWidth>0);
      document.querySelector('#stats-report').click();
      out.push(currentPage==='report');
      return out;
    });
    eq(checks.join(','),'true,true,true,true,true,true,true','переключения');
  });
  check('Период и графики восстанавливаются при загрузке',async p=>{
    await p.evaluate(()=>{
      showPage('stats');
      document.querySelector('#daily-fold summary').click();
      document.querySelector('#weekday-fold summary').click();
    });
    await p.waitForFunction(()=>uiGet('statsOpen_daily-fold')==='0' && uiGet('statsOpen_weekday-fold')==='1' && charts.weekday.width>0);
    const prefs=await p.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('stats'))));
    const seed=await p.evaluateOnNewDocument(data=>Object.assign(localStorage,data),prefs);
    await p.reload();
    await p.removeScriptToEvaluateOnNewDocument(seed.identifier);
    await p.evaluate(()=>showPage('stats'));
    eq(await p.$eval('#chartDayCompare',el=>el.checkVisibility()),false,'дневной график закрыт');
    eq(await p.$eval('#chartWeekday',el=>el.checkVisibility()),true,'дни недели открыты');
    eq(await p.evaluate(()=>charts.incVsExp.data.labels.length),36,'свой период');
    eq(await p.evaluate(()=>Object.keys(buildPayload()).some(k=>k.startsWith('statsOpen_'))),false,'выбор локальный');
  });
},{demo:true});

for(const width of [390,1440]) suite(width,'Настройка экранов',()=>{
  check('Миграция по блокам, приоритет телефона и фиксированный порядок',async p=>{
    const seed=await p.evaluateOnNewDocument(()=>{
      localStorage.setItem('voidScreensMobile',JSON.stringify({expanded:false,budget:[{id:'purchase',on:true},{id:'forecast',on:false}]}));
      localStorage.setItem('voidScreensDesktop',JSON.stringify({expanded:true,budget:[{id:'forecast',on:true},{id:'purchase',on:false},{id:'limits',on:false}],stats:[{id:'accuracy',on:false}]}));
    });
    await p.reload({waitUntil:'domcontentloaded'});
    await p.removeScriptToEvaluateOnNewDocument(seed.identifier);
    const checks=await p.evaluate(()=>{
      showPage('budget');
      document.querySelector('#budget-tools').open=true;
      const saved=JSON.parse(uiGet(screenStorage));
      const ok=[!saved.expanded,saved.budget.map(r=>r.id+(r.on?'':'-')).join()==='forecast-,reserve,purchase,limits-',
        !saved.stats.find(r=>r.id==='forecast').on,!!document.querySelector('#open-purchase-price-budget').offsetWidth,
        !document.querySelector('#cat-list').offsetWidth,!!document.querySelector('#limits-head .sec-action').offsetWidth];
      uiSet('voidScreensMobile','{}');
      ok.push(!readScreens().budget[0].on);
      localStorage.removeItem(screenStorage);
      uiSet('voidScreensMobile','{');
      ok.push(!('expanded' in readScreens()),!readScreens().budget[2].on);
      return ok;
    });
    checks.forEach((v,i)=>eq(v,true,'миграция '+i));
  });
  check('Поиск, немедленное сохранение и смена ширины',async p=>{
    await p.evaluate(()=>{
      showPage('settings');
      stQuery.value='день шаблоны';
      settingsMenu();
      document.querySelector('#st-items button').click();
    });
    const target='#visibility-day-templates';
    eq(await p.$eval(target,e=>e.classList.contains('st-hit')),true,'поиск');
    await p.click(target);
    eq(await p.evaluate(()=>readScreens().day[0].on),false,'сохранено');
    await p.setViewport({width:width===390?1440:390,height:850});
    eq(await p.$eval(target,e=>e.getAttribute('aria-checked')),'false','единая настройка');
    await p.evaluate(()=>showPage('day'));
    eq(await p.$eval('#day-templates',e=>e.offsetWidth),0,'скрыто');
    await p.setViewport({width,height:850});
  });
  check('Скрытие и возврат всех групп без изменения данных',async p=>{
    const checks=await p.evaluate(()=>{
      const primary={day:'#day-total',budget:'#sum-spent',calendar:'.calendar-add-btn',assets:'#accounts-head',stats:'#sp-6'};
      const results=[];
      const before=JSON.stringify(buildPayload());
      for(const on of [false,true]){
        showPage('settings');settingsGo(stSections.indexOf(screenSection),-1);
        for(const b of screenEditor.querySelectorAll('[role=switch]'))
          if(b.getAttribute('aria-checked')!==String(on)) b.click();
        for(const [page,selector] of Object.entries(primary)){
          showPage(page);showPage(page);
          const root=document.getElementById('page-'+page);
          results.push([page,!!root.querySelector(selector)?.offsetWidth && root.scrollWidth<=root.clientWidth+1]);
          if(page==='stats'){
            results.push([page,document.querySelector('#stats-empty').hidden===on]);
          }else for(const [id,[,sel]] of Object.entries(screenCatalog[page].blocks)){
            results.push([page+' '+id,[...root.querySelectorAll(sel)].every(el=>el.classList.contains('block-off')!==on && (on || !el.offsetWidth))]);
          }
        }
      }
      results.push(['без синхронизации',before===JSON.stringify(buildPayload())]);
      return results;
    });
    for(const [name,ok] of checks) eq(ok,true,name);
  });
},{demo:true});

for(const width of [390,1440]) suite(width,'Прогноз расходов',()=>{
  check('Сводка без статистики ошибок, запуск и сохранение без снимков',async p=>{
    const key='voidForecastHistory', old='{"2024-01":{"days":{},"ids":{}}}';
    eq(await p.evaluate(k=>localStorage.getItem(k),key),null,'чистый запуск');
    const seed=await p.evaluateOnNewDocument((k,v)=>localStorage.setItem(k,v),key,old);
    await p.reload({waitUntil:'domcontentloaded'});
    await p.removeScriptToEvaluateOnNewDocument(seed.identifier);
    const checks=await p.evaluate((k,v)=>{
      const ok=[localStorage.getItem(k)===v];
      const now=new Date(), y=now.getFullYear(), m=now.getMonth();
      showPage('budget');
      const fc=_monthForecast(y,m);
      const value=el=>el.textContent.replace(/\s/g,'');
      const total=fmt(fc.total).replace(/\s/g,'');
      ok.push(value(document.querySelector('#budget-forecast')).includes(total));
      showPage('stats'); renderStats();
      const card=document.querySelector('#stats-forecast');
      ok.push(card.offsetWidth>0,value(card.querySelector('strong')).includes(total),
        card.textContent.includes('лимита'),!card.closest('details'),
        !document.querySelector('.fc-link,#fc-chart,#fc-card'),!document.body.textContent.includes('Средняя ошибка'));
      saveLocal(); saveDB(); document.dispatchEvent(new Event('visibilitychange'));
      ok.push(localStorage.getItem(k)===v,!JSON.stringify(buildPayload()).includes(k));
      uiSet('voidScreensMobile',JSON.stringify({stats:[{id:'accuracy',on:false}]}));
      const first=readScreens().stats.find(r=>r.id==='forecast');
      ok.push(first.id==='forecast' && !first.on);
      DB.expenses=[]; renderStats();
      ok.push(card.textContent.includes('Недостаточно данных'));
      return ok;
    },key,old);
    checks.forEach((v,i)=>eq(v,true,'проверка '+i));
  });
},{demo:true});

for(const width of [390,1440]) suite(width,'Удаление наблюдений',()=>{
  check('Демо и пустые данные, прежний архив, настройки и копии',async p=>{
    const key='voidInsightHistory', old='[{"date":"2024-01-01","key":"rise/a"}]';
    eq(await p.evaluate(k=>localStorage.getItem(k),key),null,'чистый запуск');
    const seed=await p.evaluateOnNewDocument((k,v)=>localStorage.setItem(k,v),key,old);
    await p.reload({waitUntil:'domcontentloaded'});
    await p.removeScriptToEvaluateOnNewDocument(seed.identifier);
    const checks=await p.evaluate((k,v)=>{
      const ok=[localStorage.getItem(k)===v,typeof financialInsights==='undefined'];
      uiSet('voidScreensMobile',JSON.stringify({day:[{id:'insights',on:true},{id:'templates',on:false}],stats:[{id:'insights',on:false}]}));
      const saved=readScreens();
      ok.push(saved.day.length===1 && saved.day[0].id==='templates' && !saved.day[0].on,
        !saved.stats.some(r=>r.id==='insights'));
      for(const empty of [false,true]){
        if(empty){ DB.expenses=[]; DB.incomes=[]; }
        for(const page of ['day','stats','settings']){
          showPage(page);
          ok.push(!document.querySelector('#ins-day,#ins-stats,#modal-insights,.ins-setting'),
            !document.body.innerText.includes('Наблюдения'),document.body.scrollWidth<=innerWidth+1);
        }
        saveDB();
        ok.push(localStorage.getItem(k)===v);
      }
      mergePullData({insightPrefs:{updatedAt:10,sensitivity:'high'}});
      mergePullData({insightPrefs:{updatedAt:9,sensitivity:'low'}});
      const backup=buildPayload();
      ok.push(backup.insightPrefs.sensitivity==='high',!JSON.stringify(backup).includes(k));
      delete backup.insightPrefs;
      _applyRestoredData(backup,true);
      ok.push(DB.insightPrefs.sensitivity==='high',localStorage.getItem(k)===v);
      _applyRestoredData({...backup,insightPrefs:{sensitivity:'normal',updatedAt:2}},true);
      ok.push(DB.insightPrefs.sensitivity==='normal' && DB.insightPrefs.updatedAt>2,localStorage.getItem(k)===v);
      return ok;
    },key,old);
    checks.forEach((v,i)=>eq(v,true,'проверка '+i));
  });
},{demo:true});

suite(390, 'Общий остаток для календаря', () => {
  check('ввод снимка, расхода и дохода через формы, повторное сохранение и правка',async p=>{
    const got=await p.evaluate(()=>{
      DB.banks=['А']; DB.creditBanks=[]; DB.assets=[]; DB.deposits=[]; DB.investments=[];
      DB.expenses=[]; DB.incomes=[]; DB.plannedEvents=[]; DB.credits=[];
      const date=today(), original=Date.now;
      let now=_calDate(date).getTime();
      Date.now=()=>now;
      try{
        const amount=document.getElementById('qa-amount');
        showPage('day'); amount.value='50'; quickAddSave();
        const first=DB.expenses[0];
        now+=60000;
        showPage('assets'); openAssetSnapshot();
        document.getElementById('asset-edit-inp-0').value='1000';saveAssetEdit();
        const stamp=DB.assets[0].snapshotAt;
        now+=60000;
        showPage('day'); amount.value='25,55';quickAddSave();
        openAddIncome({source:'Доход',amount:100.01,date});saveIncome();
        now+=60000;
        editExpense(first.id);document.getElementById('exp-amount').value='75';saveExpense();
        const saved=JSON.parse(localStorage.budgetDB_v2);
        return [saved.expenses[0].createdAt<stamp,stamp<saved.expenses[1].createdAt,stamp<saved.incomes[0].createdAt,
          saved.assets[0].snapshotAt===stamp,_calBalance(date).cash,wiModel([],1).fc.balance.cash];
      }finally{Date.now=original;}
    });
    eq(got.join(),'true,true,true,true,1074.46,1074.46','время ввода не заменяется временем правки');
  });
  check('время снимка, изменения задним числом, сверка и сценарий',async p=>{
    const got=await p.evaluate(()=>{
      const date=today(), at=_calDate(date).getTime();
      DB.banks=['А','Б']; DB.creditBanks=[]; DB.investments=[]; DB.deposits=[]; DB.plannedEvents=[]; DB.credits=[];
      DB.assets=[{date,bankName:'А',amount:100,snapshotAt:at,updatedAt:at+9000}];
      DB.expenses=[{date,createdAt:at-1,updatedAt:at+2000,amount:30},{date,createdAt:at,amount:20},
        {date,createdAt:at+1,amount:10.01},{date,createdAt:at+1,amount:500,_deleted:true}];
      DB.incomes=[{date,createdAt:at+2,amount:25.04},{date,createdAt:at-5,amount:70}];
      showPage('whatif');
      const out=[wiModel([],1).fc.balance.cash,document.querySelector('#wi-balance').textContent.includes('Остаток примерный')];
      showPage('calendar');openCalSettings(true);
      document.getElementById('cal-cash').value='90';saveCalSettings();
      DB.expenses.push({date,createdAt:at+5,amount:5.12});
      out.push(_calBalance(date).cash);
      DB.assets[0].snapshotAt=at+10;
      out.push(_calBalance(date).cash,uiGet('calFix'));
      DB.assets=[{date,bankName:'А',updatedAt:at,amount:100}];
      DB.expenses=[{date,amount:3,updatedAt:at+1}];DB.incomes=[];
      out.push(_calBalance(date).cash);
      DB.assets[0].updatedAt=_calDate(_calAddDays(date,1)).getTime();
      out.push(_calBalance(date).cash);
      return out;
    });
    eq(got.join(),'115.03,true,84.88,100,null,97,100','только после снимка, без двойного учёта');
  });
  check('последний снимок каждого банка, пропуски и переводы', async p => {
    const got = await p.evaluate(() => {
      DB.banks=['А','Б']; DB.creditBanks=['К'];
      const date='2026-12-30', day='2027-01-01';
      DB.assets=[{date,bankName:'А',amount:100},{date,bank:1,amount:20.55},{date,bankName:'К',amount:200},
        {date:day,bank:0,amount:999},{date:day,bank:1,amount:10,_deleted:true}];
      DB.incomes=[{date,amount:800},{date:day,amount:10},{date:'2027-01-02',amount:500}];
      DB.expenses=[{date:day,amount:3.21},{date:day,amount:1,_deleted:true}];
      DB.investments=[{contributions:[{bank:'А',date:day,amount:5},{bank:'Б',date:day,amount:2}]}];
      const b=_paydayBalance(day);
      DB.assets[1]._deleted=true;
      return [b.cash,b.age,b.partial,_paydayBalance(day).cash,_paydayBalance(day).missing];
    });
    eq(JSON.stringify(got),'[1017.55,0,true,999,1]','перевод в Б после его снимка, А уже обновлён');
  });

});

suite(390, 'Отмена операций', () => {
  check('расход и доход: добавление, правка, удаление и отмена по шагам', async p => {
    const result = await p.evaluate(() => {
      setPrivacyMode(true);
      openAddExpense(1,{amount:12.34,catId:DB.catIds[1],comment:'Тест',oneoff:true});
      saveExpense();
      const exp = ()=>DB.expenses.at(-1);
      editExpense(exp().id);
      document.getElementById('exp-amount').value='234,56';
      saveExpense();
      editExpense(exp().id); deleteExpense();
      const deleted = exp()._deleted && exp()._trash.amount===234.56;
      document.querySelector('#toast .toast-undo').click();
      const restored = !exp()._deleted && exp().amount===234.56;
      showPage('income');
      openAddIncome({source:'Тест',amount:78.91}); saveIncome();
      const inc = ()=>DB.incomes.at(-1);
      editIncome(inc().id);
      document.getElementById('inc-source').value='Изменено';
      saveIncome();
      editIncome(inc().id); deleteIncome();
      const stamp=inc().updatedAt;
      showPage('settings');
      document.querySelector('#st-items [data-group="3"] button:nth-child(4)').click();
      const btn=document.getElementById('undo-operation');
      const visible=btn.offsetWidth>0 && btn.scrollWidth<=btn.clientWidth && !/Тест|78/.test(btn.textContent);
      btn.click();
      const income=!inc()._deleted && inc().source==='Изменено' && inc().updatedAt>stamp;
      btn.click();
      const edited=inc().source==='Тест' && inc().amount===78.91;
      btn.click(); btn.click();
      const original=exp().amount===12.34 && exp().oneoff && exp().comment==='Тест' && exp().catId===DB.catIds[1];
      btn.click();
      const saved=JSON.parse(localStorage.getItem('budgetDB_v2'));
      return {deleted,restored,visible,income,edited,original,empty:!btn.offsetWidth,
        trash:saved._dirty && saved.incomes.at(-1)._trash.amount===78.91 && saved.expenses.at(-1)._trash.amount===12.34};
    });
    for(const [key,value] of Object.entries(result)) eq(value,true,key);
  });
  check('отмена факта открывает план, корзина возвращает связь', async p => {
    eq(await p.evaluate(() => {
      const date=today();
      const plan={id:'undo',type:'expense',title:'Тест',amount:25,startDate:date,repeat:'none',catId:DB.catIds[1],exceptions:{}};
      DB.plannedEvents=[plan];
      openCalendar(); openCalendarFact(plan.id,date); saveExpense();
      const rec=DB.expenses.at(-1);
      const confirmed=()=>_calendarOccurrence(plan,date).confirmed;
      if(!confirmed()) return false;
      undoOperation();
      if(confirmed()) return false;
      _restoreOperation('expenses',rec.id,rec.updatedAt);
      return confirmed();
    }),true,'связь с планом');
  });
  check('история ограничена, вторая отмена во время push переживает следующий pull', async p => {
    eq(await p.evaluate(async () => {
      showPage('income');
      const request=syncRequest;
      try {
        DB.syncUrl='https://example.invalid';
        openAddIncome({source:'Тест',amount:10}); saveIncome();
        const id=DB.incomes.at(-1).id;
        for(let i=1;i<=21;i++){
          editIncome(id);
          document.getElementById('inc-amount').value=10+i;
          saveIncome();
        }
        if(_operationHistory.length!==20) return false;
        undoOperation();
        let sent;
        syncRequest=async (action,data)=>{
          if(action==='pull') return {parsed:{empty:true},text:'{}'};
          if(action==='push'){
            sent=structuredClone(data);
            undoOperation();
          }
          return {};
        };
        const result=await syncCycle({forcePull:true});
        if(!result.ok || !DB._dirty || sent.incomes.at(-1).amount!==30) return false;
        mergePullData(sent);
        return DB.incomes.at(-1).amount===29 && !sent._pendingUndos;
      } finally { syncRequest=request; DB.syncUrl=''; }
    }),true,'отмена во время push');
  });
  check('повтор, быстрый ввод, шаблон и чужие изменения до и после отмены', async p => {
    eq(await p.evaluate(() => {
      showPage('day');
      for(let i=0;i<2;i++){
        document.getElementById('qa-amount').value='456,78';
        quickAddSave(document.body);
      }
      const rec=DB.expenses.at(-1);
      if(document.getElementById('toast').textContent.includes('456')) return false;
      const remote={...rec,updatedAt:rec.updatedAt+100,amount:99};
      mergePullData({expenses:[remote]});
      document.querySelector('#toast .toast-undo').click();
      if(DB.expenses.at(-1).amount!==99 || remote._deleted) return false;
      undoOperation();
      if(!DB.expenses.at(-2)._deleted) return false;
      DB.templates=[{id:'t',name:'Тест',cat:1,catId:DB.catIds[1],amount:18}];
      addFromTemplate('t',document.body);
      const added=DB.expenses.at(-1);
      DB.syncUrl='https://example.invalid';
      try {
        const newer={...added,amount:21,updatedAt:added.updatedAt+1};
        const now=Date.now;
        try { Date.now=()=>newer.updatedAt+100; undoOperation(); } finally { Date.now=now; }
        if(!added._deleted || '_pendingUndos' in buildPayload()) return false;
        mergePullData({expenses:[newer]});
        return DB.expenses.at(-1).amount===21;
      } finally { DB.syncUrl=''; }
    }),true,'защита от перезаписи');
  });
});

suite(390, 'Корзина', () => {
  check('текстовый расход Telegram после pull, отмены и восстановления', async p => {
    eq(await p.evaluate(() => {
      const rec = {id:'tg-text', date:today(), amount:450.05, catId:DB.catIds[1], cat:0,
        comment:'такси <img src=x>', source:'telegram', updatedAt:Date.now()};
      mergePullData({expenses:[{...rec}]});
      if(DB.expenses.find(e=>e.id===rec.id)?.cat!==1) return false;
      const stamp = rec.updatedAt+1;
      mergePullData({expenses:[{...rec, amount:0, _deleted:true, updatedAt:stamp,
        _trash:{amount:rec.amount,comment:rec.comment,deletedAt:stamp}}]});
      showPage('settings'); openTrash();
      const list = document.querySelector('#trash-list');
      if(list.querySelector('img') || !list.textContent.includes(rec.comment)) return false;
      list.querySelector('button').click();
      const saved = buildPayload().expenses.find(e=>e.id===rec.id);
      return saved.source==='telegram' && saved.amount===450.05 && saved.catId===rec.catId &&
        saved.comment===rec.comment && !saved._deleted && !saved._trash && saved.updatedAt>stamp;
    }),true,'восстановление Telegram');
  });
  check('удаление, приватность, восстановление после pull и LWW', async p => {
    const result = await p.evaluate(() => {
      const stamp = Date.now()+1000;
      DB.expenses = [{id:'ex', date:today(), amount:12.34, catId:DB.catIds[1], cat:1, comment:'<img src=x>', oneoff:true, updatedAt:stamp}];
      DB.incomes = [{id:'inc', date:today(), amount:56.78, source:'<b>Тест</b>', tag:'Тег', invId:'inv', updatedAt:stamp}];
      editingExpenseId='ex'; deleteExpense();
      editingIncomeId='inc'; deleteIncome();
      const {expenses,incomes} = structuredClone(buildPayload());
      const deleted = [...expenses,...incomes].every(r=>r.amount===0 && r._deleted && r.updatedAt>stamp);
      DB.expenses=[]; DB.incomes=[];
      mergePullData({expenses:structuredClone(expenses),incomes:structuredClone(incomes)});
      showPage('settings'); setPrivacyMode(true);
      document.querySelector('[onclick="openTrash()"]').click();
      const list = document.querySelector('#trash-list');
      const masked = list.querySelectorAll('.prv').length===2 && getComputedStyle(list.querySelector('.prv')).color==='rgba(0, 0, 0, 0)';
      const safe = !list.querySelector('img') && list.textContent.includes('<b>Тест</b>');
      list.querySelector('button').click();
      list.querySelector('button').click();
      const empty = list.textContent==='Корзина пуста';
      mergePullData({expenses,incomes});
      const saved = JSON.parse(localStorage.getItem('budgetDB_v2'));
      const e=DB.expenses[0], i=DB.incomes[0];
      return {deleted,masked,safe,empty, restored:e.id==='ex' && e.amount===12.34 && e.comment==='<img src=x>' && e.oneoff && e.catId===DB.catIds[1] &&
        i.id==='inc' && i.invId==='inv' && i.tag==='Тег' && i.amount===56.78 &&
        [e,i].every(r=>!r._trash && !r._deleted && r.updatedAt>stamp+1) && saved._dirty && saved.incomes[0].amount===56.78};
    });
    for(const [key,value] of Object.entries(result)) eq(value,true,key);
  });
  check('прежние удаления, срок хранения и отмена свайпа', async p => {
    const result = await p.evaluate(() => {
      closeModal('modal-trash');
      DB.incomes.push({id:'old',_deleted:true,amount:0,date:today(),updatedAt:Date.now()},
        {id:'expired',_deleted:true,amount:0,_trash:{amount:50},date:today(),updatedAt:Date.now()-91*86400000});
      openTrash();
      const list=document.querySelector('#trash-list');
      const legacy=list.children.length===1 && !list.querySelector('button') && list.textContent.includes('Сумма не сохранилась');
      closeModal('modal-trash'); showPage('day');
      deleteExpenseById('ex');
      document.querySelector('.toast-undo').click();
      const e=DB.expenses[0];
      return legacy && !e._deleted && !e._trash && e.amount===12.34 && e.comment==='<img src=x>';
    });
    eq(result,true,'корзина и быстрая отмена');
  });
});

export function eq(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: ожидалось ${expected}, получено ${actual}`);
}
export function near(actual, expected, what, tol = 1) {
  if (Math.abs(actual - expected) > tol) throw new Error(`${what}: ожидалось ~${expected}, получено ${actual}`);
}

// ─── ПРОВЕРКИ ───────────────────────────────────────────────────────
suite(390, 'офлайн-запуск PWA', () => {
  check('ярлык календаря переживает первичную установку и открывается офлайн', async p=>{
    const ctx = await p.browser().createBrowserContext();
    try {
      const tab = await ctx.newPage();
      const url = new URL('./?tab=calendar',p.url()).href;
      await tab.goto(url);
      await tab.waitForFunction(()=>navigator.serviceWorker.controller && typeof renderCalendar==='function');
      await tab.waitForNetworkIdle();
      const selected = ()=>tab.evaluate(()=>!!document.querySelector('#page-calendar.active .today.selected'));
      eq(await selected(),true,'календарь после установки');
      await tab.setOfflineMode(true);
      await tab.goto(url);
      eq(await selected(),true,'календарь из кеша');
    } finally { await ctx.close(); }
  });
  check('изолированный профиль открывает приложение без сети после установки SW', async p => {
    const ctx = await p.browser().createBrowserContext();
    try {
      const tab = await ctx.newPage();
      await tab.goto(p.url());
      await tab.waitForFunction(() => navigator.serviceWorker.controller && typeof renderDay === 'function');
      await tab.setOfflineMode(true);
      await tab.goto(new URL('./?source=pwa',p.url()).href);
      const ready = await tab.evaluate(() => typeof Chart === 'function' &&
        !!document.querySelector('#qa-amount') && !!getComputedStyle(document.body).getPropertyValue('--card'));
      eq(ready,true,'HTML, стили и Chart.js загружены из кеша');
    } finally { await ctx.close(); }
  });
});

suite(390, 'локальная запись', () => {
  check('вторая вкладка не затирает расход первой даже без события storage', async p => {
    const other = await p.browser().newPage();
    try {
      await other.evaluateOnNewDocument(() => Object.defineProperty(navigator,'serviceWorker',{value:undefined}));
      await other.goto(p.url());
      const add = amount => {
        document.querySelector('#qa-amount').value = amount;
        document.querySelector('#qa-cat').value = DB.catIds[0];
        quickAddSave(document.createElement('button'));
      };
      await p.evaluate(add, '321.13');
      await other.evaluate(add, '456.78');
      const got = await other.evaluate(() => ({
        stored:JSON.parse(localStorage.budgetDB_v2).expenses.at(-1).amount,
        pending:buildPayload().expenses.at(-1).amount,
        blocked:document.querySelector('#save-error').open,
        retry:document.querySelector('#save-retry').style.display
      }));
      eq(got.stored,321.13,'на диске первая запись');
      eq(got.pending,456.78,'вторая доступна для экспорта');
      eq(got.blocked,true,'конфликт виден');
      eq(got.retry,'none','нет принудительной перезаписи');
    } finally { await other.close(); }
  });
  check('при переполнении нет ложного успеха, повтор сохраняет ровно одну запись', async p => {
    const got = await p.evaluate(() => {
      const set = Storage.prototype.setItem, before = DB.expenses.length;
      try {
        Storage.prototype.setItem = function(k,v){
          if(k==='budgetDB_v2') throw new DOMException('Full','QuotaExceededError');
          set.call(this,k,v);
        };
        document.querySelector('#qa-amount').value = '123.45';
        document.querySelector('#qa-cat').value = DB.catIds[0];
        quickAddSave(document.createElement('button'));
      } finally { Storage.prototype.setItem = set; }
      const result = [document.querySelector('#save-error').open, _safeToReload(),
        document.querySelector('#toast').classList.contains('show'), JSON.parse(localStorage.budgetDB_v2).expenses.length-before];
      result.push(saveLocal(),JSON.parse(localStorage.budgetDB_v2).expenses.length-before);
      return result;
    });
    eq(got.join(),'true,false,false,0,true,1','ошибка и повтор');
  });
});

suite(390, 'защита восстановления', () => {
  check('неполный файл, неверный тип суммы и неизвестная версия отклоняются до подтверждения', async p => {
    const got = await p.evaluate(async () => {
      const orig = window.confirmDialog, before = localStorage.budgetDB_v2;
      let asked = 0;
      window.confirmDialog = async () => { asked++; return false; };
      try {
        for(const d of [{expenses:[]},{...buildPayload(),backupVersion:2},{...buildPayload(),expenses:[{id:'bad',amount:'abc',date:today()}]}]){
          const input = {files:[new File([JSON.stringify(d)],'test.json')],value:'test.json'};
          await restoreDB(input);
          if(input.value) throw Error('файл не сброшен');
        }
        return [asked, before === localStorage.budgetDB_v2];
      } finally { window.confirmDialog = orig; }
    });
    eq(got.join(),'0,true','отказ без записи');
  });
  check('предпросмотр, отмена сокращения, восстановление и возврат предыдущего снимка', async p => {
    const got = await p.evaluate(async () => {
      const orig = window.confirmDialog, before = DB.expenses.length, prompts = [];
      const file = new File([JSON.stringify({...buildPayload(),backupVersion:1,expenses:[]})],'test.json');
      try {
        window.confirmDialog = async msg => { prompts.push(msg); return prompts.length === 1; };
        await restoreDB({files:[file]});
        const cancelled = DB.expenses.length === before && !sessionStorage.getItem('beforeRestore');
        window.confirmDialog = async () => true;
        await restoreDB({files:[file]});
        const copy = JSON.parse(sessionStorage.beforeRestore);
        const empty = JSON.parse(localStorage.budgetDB_v2).expenses.length === 0;
        await undoRestore();
        return [prompts.length,prompts[0].includes('Расходы'),cancelled,empty,
          !('syncToken' in copy || 'syncUrl' in copy),JSON.parse(localStorage.budgetDB_v2).expenses.length === before];
      } finally { window.confirmDialog = orig; }
    });
    eq(got.join(),'2,true,true,true,true,true','двойная проверка и возврат');
  });
  check('сбой записи при восстановлении оставляет прежнюю базу', async p => {
    const got = await p.evaluate(async () => {
      const orig = window.confirmDialog, set = Storage.prototype.setItem, before = DB, disk = localStorage.budgetDB_v2;
      try {
        window.confirmDialog = async () => true;
        Storage.prototype.setItem = function(k,v){
          if(k==='budgetDB_v2') throw new DOMException('Full','QuotaExceededError');
          set.call(this,k,v);
        };
        await _restoreSnapshot(() => ({...buildPayload(),expenses:[]}), 'Копия');
        return DB === before && disk === localStorage.budgetDB_v2 && !_restoring;
      } finally { window.confirmDialog = orig; Storage.prototype.setItem = set; }
    });
    eq(got,true,'откат');
  });
  check('Drive сохраняет _dirty при правке во время force-push и исключает встречный syncCycle', async p => {
    const got = await p.evaluate(async () => {
      const orig = window.confirmDialog, req = window.syncRequest;
      DB.syncUrl = 'http://sync.test/x';
      let blocked = false;
      try {
        window.confirmDialog = async () => true;
        window.syncRequest = async action => {
          if(action === 'readBackup') return JSON.parse(JSON.stringify(buildPayload()));
          if(action !== 'push') throw Error('лишний запрос');
          blocked = !!(await syncCycle()).error;
          DB.expenses.push({id:'during',amount:12.34,date:today(),cat:0,catId:DB.catIds[0],updatedAt:Date.now()});
          saveDB();
          return {ok:true};
        };
        await restoreDriveBackup('f1',today());
        const disk = JSON.parse(localStorage.budgetDB_v2);
        return [blocked,DB._dirty,disk._dirty,disk.expenses.at(-1).id,_restoring];
      } finally { window.confirmDialog = orig; window.syncRequest = req; }
    });
    eq(got.join(),'true,true,true,during,false','правка ждёт отправки');
  });
});

suite(390, 'формат демо-копии', () => {
  check('актуальная полная копия проходит проверку', async p => {
    eq(await p.evaluate(() => _validBackup({...buildPayload(),backupVersion:1})),true,'демо');
  });
}, {demo:true});

suite(390, 'мобильная база', () => {
  check('body ограничен 430 px', async p => {
    const r = await rect(p, 'body');
    near(r.width, 390, 'ширина body');
    eq(await cssOf(p, 'body', 'maxWidth'), '430px', 'max-width body');
  });
  check('навбар внизу, фиксированный', async p => {
    eq(await cssOf(p, 'nav.nav', 'position'), 'fixed', 'position навбара');
    const r = await rect(p, 'nav.nav');
    near(r.y + r.height, 900, 'низ навбара', 2); // высота вьюпорта в харнессе
  });
  check('двойной тап не зумит: touch-action стоит на элементах, а не только на body', async p => {
    // touch-action не наследуется. Пока правило висело только на html,body,
    // Safari гасил double-tap-to-zoom по голому фону, но зумил по любой
    // карточке, кнопке или строке — то есть по всему, куда реально тычут.
    const got = await p.evaluate(() => {
      const sel = ['.s-card', 'nav.nav button', '.day-total', '#cat-list'];
      return sel.map(s => {
        const el = document.querySelector(s);
        return s + '=' + (el ? getComputedStyle(el).touchAction : 'НЕТ');
      });
    });
    const bad = got.filter(x => !x.endsWith('=manipulation'));
    if (bad.length) throw new Error('без touch-action: ' + bad.join(', '));
  });
  check('индикатор активной вкладки анимируется мобильной пилюлей', async p => {
    await p.evaluate(() => window.showPage('income', document.getElementById('nav-income')));
    const anim = await p.evaluate(() =>
      getComputedStyle(document.getElementById('nav-income'), '::before').animationName);
    eq(anim, 'nav-bar-in', 'animation-name у ::before активной вкладки');
  });
});

// Высоты холстов переехали из инлайновых style в классы, чтобы десктопный CSS
// мог их переопределить. Инлайн бил CSS по специфичности — из-за этого график
// на широкой карточке оставался приплюснутым. Сторожим, что на мобиле значения
// остались ровно прежними: переезд обязан быть визуально безоперационным.
suite(390, 'высоты графиков на мобиле не изменились', () => {
  check('каждый холст сохранил свою прежнюю высоту', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    const got = await p.evaluate(() => {
      const h = id => {
        const el = document.getElementById(id);
        return el ? getComputedStyle(el.parentElement).height : 'НЕТ';
      };
      return { day: h('chartDayCompare'), grouped: h('chartGrouped'), tags: h('chartIncomeTags') };
    });
    eq(got.day, '190px', 'высота «День за днём»');
    eq(got.grouped, '200px', 'высота «Расходы по группам»');
    eq(got.tags, '200px', 'высота «Доходы по тегам»');
    const assets = await p.evaluate(() => {
      window.showPage('assets', document.getElementById('nav-assets'));
      const h = id => getComputedStyle(document.getElementById(id).parentElement).height;
      return { grow: h('chartAssets'), ive: h('chartIncomeVsExp'), rate: h('chartSavingsRate') };
    });
    eq(assets.grow, '180px', 'высота «Рост активов»');
    eq(assets.ive, '180px', 'высота «Доходы vs Расходы»');
    eq(assets.rate, '160px', 'высота «Норма накопления»');
  });
});

suite(390, 'типографика', () => {
  check('body набран Golos Text', async p => {
    const ff = await cssOf(p, 'body', 'fontFamily');
    if (!/Golos Text/.test(ff)) throw new Error(`fontFamily = ${ff}`);
  });
  check('оба вендоренных woff2 реально загрузились', async p => {
    const faces = await p.evaluate(async () => {
      // document.fonts.check() бесполезен: возвращает true даже для
      // несуществующего семейства, потому что учитывает фолбэк. Смотрим сам
      // FontFaceSet — в нём лежат только лица, объявленные через @font-face,
      // а status становится 'loaded' лишь после успешной загрузки файла.
      await Promise.allSettled([
        document.fonts.load('400 16px "Golos Text"'),
        document.fonts.load('400 16px "JetBrains Mono"'),
      ]);
      return [...document.fonts].map(f => ({ family: f.family, status: f.status }));
    });
    for (const fam of ['Golos Text', 'JetBrains Mono']) {
      const f = faces.find(x => x.family === fam);
      if (!f) throw new Error(`@font-face для «${fam}» не объявлен. FontFaceSet: ${JSON.stringify(faces)}`);
      if (f.status !== 'loaded') throw new Error(`«${fam}»: status=${f.status}, ожидался loaded`);
    }
  });
  check('денежные значения табличные и моноширинные', async p => {
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    const got = await p.evaluate(() => {
      const el = document.querySelector('#sum-spent');
      const st = getComputedStyle(el);
      return { fv: st.fontVariantNumeric, ff: st.fontFamily };
    });
    if (!/tabular-nums/.test(got.fv)) throw new Error(`font-variant-numeric = ${got.fv}`);
    if (!/JetBrains Mono/.test(got.ff)) throw new Error(`fontFamily = ${got.ff}`);
  });
});

suite(1280, 'оболочка 1280', () => {
  check('сайдбар слева, 208 px, липкий', async p => {
    // Раскрываем карточки, чтобы проверить сайдбар при прокрутке всей страницы.
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>document.querySelectorAll('#stats-panels details').forEach(el=>el.open=true));
    eq(await cssOf(p, 'nav.nav', 'position'), 'sticky', 'position навбара');
    const r = await rect(p, 'nav.nav');
    near(r.x, 0, 'левый край навбара');
    near(r.width, 208, 'ширина навбара');
    near(r.height, 900, 'высота навбара');
    // computed position === 'sticky' проверяет лишь то, что в CSS написано
    // слово: при body{height:100%} ряд грида равен вьюпорту, содержащий блок
    // совпадает с самим элементом, свободного хода нет и «липкий» сайдбар
    // уезжает вместе со страницей. Проверяем поведение, а не декларацию.
    const sy = await scrollDown(p, 250);
    near((await rect(p, 'nav.nav')).y, 0, `верх навбара после прокрутки на ${sy}`, 1);
    await resetScroll(p);
  });
  check('подписи вкладок видны', async p => {
    eq(await isVisible(p, '#nav-day .nav-lbl'), true, 'видимость подписи');
  });
  check('рабочие вкладки центрированы и расширены до 1040 px', async p => {
    for (const tab of ['day', 'budget', 'income']) {
      await p.evaluate(t => window.showPage(t, document.getElementById('nav-' + t)), tab);
      const r = await rect(p, '#page-' + tab);
      near(r.x, 224, `левый край «${tab}»`);
      near(r.width, 1040, `ширина «${tab}»`);
    }
  });
  check('Сводка следует за правым краем центрированного контента', async p => {
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    const r = await rect(p, '#budget-summary');
    near(r.x + r.width, 1248, 'правая граница сводки');
  });
  check('Добавление из категории без плавающей кнопки', async p => {
    await p.evaluate(()=>showPage('budget'));
    await p.click('.cat-row');
    await p.click('#modal-cat-expenses [onclick*="openAddFromCatModal"]');
    await p.waitForFunction(()=>document.querySelector('#exp-cat').value==='0');
    eq(await isVisible(p,'#modal-expense'),true,'форма расхода');
    await p.evaluate(()=>closeModal('modal-expense'));
  });
  check('помесячные шапки вернулись на десктоп', async p => {
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    eq(await isVisible(p, '#page-budget .month-nav'), true, 'шапка «Бюджета»');
    await p.evaluate(() => window.showPage('income', document.getElementById('nav-income')));
    eq(await isVisible(p, '#page-income .month-nav'), true, 'шапка «Доходов»');
  });
  check('индикатор активной вкладки не анимируется мобильной пилюлей', async p => {
    await p.evaluate(() => window.showPage('income', document.getElementById('nav-income')));
    const anim = await p.evaluate(() =>
      getComputedStyle(document.getElementById('nav-income'), '::before').animationName);
    eq(anim, 'none', 'animation-name у ::before активной вкладки');
  });
});

suite(1000, 'рабочие вкладки на узком десктопе', () => {
  check('контент занимает всю область после сайдбара', async p => {
    for (const tab of ['day', 'budget', 'income']) {
      await p.evaluate(t => window.showPage(t, document.getElementById('nav-' + t)), tab);
      const r = await rect(p, '#page-' + tab);
      near(r.x, 64, `левый край «${tab}»`);
      near(r.width, 936, `ширина «${tab}»`);
    }
  });
  check('Сводка остаётся в 16 px от правого края контента', async p => {
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    const r = await rect(p, '#budget-summary');
    near(r.x + r.width, 984, 'правая граница сводки');
  });
});

suite(1600, 'рабочие вкладки на широком десктопе', () => {
  check('колонка 1040 px центрирована в рабочей области', async p => {
    for (const tab of ['day', 'budget', 'income']) {
      await p.evaluate(t => window.showPage(t, document.getElementById('nav-' + t)), tab);
      const r = await rect(p, '#page-' + tab);
      near(r.x, 384, `левый край «${tab}»`);
      near(r.width, 1040, `ширина «${tab}»`);
    }
  });
  check('Сводка остаётся в 16 px от правого края контента', async p => {
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    const r = await rect(p, '#budget-summary');
    near(r.x + r.width, 1408, 'правая граница сводки');
  });
});

suite(390, 'рабочие вкладки на мобиле не изменились', () => {
  check('страницы занимают ширину viewport без горизонтального переполнения', async p => {
    await p.addStyleTag({ content: '.page{animation:none!important}' });
    for (const tab of ['day', 'budget', 'income']) {
      await p.evaluate(t => window.showPage(t, document.getElementById('nav-' + t)), tab);
      const r = await rect(p, '#page-' + tab);
      near(r.x, 0, `левый край «${tab}»`);
      near(r.width, 390, `ширина «${tab}»`);
      eq(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
        `горизонтальное переполнение «${tab}»`);
    }
  });
});

// Правило вида #page-stats{display:grid} перебивает .page{display:none} по
// специфичности идентификатора, и неактивные страницы остаются на экране,
// просвечивая друг сквозь друга. Геометрические проверки этого не видят —
// они меряют отдельные элементы, а не то, что показано лишнее.
suite(1600, 'на экране только активная страница', () => {
  check('переключение вкладок не оставляет предыдущую видимой', async p => {
    for (const tab of ['stats', 'assets', 'day', 'budget']) {
      await p.evaluate(t => window.showPage(t, document.getElementById('nav-' + t)), tab);
      const shown = await p.evaluate(() => [...document.querySelectorAll('.page')]
        .filter(el => getComputedStyle(el).display !== 'none')
        .map(el => el.id));
      eq(shown.join(','), 'page-' + tab, `видимые страницы после перехода на «${tab}»`);
    }
  });
});

suite(1600, 'раскладка «Аналитики»', () => {
  check('сводка слева, динамика справа', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    const cols = (await cssOf(p, '#page-stats', 'gridTemplateColumns')).trim().split(/\s+/);
    eq(cols.length, 2, `число колонок сетки (${cols.join(' ')})`);
    const full = await rect(p, '#cw-daycompare');
    const half = await rect(p, '#cw-summary');
    const other = await rect(p,'#cw-comparison');
    near(full.width,half.width,'ширина карточек',2);
    // Две половинчатые карточки обязаны стоять рядом, а не одна под другой
    near(half.y, full.y, 'верх соседних карточек', 2);
    if (other.x <= half.x) throw new Error('карточки не разложились по колонкам');
  });
  check('холст на широкой карточке выше мобильного', async p => {
    // v1.86.0: высота от ширины (2.4:1, потолок 360), а не фиксированные 300 px
    await p.evaluate(()=>{document.getElementById('grouped-fold').open=true});
    const g = await p.evaluate(() => {
      const r = document.getElementById('chartGrouped').parentElement.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    eq(Math.round(g.h) >= 200 && Math.round(g.h) <= 360, true, `высота холста на десктопе: ${Math.round(g.h)} при ширине ${Math.round(g.w)}`);
    eq(Math.round(g.h) === 200 || g.h === 360 || Math.abs(g.w / g.h - 2.4) < 0.15, true, 'пропорция 2.4:1');
  });
});

suite(1000, 'графики на узком десктопе', () => {
  check('холсты не выходят за правую границу карточек', async p => {
    await p.addStyleTag({ content: '.page{animation:none!important}' });
    for (const tab of ['stats', 'assets']) {
      await p.evaluate(t => window.showPage(t, document.getElementById('nav-' + t)), tab);
      await new Promise(r => setTimeout(r, 250));
      const overflow = await p.evaluate(() => [...document.querySelectorAll('.page.active .chart-box canvas')]
        .map(el => {
          const canvas = el.getBoundingClientRect();
          const card = el.closest('.chart-card').getBoundingClientRect();
          return { id: el.id, px: Math.round(canvas.right - card.right) };
        }).filter(x => x.px > 1));
      eq(overflow.length, 0, `${tab}: ${JSON.stringify(overflow)}`);
    }
  });
}, { demo: true });

// Годовой отчёт получил собственный вход в сайдбаре (v1.55.0). Дублирующие
// входы — кнопка в карточке «Аналитики» и «‹» в шапке отчёта — на десктопе
// прячутся классом .dt-hide, на мобиле остаются единственным способом попасть
// в отчёт, поэтому обе стороны границы проверяются явно.
suite(1600, 'годовой отчёт: вход и раскладка', () => {
  check('в сайдбаре своя кнопка, дубли скрыты', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    eq(await isVisible(p, '#nav-report'), true, 'кнопка «Отчёт» в сайдбаре');
    eq(await isVisible(p, '#cw-summary .dt-hide'), false, 'кнопка «Отчёт» в карточке Аналитики');
    await p.evaluate(() => document.getElementById('nav-report').click());
    const shown = await p.evaluate(() => [...document.querySelectorAll('.page')]
      .filter(el => getComputedStyle(el).display !== 'none').map(el => el.id));
    eq(shown.join(','), 'page-report', 'видимые страницы');
    eq(await p.evaluate(() => document.getElementById('nav-report').classList.contains('active')), true,
       'подсветка кнопки отчёта');
    eq(await isVisible(p, '#page-report .dt-hide'), false, 'кнопка «назад» в шапке отчёта');
  });
  check('цифры слева, разрезы справа, сводка во всю ширину', async p => {
    const a = await rect(p, '#rep-col-a');
    const b = await rect(p, '#rep-col-b');
    if (!a || !b || !a.height || !b.height) throw new Error('колонки отчёта пусты');
    near(a.y, b.y, 'верх колонок отчёта', 2);
    if (b.x <= a.x) throw new Error('колонки не разложились: x правой ' + b.x + ', левой ' + a.x);
    near(a.width, b.width, 'ширины колонок', 2);
    const sum = await rect(p, '#rep-summary');
    if (!(sum.width > a.width * 1.8)) throw new Error('сводка не во всю ширину: ' + sum.width);
    const cols = (await cssOf(p, '#rep-summary', 'gridTemplateColumns')).trim().split(/\s+/);
    eq(cols.length, 4, 'колонок в сводке отчёта (' + cols.join(' ') + ')');
  });
});

for(const width of [320,390,1440]) suite(width,'Светлая и тёмная темы',()=>{
  check('Лес сохраняется при переключении и работает в паре с Сакурой',async p=>{
    await p.evaluate(()=>{
      DB.theme='forest';applyTheme();showPage('day');
    });
    const theme=()=>p.evaluate(()=>THEMES.find(t=>document.documentElement.classList.contains(t)));
    await p.evaluate(()=>showPage('settings'));
    await p.click('.st-theme');
    eq(await theme(),'light','светлая по умолчанию');
    await p.click('.st-theme');
    eq(await theme(),'forest','возврат к Лесу');
    await p.evaluate(()=>{
      showPage('settings');settingsGo(stSections.findIndex(s=>s.dataset.icon==='moon'),-1);
    });
    eq(await p.$eval('#theme-dark',el=>el.value),'forest','ранее выбранная палитра');
    await p.select('#theme-light','sakura');
    eq(await theme(),'forest','выбор для другого режима');
    if(width<1000) await p.click('.st-back');
    await p.click('.st-theme');
    if(width<1000) await p.evaluate(()=>settingsGo(stSections.findIndex(s=>s.dataset.icon==='moon'),-1));
    eq(await theme(),'sakura','светлая палитра');
    await p.select('#theme-light','sepia');
    eq(await theme(),'sepia','сразу применена');
    await p.select('#theme-picker','auto');
    for(const [value,name] of [['dark','forest'],['light','sepia']]){
      await p.emulateMediaFeatures([{name:'prefers-color-scheme',value}]);
      await p.waitForFunction(t=>document.documentElement.classList.contains(t),{timeout:2500},name);
    }
    eq(await p.evaluate(()=>DB.theme==='auto' && !JSON.stringify(buildPayload()).includes('themeChoice')),true,'локальный выбор');
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'без прокрутки по горизонтали');
    await p.evaluate(()=>showPage('stats'));
    eq(await p.$('.quick-theme'),null,'смена темы только в настройках');
  });
});

for(const width of [320,390,1440]) suite(width,'Управление сценариями',()=>{
  check('Источник остатка, отмена и сброс ручного ввода, переход к прогнозу',async p=>{
    const checks=await p.evaluate(async()=>{
      DB.banks=['А'];DB.creditBanks=[];DB.assets=[{bankName:'А',date:today(),amount:200,snapshotAt:Date.now()}];
      DB.expenses=[];DB.incomes=[];DB.deposits=[];DB.investments=[];DB.credits=[];DB.plannedEvents=[];
      DB.scenarios=['Первый','Второй','Третий'].map((name,i)=>({id:'s'+i,name,updatedAt:10,rules:[{type:'buy',start:today(),amount:30,on:true,freq:'once',term:1}]}));
      showPage('whatif');
      const q=s=>document.querySelector(s), cash=()=>wiChart.data.datasets[0].data[0];
      const out=[cash()===200,!q('#wi-reset'),wiChart.data.datasets.length===1,q('#wi-controls').hidden];
      q('#wi-balance button').click();q('#cal-cash').value='123,45';saveCalSettings();
      out.push(cash()===123.45,!!q('#wi-reset'));
      q('#wi-reset').click();_confirmAnswer(false);await Promise.resolve();
      out.push(cash()===123.45);
      q('#wi-reset').click();_confirmAnswer(true);await Promise.resolve();
      out.push(cash()===200,!q('#wi-reset'),uiGet('calFix')==='null');
      q('.wi-saved button').click();
      out.push(wiSaved.name==='Первый',wiChart.data.datasets[1].data[0]===170);
      showPage('day');showPage('whatif');
      out.push(!wiSaved,wiChart.data.datasets.length===1,cash()===200);
      uiSet('calDaily','1');uiSet('calRate','25');wiRefresh();
      q('#wi-balance .wi-link').click();_confirmAnswer(true);await Promise.resolve();
      out.push(uiGet('calRate')==='');
      uiSet('calDaily','0');wiRefresh();
      return out;
    });
    eq(checks.every(Boolean),true,'проверки '+checks.join());
  });
  check('Удаление из списка и всех сразу с подтверждением и защитой от старой копии',async p=>{
    const out=await p.evaluate(async()=>{
      const q=s=>document.querySelector(s), old=structuredClone(DB.scenarios);
      const before=JSON.stringify([DB.incomes,DB.expenses,DB.assets,DB.plannedEvents,localStorage.getItem('voidForecastHistory')]);
      await wiOpen('s0');
      q('.wi-saved[data-id="s1"] .wi-danger').click();_confirmAnswer(true);await Promise.resolve();
      const ok=[wiSaved.id==='s0',wiLibrary().length===2,DB.scenarios[1]._deleted];
      q('#wi-delete-all').click();_confirmAnswer(false);await Promise.resolve();
      ok.push(wiLibrary().length===2,!!q('#wi-delete-all'));
      q('#wi-delete-all').click();_confirmAnswer(true);await Promise.resolve();
      const saved=JSON.parse(localStorage.budgetDB_v2);
      ok.push(saved.scenarios.length===3,saved.scenarios.every(s=>s._deleted && s.updatedAt>10 && !s.rules),
        !q('#wi-delete-all'),!q('.wi-saved'),!wiSaved,!wiRules.length,!wiSelected.length,wiChart.data.datasets.length===1,
        before===JSON.stringify([DB.incomes,DB.expenses,DB.assets,DB.plannedEvents,localStorage.getItem('voidForecastHistory')]));
      mergePullData({scenarios:old});ok.push(!wiLibrary().length);
      DB.assets=[];uiSet('calFix',JSON.stringify({date:'',delta:123}));wiRefresh();
      q('#wi-reset').click();_confirmAnswer(true);await Promise.resolve();
      ok.push(!q('#wi-reset'),!q('#wi-chart'),!!q('#wi-results .cal-warning'));
      return ok;
    });
    eq(out.every(Boolean),true,'удаление '+out.join());
  });
});

for(const width of [320,1280]) suite(width,'Доходы v1.121.0',()=>{
  check('поиск за всё время, фильтр, возврат к месяцу и правка строки',async p=>{
    const checks=await p.evaluate(()=>{
      DB.incomeTags=['Работа','Премия'];
      DB.incomes=[
        {id:'old',source:'Фирма',amount:10.15,date:'2025-11-01',tag:'Работа',comment:'Бонус'},
        {id:'now',source:'Фирма',amount:20,date:'2025-12-01',tag:'Премия',invId:'missing'},
        {id:'other',source:'Возврат',amount:5,date:'2025-12-02'},
        {id:'gone',source:'Фирма',date:'2025-12-03',tag:'Работа',_deleted:true,amount:0}
      ];
      DB.expenses=[{date:'2025-12-01',amount:30.15,cat:0}];
      showPage('income');
      onIncomeMonthChange('2025-12');
      const q=s=>document.querySelector(s), rows=()=>document.querySelectorAll('#income-list button').length;
      const result=[q('#income-filters').hidden,rows()===2,q('#income-balance').textContent===fmt(-5.15),
        q('.income-row').offsetHeight<=56,document.documentElement.scrollWidth<=innerWidth];
      q('#income-find').click();
      q('#income-search').value='бонус';
      q('#income-search').dispatchEvent(new Event('input'));
      renderIncome();
      result.push(rows()===1,q('.income-found strong').textContent===fmt(10.15));
      q('#income-tag-filter button:last-child').click();
      result.push(rows()===0);
      q('#income-find').click();
      result.push(rows()===2,q('#income-filters').hidden);
      q('#income-list button:last-child').click();
      q('#inc-source').value='Возврат';
      q('#inc-source').dispatchEvent(new Event('input'));
      saveIncome();
      result.push(DB.incomes[1].tag==='Премия',DB.incomes[1].invId==='missing');
      return result;
    });
    eq(checks.every(Boolean),true,JSON.stringify(checks));
  });
  check('автотег учитывает дату, удаление и ручной выбор',async p=>{
    const checks=await p.evaluate(()=>{
      const input=document.getElementById('inc-source');
      const type=value=>{input.value=value;input.dispatchEvent(new Event('input'));return _selectedIncomeTag};
      document.querySelector('.income-add button').click();
      const result=[document.getElementById('inc-date').value==='2025-12-01',
        type('  ФИРМА ')==='Работа',type('Возврат')===null,type('Фирма')==='Работа'];
      document.querySelector('#inc-tag-chips button:last-child').click();
      result.push(type('Фирма ')==='Премия');
      document.querySelector('#inc-tag-chips button').click();
      result.push(type('Фирма')===null);
      closeModal('modal-income');
      openAddIncome({source:'Возврат',tag:'Работа'});
      result.push(type('Возврат')==='Работа');
      return result;
    });
    eq(checks.every(Boolean),true,JSON.stringify(checks));
  });
});

for(const width of [320,1280]) suite(width,'Бюджет v1.120.0',()=>{
  check('порядок групп, итоги, перерасход до копейки и смена цвета',async p=>{
    const checks=await p.evaluate(()=>{
      DB.categories=['А','Б','В'];
      DB.catIds=['a','b','c'];
      DB.catColors={a:CAT_COLORS[0],b:CAT_COLORS[1],c:CAT_COLORS[0]};
      DB.limits={[monthKey(currentMonth.y,currentMonth.m)]:{a:100,b:10,c:20}};
      DB.expenses=[{id:'one',date:today(),cat:0,catId:'a',amount:130.01}];
      showPage('budget');
      const q=sel=>document.querySelector(sel);
      const group=q('.budget-group-head');
      const ok=[[...document.querySelectorAll('.cat-name')].map(e=>e.textContent).join()==='А,Б,В',
        group.textContent.includes(fmt(130.01)) && group.textContent.includes(fmt(120)),
        q('.cat-row.over .cat-spent').textContent===fmt(-30.01),
        q('#sum-left.over').textContent===fmt(0.01),q('#budget-label').textContent.includes('Перерасход'),
        q('.cat-nums').getBoundingClientRect().top>=q('.cat-row .progress').getBoundingClientRect().bottom,
        document.documentElement.scrollWidth<=innerWidth];
      const input=group.querySelector('input');
      const dot=getComputedStyle(q('.cat-top'),'::before');
      ok.push(dot.width===dot.height && dot.width==='10px' && dot.borderRadius==='50%',
        input.offsetWidth===36 && input.offsetHeight===36 && getComputedStyle(input).borderRadius==='50%');
      input.value=CAT_COLORS[2]; input.dispatchEvent(new Event('change'));
      ok.push(getCatColor(0)===getCatColor(2),q('.budget-group-head input').value===CAT_COLORS[2].toLowerCase());
      return ok;
    });
    checks.forEach((v,i)=>eq(v,true,'категории '+i));
  });
  check('инструменты, дата зарплаты, исключение платежа и сохранность данных',async p=>{
    const checks=await p.evaluate(()=>{
      const el=id=>document.getElementById(id);
      const day=today(), next=_calAddDays(day,1), end=_calAddDays(day,2);
      DB.plannedEvents=[]; DB.credits=[]; DB.deposits=[];
      DB.incomes=[{id:'inc',date:end,source:'Зарплата',amount:1000}];
      DB.expenses=[next,end].map((date,i)=>({id:'pay'+i,date,cat:0,catId:'a',amount:10.01}));
      showPage('budget');
      const tools=el('budget-tools'),buttons=tools.querySelectorAll('button');
      const ok=[!tools.open,buttons.length===3];
      tools.querySelector('summary').click();
      buttons[0].click(); ok.push(currentPage==='calendar',!!document.querySelector('#calendar-tools [onclick*="whatif"]'));
      el('calendar-back').click();
      const before=JSON.stringify(DB);
      buttons[1].click();
      el('payday-plan').value=end; setPaydayPlan();
      el('payday-cash').value='100,02'; renderPaydayTotal();
      const result=()=>el('payday-result').textContent;
      ok.push(el('payday-date').value===end,document.querySelectorAll('.payday-row').length===1,
        result().includes(fmt(90.01)),result().includes(fmt(45)+' в день'));
      document.querySelector('.payday-row input').click();
      ok.push(result().includes(fmt(50.01)),before===JSON.stringify(DB));
      closeModal('modal-payday');
      buttons[2].click(); ok.push(el('modal-purchase-price').classList.contains('open'));
      return ok;
    });
    checks.forEach((v,i)=>eq(v,true,'инструменты '+i));
  });
});

suite(390,'Быстрые действия дня',()=>{
  check('Тень и переход к сценариям',async p=>{
    await p.evaluate(()=>showPage('day'));
    eq(await cssOf(p,'#quick-entry','boxShadow'),'none','без ореола');
    eq(await p.evaluate(()=>!!document.querySelector('#day-tools,#page-day [onclick*="openPayday"]')),false,'на Дне нет инструментов');
    await p.click('#nav-budget');
    await p.click('#budget-calendar');
    await p.click('.cal-tools button:first-child');
    eq(await p.evaluate(()=>currentPage),'whatif','сценарии');
    await p.click('#wi-new');
    await p.type('#wi-name','Поездка');
    await p.click('#wi-controls .wi-link');
    await p.type('#wi-form [name=amount]','123');
    await p.click('#wi-form [type=submit]');
    await p.click('.wi-actions .primary');
    eq(await p.$eval('.wi-saved strong',el=>el.textContent),'Открыт','выбор');
    eq(await p.$eval('#wi-status',el=>el.textContent),'Открыт «Поездка» · Сохранено','сохранение');
    await p.click('.wi-rule:not(.wi-saved) input');
    eq(await p.$eval('#wi-status',el=>el.textContent),'Открыт «Поездка» · Не сохранено','правки');
    eq(await p.$eval('.wi-table span',el=>el.textContent),'Без изменений','подпись');
    await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
    eq(await p.evaluate(()=>document.querySelector('#wi-results details:last-child').getBoundingClientRect().bottom<=document.querySelector('nav.nav').getBoundingClientRect().top),true,'пояснение выше меню');
  });
});

suite(390, 'годовой отчёт на мобиле не изменился', () => {
  check('прямой вход из аналитики, сайдбарной кнопки нет, один столбец', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    eq(await isVisible(p, '#nav-report'), false, 'кнопка «Отчёт» в навбаре');
    await p.click('#stats-report');
    eq(await isVisible(p, '#page-report .dt-hide'), true, 'кнопка «назад» в шапке отчёта');
    eq(await p.evaluate(() => document.getElementById('nav-stats').classList.contains('active')), true,
       'подсветка «Аналитики» при открытом отчёте');
    eq(await cssOf(p, '#report-body', 'gridTemplateColumns'), 'none', 'сетка тела отчёта');
    const cols = (await cssOf(p, '#rep-summary', 'gridTemplateColumns')).trim().split(/\s+/);
    eq(cols.length, 2, 'колонок в сводке отчёта (' + cols.join(' ') + ')');
    const a = await rect(p, '#rep-col-a');
    const b = await rect(p, '#rep-col-b');
    if (b.y <= a.y) throw new Error('колонки встали рядом на мобиле');
  });
});

suite(390, 'бейдж проверки данных не лезет под чип синхронизации', () => {
  check('бейдж стоит за заголовком и не пересекается с #sync-widget', async p => {
    await p.evaluate(() => {
      window.showPage('assets', document.getElementById('nav-assets'));
      document.getElementById('assets-audit-badge').style.display = 'inline-flex';
      document.getElementById('assets-audit-badge-n').textContent = '3';
      document.getElementById('sync-widget').style.display = 'flex';
    });
    const r = await p.evaluate(() => {
      const a = document.getElementById('assets-audit-badge').getBoundingClientRect();
      const s = document.getElementById('sync-widget').getBoundingClientRect();
      const h = document.querySelector('#page-assets > .hdr h1').getBoundingClientRect();
      document.getElementById('assets-audit-badge').style.display = 'none';
      document.getElementById('sync-widget').style.display = 'none';
      return { overlap: a.right > s.left && a.left < s.right && a.bottom > s.top && a.top < s.bottom,
               afterTitle: a.left >= h.right && a.left - h.right < 20, a: [a.left, a.right], s: [s.left, s.right] };
    });
    eq(r.overlap, false, 'бейдж ' + r.a.join('–') + ' и чип ' + r.s.join('–') + ' не пересекаются');
    eq(r.afterTitle, true, 'бейдж сразу за заголовком');
  });
});

// «День за днём»: на широком экране ось подписывает каждый день, тултип
// ловится наведением в любую точку (mode:'index'), а не попаданием в
// невидимую точку линии — при pointRadius 0 дефолтный nearest+intersect молчит.
suite(1600, '«День за днём» на десктопе', () => {
  check('ось подписывает каждый день', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    eq(await isVisible(p,'#chartDayCompare'),true,'линейный график сразу виден');
    eq(await p.$('#cw-daycompare .stat-bars'),null,'без столбцов');
    await p.waitForFunction(()=>charts.dayCompare.width>0);
    const got = await p.evaluate(() => ({
      ticks: charts.dayCompare.scales.x.ticks.length,
      labels: charts.dayCompare.data.labels.length,
      autoSkip: charts.dayCompare.options.scales.x.ticks.autoSkip,
    }));
    eq(got.autoSkip, false, 'autoSkip оси дней');
    eq(got.ticks, got.labels, 'подписей на оси против числа дней');
  });
  check('наведение показывает суммы всех линий за день', async p => {
    const box = await rect(p, '#chartDayCompare');
    await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await new Promise(r => setTimeout(r, 120));
    const tt = await p.evaluate(() => {
      const t = charts.dayCompare.tooltip;
      return { n: t.getActiveElements().length, title: (t.title || []).join(''), body: (t.body || []).map(b => b.lines.join('')) };
    });
    if (tt.n < 2) throw new Error('тултип поднял ' + tt.n + ' линий — режим index не работает');
    if (!/[0-9]/.test(tt.title)) throw new Error('в заголовке тултипа нет дня: «' + tt.title + '»');
    if (!tt.body.some(l => /₽/.test(l))) throw new Error('в тултипе нет сумм: ' + JSON.stringify(tt.body));
  });
});

suite(390, 'ось «День за днём» на мобиле не изменилась', () => {
  check('подписи прорежены autoSkip', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    const got = await p.evaluate(() => ({
      ticks: charts.dayCompare.scales.x.ticks.length,
      labels: charts.dayCompare.data.labels.length,
      autoSkip: charts.dayCompare.options.scales.x.ticks.autoSkip,
    }));
    eq(await isVisible(p,'#chartDayCompare'),true,'график открыт на телефоне');
    eq(await p.$('#cw-daycompare .stat-bars'),null,'без столбцов на телефоне');
    await p.click('#daily-fold summary');
    eq(await p.$eval('#daily-fold',el=>el.open),false,'график можно свернуть');
    eq(got.autoSkip, true, 'autoSkip оси дней');
    if (got.labels > 10 && got.ticks > 10)
      throw new Error('подписей ' + got.ticks + ' при ' + got.labels + ' днях — ось не прорежена');
  });
});

suite(390, '«День за днём» — состав трат', () => {
  check('три режима фильтруют текущий месяц и подсвечивают свою кнопку', async p => {
    const got = await p.evaluate(() => {
      const saved = { exps: DB.expenses, mode: localStorage.getItem('dayExpenseMode') };
      const n = new Date(), y = n.getFullYear(), m = n.getMonth(), date = today();
      DB.expenses = [
        { id: 'dm1', date, cat: 0, catId: 'cat0001', amount: 1000 },
        { id: 'dm2', date, cat: 0, catId: 'cat0001', amount: 2000, oneoff: true },
        { id: 'dm3', date, cat: 3, catId: 'cat0004', amount: 400 },
        { id: 'dm4', date, cat: 3, catId: 'cat0004', amount: 300, oneoff: true },
      ];
      const out = [];
      try {
        window.showPage('stats', document.getElementById('nav-stats'));
        for (const mode of ['all', 'noOneoff', 'daily']) {
          setDayExpenseMode(mode);
          const ds = charts.dayCompare.data.datasets.find(d => d.label === SHORT_MONTHS[m]);
          out.push({ mode,
            filtered: _dayExps(getMonthExpenses(y, m)).reduce((s, e) => s + e.amount, 0),
            point: ds.data[ds.data.length - 1], stored: uiGet('dayExpenseMode'),
            pressed: ['dsm-all', 'dsm-daily', 'dsm-nooneoff'].map(id => document.getElementById(id).getAttribute('aria-pressed')) });
        }
      } finally {
        DB.expenses = saved.exps;
        if (saved.mode === null) localStorage.removeItem('dayExpenseMode');
        else localStorage.setItem('dayExpenseMode', saved.mode);
      }
      return out;
    });
    const expected = { all: 3700, noOneoff: 1400, daily: 400 };
    for (const r of got) {
      eq(r.filtered, expected[r.mode], `фильтр ${r.mode}`);
      eq(r.point, expected[r.mode], `последняя точка текущего месяца, ${r.mode}`);
      eq(r.stored, r.mode, `сохранённый режим ${r.mode}`);
      const active = { all: 0, daily: 1, noOneoff: 2 }[r.mode];
      r.pressed.forEach((v, i) => eq(v, i === active ? 'true' : 'false', `aria-pressed ${r.mode}, кнопка ${i}`));
    }
  });

  check('прошлый месяц и среднее за 3 месяца используют тот же фильтр', async p => {
    const got = await p.evaluate(() => {
      const saved = DB.expenses;
      const n = new Date(), y = n.getFullYear(), m = n.getMonth();
      const py = m ? y : y - 1, pm = m ? m - 1 : 11;
      const mk = (yy, mm) => monthKey(yy, mm) + '-01';
      const rows = date => [
        { id: 'a' + date, date, cat: 0, catId: 'cat0001', amount: 1000 },
        { id: 'b' + date, date, cat: 0, catId: 'cat0001', amount: 2000, oneoff: true },
        { id: 'c' + date, date, cat: 3, catId: 'cat0004', amount: 400 },
        { id: 'd' + date, date, cat: 3, catId: 'cat0004', amount: 300, oneoff: true },
      ];
      DB.expenses = [...rows(mk(y, m)), ...rows(mk(py, pm))];
      const out = [];
      try {
        window.showPage('stats', document.getElementById('nav-stats'));
        setDayCompareMode('full'); setDayAvgMonths(3);
        for (const mode of ['all', 'noOneoff', 'daily']) {
          setDayExpenseMode(mode);
          const prev = charts.dayCompare.data.datasets.find(d => d.label === SHORT_MONTHS[pm]).data;
          const avg = charts.dayCompare.data.datasets.find(d => d.label === 'Среднее 3м').data;
          const last = arr => [...arr].reverse().find(v => v !== null);
          out.push({ mode, prev: last(prev), avg: last(avg) });
        }
      } finally { DB.expenses = saved; }
      return out;
    });
    const expected = { all: 3700, noOneoff: 1400, daily: 400 };
    for (const r of got) {
      eq(r.prev, expected[r.mode], `последняя видимая точка прошлого месяца, ${r.mode}`);
      eq(r.avg, expected[r.mode], `последняя видимая точка среднего, ${r.mode}`);
    }
  });

  check('локальный режим мигрирует из dayInclSpecial и нормализуется', async p => {
    const got = await p.evaluate(() => {
      const saved = { mode: localStorage.getItem('dayExpenseMode'), old: localStorage.getItem('dayInclSpecial') };
      const out = [];
      try {
        localStorage.setItem('dayExpenseMode', 'noOneoff');
        out.push(_initialDayExpenseMode());
        localStorage.removeItem('dayExpenseMode');
        localStorage.setItem('dayInclSpecial', '0'); out.push(_initialDayExpenseMode());
        localStorage.setItem('dayInclSpecial', '1'); out.push(_initialDayExpenseMode());
        localStorage.setItem('dayExpenseMode', 'unknown'); out.push(_initialDayExpenseMode());
      } finally {
        for (const [key, val] of [['dayExpenseMode', saved.mode], ['dayInclSpecial', saved.old]]) {
          if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, val);
        }
      }
      return out;
    });
    eq(got.join(','), 'noOneoff,daily,all,all', 'миграция и fallback локального режима');
  });

  check('без разовых: отдельный ряд будущих трат, резерв и полный итог сохранены', async p => {
    const got = await p.evaluate(() => {
      const n = new Date(), y = n.getFullYear(), m = n.getMonth(), cD = n.getDate();
      const days = new Date(y, m + 1, 0).getDate();
      if (cD >= days) return null;
      const saved = { exps: DB.expenses, oblig: DB.catOblig };
      const tomorrow = monthKey(y, m) + '-' + String(cD + 1).padStart(2, '0');
      DB.expenses = [
        { id: 'f0', date: today(), cat: 3, catId: 'cat0004', amount: 50 },
        { id: 'f1', date: tomorrow, cat: 0, catId: 'cat0001', amount: 100 },
        { id: 'f2', date: tomorrow, cat: 3, catId: 'cat0004', amount: 400 },
        { id: 'f3', date: tomorrow, cat: 3, catId: 'cat0004', amount: 200, oneoff: true },
      ];
      DB.catOblig = { ...DB.catOblig, cat0006: true };
      for (const k of [1, 2]) {
        const d = new Date(y, m - k, 1);
        DB.expenses.push({ id: 'fh' + k, date: monthKey(d.getFullYear(), d.getMonth()) + '-01',
          cat: 5, catId: 'cat0006', amount: 1000 });
      }
      try {
        window.showPage('stats', document.getElementById('nav-stats'));
        setDayCompareMode('full'); setDayExpenseMode('all');
        const before = _monthForecast(y, m).total;
        setDayExpenseMode('noOneoff');
        const fc = _monthForecast(y, m);
        const proj = charts.dayCompare.data.datasets.find(d => d.label === 'Прогноз').data;
        return { before, after: fc.total, reserve: fc.specRemain,
          all: fc.futLine[days - 1], regular: fc.futLineReg[days - 1], noOneoff: fc.futLineNoOneoff[days - 1],
          drawn: proj[days - 1], expected: Math.round(550 + fc.pace * (days - cD) + fc.specLine[days - 1]) };
      } finally { DB.expenses = saved.exps; DB.catOblig = saved.oblig; }
    });
    if (got === null) return;
    eq(got.all, 700, 'futLine');
    eq(got.regular, 400, 'futLineReg');
    eq(got.noOneoff, 500, 'futLineNoOneoff');
    eq(got.drawn, got.expected, 'прогноз без разовых включает 500 и резерв обязательных');
    eq(got.reserve > 0, true, 'контрольный резерв обязательных ненулевой');
    eq(got.after, got.before, 'fc.total до и после переключения режима');
  });
});

suite(1000, 'оболочка 1000', () => {
  check('сайдбар схлопнут в рельс 64 px', async p => {
    near((await rect(p, 'nav.nav')).width, 64, 'ширина рельса');
    eq(await isVisible(p, '#nav-day .nav-lbl'), false, 'видимость подписи');
  });
  check('затемнение инспектора начинается после рельса', async p => {
    await p.evaluate(() => window.openAddExpense());
    const ov = await rect(p, '#modal-expense');
    near(ov.x, 64, 'левый край подложки');
    near(ov.width, 1000 - 64, 'ширина подложки');
    await p.evaluate(() => window.closeModal('modal-expense'));
  });
});

// Колонка была единственным навигатором месяца, поэтому тянула за собой день
// и доходы. Колонки нет — проводки быть не должно нигде, ни на телефоне, ни на ПК.
suite(1280, 'месяц вкладок независим и на десктопе', () => {
  check('changeMonth не трогает день и доходы', async p => {
    const before = await p.evaluate(() => ({ day: currentDay, inc: JSON.stringify(currentIncomeMonth) }));
    await p.evaluate(() => window.changeMonth(-1));
    const after = await p.evaluate(() => ({ day: currentDay, inc: JSON.stringify(currentIncomeMonth) }));
    eq(after.day, before.day, 'currentDay после changeMonth');
    eq(after.inc, before.inc, 'currentIncomeMonth после changeMonth');
    await p.evaluate(() => window.changeMonth(1));
  });
});

suite(390, 'месяц на мобиле независим', () => {
  check('changeMonth не трогает день и доходы', async p => {
    const before = await p.evaluate(() => ({ day: currentDay, inc: JSON.stringify(currentIncomeMonth) }));
    await p.evaluate(() => window.changeMonth(-1));
    const after = await p.evaluate(() => ({ day: currentDay, inc: JSON.stringify(currentIncomeMonth) }));
    eq(after.day, before.day, 'currentDay после changeMonth');
    eq(after.inc, before.inc, 'currentIncomeMonth после changeMonth');
  });
});

suite(1280, 'инспектор 1280', () => {
  check('затемнение не накрывает сайдбар', async p => {
    await p.evaluate(() => window.openAddExpense());
    const ov = await rect(p, '#modal-expense');
    near(ov.x, 208, 'левый край подложки');
    near(ov.width, 1280 - 208, 'ширина подложки');
    const nav = await rect(p, 'nav.nav');
    if (ov.x < nav.x + nav.width - 0.5) throw new Error('подложка заходит на сайдбар');
    await p.evaluate(() => window.closeModal('modal-expense'));
  });
});

suite(1600, 'инспектор 1600', () => {
  check('панель записи встаёт третьей колонкой', async p => {
    // «Аналитика»: вкладка выше вьюпорта, иначе прокручивать нечего и
    // липкость панели не проверить (см. проверку сайдбара).
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>document.querySelectorAll('#stats-panels details').forEach(el=>el.open=true));
    await p.evaluate(() => window.openAddExpense());
    const ins = await rect(p, '#modal-expense .sheet');
    near(ins.width, 380, 'ширина инспектора');
    near(ins.x, 1220, 'левый край инспектора', 2); // 1600 − 380
    near(ins.height, 900, 'высота инспектора');
    eq(await p.evaluate(() => document.body.classList.contains('insp-open')), true, 'класс insp-open');
    // Геометрия при нулевом скролле ничего не говорит о липкости панели:
    // инлайновый position:relative на .sheet глушил sticky, и панель уезжала
    // вместе со страницей — при scrollY=0 это невидимо.
    // После удаления графика точности в обзоре осталось около 340 px прокрутки.
    const sy = await scrollDown(p, 250);
    const ins2 = await rect(p, '#modal-expense .sheet');
    near(ins2.y, 0, `верх инспектора после прокрутки на ${sy}`, 1);
    near(ins2.x, 1220, 'левый край инспектора после прокрутки', 2);
    await resetScroll(p);
  });
  check('рабочая область не перекрыта', async p => {
    // Именно активная вкладка: у скрытой .page display:none и нулевая
    // геометрия, сравнение прошло бы вхолостую.
    const page = await rect(p, '#page-stats');
    if (!page || page.width === 0) throw new Error('активная вкладка не «Аналитика»');
    const ins = await rect(p, '#modal-expense .sheet');
    if (page.x + page.width > ins.x + 1)
      throw new Error(`страница заходит под инспектор: ${page.x + page.width} > ${ins.x}`);
  });
  check('Сводка не накрывает инспектор и остаётся у края контента', async p => {
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    const page = await rect(p, '#page-budget');
    const summary = await rect(p, '#budget-summary');
    near(page.width, 1012, 'ширина контента рядом с инспектором');
    near(summary.x + summary.width, page.x + page.width - 16, 'правая граница сводки');
  });
  check('Escape закрывает', async p => {
    await p.keyboard.press('Escape');
    eq(await isVisible(p, '#modal-expense'), false, 'видимость модалки');
    eq(await p.evaluate(() => document.body.classList.contains('insp-open')), false, 'класс insp-open');
  });
  check('клик по подложке снимает insp-open и третью колонку', async p => {
    await p.evaluate(() => window.openAddExpense());
    eq(await p.evaluate(() => document.body.classList.contains('insp-open')), true, 'insp-open после открытия');
    // Кликаем событием, а не координатами: при insp-open панель занимает всю
    // третью колонку, и свободной подложки под курсором может не быть.
    // target === сам оверлей — ровно то, на что реагирует обработчик подложки.
    await p.evaluate(() => document.getElementById('modal-expense')
      .dispatchEvent(new MouseEvent('click', { bubbles: true })));
    eq(await isVisible(p, '#modal-expense'), false, 'видимость модалки');
    eq(await p.evaluate(() => document.body.classList.contains('insp-open')), false, 'класс insp-open');
    const cols = (await cssOf(p, 'body', 'gridTemplateColumns')).trim().split(/\s+/);
    eq(cols.length, 2, `число колонок грида (${cols.join(' ')})`);
  });
  check('менеджер открывается диалогом по центру, а не панелью', async p => {
    await p.evaluate(() => window.openCatManager());
    const r = await rect(p, '#modal-cats .sheet');
    if (r.width > 560) throw new Error(`ширина диалога ${r.width}`);
    const cx = r.x + r.width / 2;
    near(cx, 800, 'центр диалога', 4);
    // Ширина ≤560 и горизонтальный центр ≈800 выполняются и на мобильной
    // шторке (align-items:flex-end;justify-content:center + max-width:430px)
    // без единого десктопного правила — они не отличают диалог от шторки.
    // Единственная реальная разница — по вертикали: шторка прижата к низу,
    // диалог центрирован по высоте вьюпорта (900).
    const cy = r.y + r.height / 2;
    near(cy, 450, 'вертикальный центр диалога', 8); // высота вьюпорта харнесса — 900
    if (r.y < 20) throw new Error(`диалог прижат к верху: y=${r.y}`);
    eq(await p.evaluate(() => document.body.classList.contains('insp-open')), false, 'insp-open для диалога');
    await p.keyboard.press('Escape');
  });
});

suite(390, 'модалки на мобиле — шторки', () => {
  check('шторка снизу во всю ширину', async p => {
    await p.evaluate(() => window.openAddExpense());
    const r = await rect(p, '#modal-expense .sheet');
    near(r.width, 390, 'ширина шторки');
    if (r.y + r.height < 800) throw new Error(`шторка не прижата книзу: низ ${r.y + r.height}`);
    await p.evaluate(() => window.closeModal('modal-expense'));
  });
});

// «Всего активов» в другой валюте (v1.56.0): одна строка под итогом, курс ЦБ,
// кэш в localStorage. Сеть в харнессе недетерминирована, поэтому fetch
// глушится, а курс подкладывается в кэш — проверяем поведение, не API.
const FX_CACHE = JSON.stringify({ date: '2026-08-21', fetchedAt: 1, rates: { USD: 83.355, EUR: 96.7335, CNY: 12.4057 } });
// Валюта итога переключалась тапом по самой строке: USD → EUR → CNY → скрыть,
// и «скрыть» было тупиком — вернуться можно было только из консоли. Заменено
// сегмент-переключателем ₽ $ € ¥ (v1.58.0): выключенное состояние видимо и
// обратимо, а сам переключатель существует, даже когда пересчёта нет.
suite(390, 'Активы — сравнение снимков', () => {
  check('месяц, предыдущий снимок, год и пропуск даты', async p => {
    const got=await p.evaluate(()=>{
      DB.banks=['А']; DB.creditBanks=[]; DB.credits=[]; DB.deposits=[]; DB.investments=[];
      DB.assets=[['2023-03-16',0],['2024-02-13',100],['2024-02-17',200],['2024-03-16',125.25]]
        .map(([date,amount])=>({bankName:'А',date,amount}));
      DB.assets.push({bankName:'А',date:'2024-02-16',amount:250,_deleted:true});
      localStorage.setItem('assetsChartScale','year');
      showPage('assets',document.getElementById('nav-assets'));
      const el=id=>document.getElementById(id);
      const change=()=>el('asset-change').textContent;
      const month=change();
      el('ap-prev').click();
      const prev=change();
      el('ap-year').click();
      renderAssets();
      const year=change();
      const history=el('assets-history-wrap');
      const closed=!history.open && !history.hidden;
      history.querySelector('summary').click();
      const visible=el('assets-history-table').offsetHeight>0;
      const credit=el('credits-sec-hdr').hidden && el('credit-actions').querySelector('button').offsetWidth>0;
      const fx=el('total-fx');
      window.fetch=()=>Promise.reject(new Error('offline'));
      const hidden=!fx.offsetWidth;
      el('total-val').click();
      const open=!!fx.offsetWidth;
      el('total-val').click();
      return {month,prev,year,closed,visible,credit,fx:hidden && open && !fx.offsetWidth};
    });
    eq(got.month.includes('13 фев 2024') && got.month.includes('+25,25₽ · +25,25%'),true,got.month);
    eq(got.prev.includes('17 фев 2024') && got.prev.includes('-74,75₽'),true,got.prev);
    eq(got.year.includes('16 мар 2023') && got.year.includes('+125,25₽') && !got.year.includes('%'),true,got.year);
    eq(got.closed && got.visible && got.credit && got.fx,true,JSON.stringify(got));
  });
  check('конец месяца, високосный год и отсутствие базы', async p => {
    const result=await p.evaluate(()=>{
      DB.assets=['2023-02-28','2024-02-29','2024-03-31'].map((date,i)=>({bankName:'А',date,amount:100+i}));
      renderAssets();
      setAssetPeriod('month');
      const change=()=>document.getElementById('asset-change').textContent;
      const month=change();
      DB.assets.pop(); renderAssets(); setAssetPeriod('year');
      const year=change();
      DB.assets.shift(); renderAssets();
      return [month,year,change()];
    });
    eq(result[0].includes('29 фев 2024') && result[1].includes('28 фев 2023'),true,result.join('|'));
    eq(result[2],'Нет снимка для сравнения','один снимок');
  });
});

suite(390, 'активы в другой валюте', () => {
  const openAssets = (p, fx) => p.evaluate((f, cur) => {
    if (f) localStorage.setItem('fxRates', f); else localStorage.removeItem('fxRates');
    if (cur === null) localStorage.removeItem('assetsFxCur'); else localStorage.setItem('assetsFxCur', cur);
    window.fetch = () => Promise.reject(new Error('offline'));
    window.showPage('assets', document.getElementById('nav-assets'));
    const btn=document.getElementById('total-val');
    if(btn.getAttribute('aria-expanded')==='false') btn.click();
  }, fx, null);
  const txt = p => p.evaluate(() => document.getElementById('total-fx-txt').textContent);
  const active = p => p.evaluate(() => ['RUB', 'USD', 'EUR', 'CNY']
    .filter(c => document.getElementById('fxc-' + c).style.fontWeight === '600').join(','));
  const tap = (p, c) => p.evaluate(cur => document.getElementById('fxc-' + cur).click(), c);

  check('с кэшированным курсом строка видна и считает по курсу', async p => {
    await openAssets(p, FX_CACHE);
    eq(await isVisible(p, '#total-fx'), true, 'видимость блока валюты');
    const t = await txt(p);
    // фикстура: 420000 + 310000 = 730000 ₽ / 83.355 = 8757.7 → 8 758 $
    if (!/8[\s ]758/.test(t) || !/\$/.test(t)) throw new Error('текст строки: «' + t + '»');
    if (!/83,36/.test(t) || !/21\.08/.test(t)) throw new Error('нет курса/даты в строке: «' + t + '»');
  });

  check('переключатель — четыре ячейки, выбранная подсвечена', async p => {
    await openAssets(p, FX_CACHE);
    const cells = await p.evaluate(() => [...document.querySelectorAll('#total-fx-seg > button')]
      .map(s => s.textContent.trim()));
    eq(cells.join(''), '₽$€¥', 'состав переключателя');
    eq(await active(p), 'USD', 'подсвеченная валюта по умолчанию');
  });

  check('выбор ₽ гасит пересчёт, но переключатель остаётся на экране', async p => {
    await openAssets(p, FX_CACHE);
    await tap(p, 'RUB');
    eq(await txt(p), '', 'текст пересчёта после выбора ₽');
    eq(await active(p), 'RUB', 'подсветка после выбора ₽');
    eq(await isVisible(p, '#total-fx-seg'), true, 'переключатель виден в рублёвом режиме');
    // Тупик прошлой версии: из скрытого состояния не было пути назад
    await tap(p, 'USD');
    if (!/\$/.test(await txt(p))) throw new Error('возврат к доллару не сработал: «' + await txt(p) + '»');
  });

  check('выбор валюты меняет и сумму, и подсветку, и переживает перерисовку', async p => {
    await openAssets(p, FX_CACHE);
    await tap(p, 'EUR');
    // 730000 / 96.7335 = 7546.8 → 7 547 €
    if (!/7[\s ]547/.test(await txt(p)) || !/€/.test(await txt(p)))
      throw new Error('после выбора евро: «' + await txt(p) + '»');
    eq(await active(p), 'EUR', 'подсветка после выбора евро');
    eq(await p.evaluate(() => localStorage.getItem('assetsFxCur')), 'EUR', 'выбор сохранён device-locally');
    await p.evaluate(() => window.renderAssets());
    eq(await active(p), 'EUR', 'подсветка после перерисовки вкладки');
  });

  check('без курса переключатель на месте, вместо суммы — «курс недоступен»', async p => {
    await openAssets(p, null);
    await new Promise(r => setTimeout(r, 100)); // даём отвергнуться обещанию fetch
    eq(await isVisible(p, '#total-fx-seg'), true, 'переключатель без курса');
    if (!/недоступен/.test(await txt(p))) throw new Error('текст без курса: «' + await txt(p) + '»');
    // Рублёвый режим ничего не пересчитывает — жаловаться не на что
    await tap(p, 'RUB');
    eq(await txt(p), '', 'текст в рублёвом режиме без курса');
  });
});

for(const width of [320,1280]) suite(width,'Быстрый ввод v1.119.0',()=>{
  check('Сетка, фокус, предпросмотр месяца и удалённая категория',async p=>{
    const before=await p.evaluate(()=>{
      showPage('day');
      DB.limits[today().slice(0,7)]={cat0006:20.01};
      return JSON.stringify(DB);
    });
    eq(await p.$eval('#qa-cat',btn=>{
      const style=getComputedStyle(btn);
      return Math.min(parseFloat(style.paddingLeft),parseFloat(style.paddingRight))>=10;
    }),true,'боковые отступы категории быстрого ввода');
    await p.click('#qa-cat');
    await p.click('#quick-cat-grid button:nth-child(6)');
    eq(await p.evaluate(()=>document.activeElement.id),'qa-amount','фокус суммы');
    await p.type('#qa-amount','20,02');
    eq(await p.$eval('#qa-limit',e=>e.textContent),'Остаток лимита 20,01₽ → -0,01₽','перерасход');
    eq(await p.evaluate(()=>JSON.stringify(DB)),before,'без записи');
    eq(await p.evaluate(()=>uiGet('quickCatId')),'cat0006','запомнен id');
    const result=await p.evaluate(()=>{
      DB.catIds.reverse(); DB.categories.reverse(); _reindexCats(); renderDay();
      const cat=quickCategory();
      DB.catIds.splice(cat,1); DB.categories.splice(cat,1); renderDay();
      const count=DB.expenses.length;
      document.getElementById('qa-save').click();
      return cat===1 && quickCategory()===-1 && DB.expenses.length===count && document.getElementById('qa-limit').hidden;
    });
    eq(result,true,'перестановка и удаление без подмены');
  });
  check('Крупный шаблон в выбранную дату с отменой',async p=>{
    await p.evaluate(()=>{
      DB.templates=[{id:'large',name:'Покупка',cat:1,catId:DB.catIds[1],amount:99999.99}];
      changeDay(-1);
    });
    await p.click('#template-chips button');
    eq(await p.evaluate(()=>{const e=DB.expenses.at(-1);return e.amount===99999.99 && e.date===currentDay}),true,'одно нажатие');
    await p.click('.toast-undo');
    eq(await p.evaluate(()=>DB.expenses.at(-1)._deleted),true,'мягкая отмена');
  });
});

suite(390, 'поиск по тратам на «Дне»', () => {
  check('лупа открывает поиск только на «Дне»', async p => {
    await p.evaluate(()=>showPage('day'));
    eq(await isVisible(p,'#exp-search'),false,'поиск скрыт');
    eq(await p.$('#page-stats #exp-search'),null,'убран из аналитики');
    await p.click('#day-find');
    eq(await isVisible(p,'#exp-search'),true,'поиск открыт');
  });
  check('сумма с пробелом и запятой вместе с категорией',async p=>{
    await p.type('#exp-search','5 000,00');
    await p.click('#expense-cat-filter button:first-child');
    eq(await p.$eval('#exp-search-result',el=>el.textContent.includes('Ничего не найдено')),true,'другая категория');
    await p.click('#expense-cat-filter button:nth-child(2)');
    eq(await p.$eval('#exp-search-result',el=>el.textContent.includes('Ашан')),true,'совпадение');
    await p.evaluate(()=>{_expCatFilter=null});
  });
  check('запрос находит записи и считает сумму', async p => {
    await p.evaluate(() => { const i = document.getElementById('exp-search'); i.value = 'ашан'; i.dispatchEvent(new Event('input')); });
    const t = await p.evaluate(() => document.getElementById('exp-search-result').textContent);
    // Счётчик — из своего span: в textContent карточки он склеивается с суммой («Найдено: 1» + «5 000₽»)
    const cnt = await p.evaluate(() => document.querySelector('#exp-search-result span').textContent);
    if (!/Найдено:\s*1$/.test(cnt)) throw new Error('счётчик: «' + cnt + '»');
    if (!/5[\s\u00a0]000/.test(t)) throw new Error('сумма: «' + t.slice(0, 120) + '»');
  });
  check('период ограничивает выдачу, разбивка по месяцам есть', async p => {
    // Подсыпаем трату четырёхмесячной давности с тем же комментарием
    await p.evaluate(() => {
      const d = new Date(); d.setMonth(d.getMonth() - 4);
      const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-10';
      DB.expenses.push({ id: 'eOld', date: ds, cat: 1, catId: 'cat0002', amount: 777, comment: 'Ашан старый', updatedAt: 1 });
    });
    const res = () => p.evaluate(() => document.querySelector('#exp-search-result span').textContent);
    await p.evaluate(() => window.setExpSearchPeriod(3));
    if (!/Найдено:\s*1\b/.test(await res())) throw new Error('период 3 мес не отсёк старую запись: «' + (await res()).slice(0, 120) + '»');
    await p.evaluate(() => window.setExpSearchPeriod('all'));
    const t = await res();
    if (!/Найдено:\s*2\b/.test(t)) throw new Error('период «всё» не вернул обе: «' + t.slice(0, 120) + '»');
    // Разбивка по месяцам: две разные суммы на двух разных месяцах
    const months = await p.evaluate(() => [...document.querySelectorAll('#exp-search-months span')].map(x => x.textContent));
    if (months.length < 2) throw new Error('разбивки по месяцам нет: ' + JSON.stringify(months));
    eq(await p.evaluate(() => localStorage.getItem('expSearchPeriod')), 'all', 'период сохранён device-locally');
  });
  check('тап по дате выдачи уводит на «День» в тот день', async p => {
    await p.evaluate(() => document.querySelector('#exp-search-result [data-date]').click());
    eq(await p.evaluate(() => currentPage), 'day', 'активная вкладка');
    const got = await p.evaluate(() => ({ cur: currentDay, active: document.getElementById('nav-day').classList.contains('active') }));
    if (!/-10$/.test(got.cur) && !/-\d\d$/.test(got.cur)) throw new Error('currentDay=' + got.cur);
    eq(got.active, true, 'подсветка вкладки «День»');
  });
});

// Доли в процентах (v1.74.0): один формат «#.#%» на все разбивки — до этого
// отчёт и сводка «Аналитики» округляли до целого, и близкие категории
// (6.4% и 5.6%) печатались одинаковыми «6%».
const PCT_RE = /^\d+\.\d%$/;
// Сюита идёт на демо-наборе: в FIXTURE нет групп (все категории разного
// цвета), и карточка «Расходы по группам» в отчёте просто не рисуется.
suite(1280, 'доли печатаются с одним знаком после запятой', () => {
  check('сводка «Аналитики»: карточки и «% от дохода»', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    const got = await p.evaluate(() => {
      const el = document.getElementById('stats-summary');
      return [...el.querySelectorAll('div,span')].map(x => x.childElementCount ? '' : x.textContent.trim())
        .filter(t => /%$/.test(t));
    });
    if (!got.length) throw new Error('процентов в сводке не найдено');
    const bad = got.filter(t => !PCT_RE.test(t));
    if (bad.length) throw new Error('не в формате #.#%: ' + bad.join(', '));
  });
  check('годовой отчёт: категории, группы, теги доходов', async p => {
    // В начале января в демо за новый год ещё нет зарплаты.
    await p.evaluate(()=>uiSet('reportYear','all'));
    await p.evaluate(() => window.showPage('report', document.getElementById('nav-report')));
    const got = await p.evaluate(() => {
      const cards = [...document.querySelectorAll('#report-body .chart-card')]
        .filter(c => /Расходы по (категориям|группам)|Доходы по тегам/.test(c.querySelector('.chart-title')?.textContent || ''));
      return cards.map(c => ({
        title: c.querySelector('.chart-title').textContent,
        // .rep-yoy — дельта к прошлому году (v1.83.0), не доля: у неё свой формат «+12%»
        pcts: [...c.querySelectorAll('span:not(.rep-yoy)')].map(x => x.textContent.trim()).filter(t => /%$/.test(t)),
      }));
    });
    eq(got.length, 3, 'карточек с разбивками в отчёте');
    got.forEach(c => {
      if (!c.pcts.length) throw new Error('«' + c.title + '»: процентов нет');
      const bad = c.pcts.filter(t => !PCT_RE.test(t));
      if (bad.length) throw new Error('«' + c.title + '» не в формате #.#%: ' + bad.join(', '));
    });
  });
  check('колонка процента вмещает «100.0%» без обрезки', async p => {
    const over = await p.evaluate(() => {
      const out = [];
      document.querySelectorAll('#report-body .chart-card span').forEach(x => {
        if (!/^\d+\.\d%$/.test(x.textContent.trim())) return;
        const probe = x.cloneNode(true); probe.textContent = '100.0%';
        x.after(probe);
        if (probe.scrollWidth > probe.clientWidth) out.push(probe.scrollWidth + '>' + probe.clientWidth);
        probe.remove();
      });
      return out;
    });
    if (over.length) throw new Error('«100.0%» не влезает в колонку: ' + over.join(', '));
  });
}, { demo: true });

// Сводка «Аналитики» колонками (v1.84.3): на мобильном три списка делят одну сетку,
// на десктопе стоят тремя колонками, и первые строки начинаются на одном уровне.
const ssGeom = () => {
  const r = el => el.getBoundingClientRect();
  const cols = [...document.querySelectorAll('#stats-summary .ss-col')];
  return {
    cols: cols.length,
    // только видимые: строки за «ещё N» (v1.86.0) свёрнуты и меряются нулём
    sumRight: [...new Set([...document.querySelectorAll('#stats-summary .ss-sum')].filter(x => x.offsetParent).map(x => Math.round(r(x).right)))],
    nameLeft: [...new Set([...document.querySelectorAll('#stats-summary .ss-name')].filter(x => x.offsetParent).map(x => Math.round(r(x).left)))],
    firstRowTop: [...new Set(cols.map(c => Math.round(r(c.querySelector('.ss-name')).top)))],
    trunc: [...document.querySelectorAll('#stats-summary .ss-name')].filter(x => x.scrollWidth > x.clientWidth).map(x => x.textContent),
  };
};
suite(390, 'сводка «Аналитики» колонками', () => {
  check('все три списка делят одни колонки: суммы и названия на одной вертикали', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    const g = await p.evaluate(ssGeom);
    eq(g.cols, 3, 'списков в сводке');
    eq(g.sumRight.length, 1, 'разных правых краёв сумм ' + g.sumRight.join(','));
    eq(g.nameLeft.length, 1, 'разных левых краёв названий ' + g.nameLeft.join(','));
  });
}, { demo: true });
[1000, 1440].forEach(w => suite(w, 'сводка «Аналитики» колонками', () => {
  check('три списка в одной карточке, названия не обрезаны', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    const g = await p.evaluate(ssGeom);
    eq(g.cols, 3, 'колонок');
    eq(g.firstRowTop.length, 3, 'разных верхов первой строки ' + g.firstRowTop.join(','));
    eq(g.nameLeft.length, 1, 'общая вертикаль названий');
    if (g.trunc.length) throw new Error('обрезаны: ' + g.trunc.join(', '));
  });
}, { demo: true }));

// Чипы категорий поиска (v1.73.1): на телефоне лента со свайпом, на десктопе
// свайпа нет — чипы, уехавшие за правый край, были просто недостижимы.
const CHIP_GEOM = `(() => {
  const w = document.getElementById('expense-cat-filter');
  const ys = [...w.children].map(c => Math.round(c.getBoundingClientRect().top));
  const box = w.getBoundingClientRect();
  const last = w.lastElementChild.getBoundingClientRect();
  return { rows: new Set(ys).size, chips: w.children.length, cats: DB.categories.length,
           overflow: Math.round(w.scrollWidth - w.clientWidth),
           rightOut: Math.round(last.right - box.right) };
})()`;

suite(390, 'чипы категорий поиска — лента на мобиле', () => {
  check('все чипы в одну строку, лента скроллится вбок', async p => {
    await p.evaluate(()=>{showPage('day');toggleDaySearch()});
    const g = await p.evaluate(CHIP_GEOM);
    eq(g.chips, g.cats, 'число чипов');
    eq(g.rows, 1, 'строк чипов на мобиле');
    if (g.overflow <= 0) throw new Error('лента не скроллится: overflow=' + g.overflow);
  });
});

suite(1280, 'чипы категорий поиска — переносятся на десктопе', () => {
  // Категорий в фикстуре семь, и в широкую карточку они влезают одной строкой —
  // перенос виден только когда их заведомо больше, чем помещается.
  check('чипы в несколько строк и целиком внутри карточки', async p => {
    const g = await p.evaluate(`(() => {
      window._chipBackup = { cats: DB.categories.slice(), ids: DB.catIds.slice() };
      for (let i = 0; i < 20; i++) { DB.categories.push('Категория ' + i); DB.catIds.push('chipTest' + i); }
      showPage('day');toggleDaySearch();
      return ${CHIP_GEOM};
    })()`);
    await p.evaluate(() => {
      DB.categories = window._chipBackup.cats; DB.catIds = window._chipBackup.ids;
      delete window._chipBackup; renderExpenseSearch();
    });
    eq(g.chips, g.cats, 'число чипов');
    if (g.rows < 2) throw new Error('чипы не перенеслись: строк ' + g.rows);
    if (g.overflow > 0) throw new Error('на десктопе осталась боковая прокрутка: ' + g.overflow);
    if (g.rightOut > 0) throw new Error('последний чип вылез за правый край на ' + g.rightOut + ' px');
  });
});

suite(1600, 'карточка поиска на десктопе в полуширине', () => {
  check('поиск в пределах колонки, закрытие возвращает ввод', async p => {
    await p.evaluate(()=>showPage('day'));
    await p.click('#day-find');
    eq((await rect(p,'#day-search')).width<=760,true,'ширина поиска');
    await p.click('#day-find');
    eq(await isVisible(p,'#qa-save'),true,'быстрый ввод');
  });
});

// Знак V.O.I.D. (v1.57.0): один SVG на все места вместо трёх разных
// логотипов, currentColor вместо захардкоженного чёрного (на тёмных темах
// прежний знак сливался с фоном), и своё место — сайдбар на десктопе,
// иконка запуска на телефоне.
suite(1280, 'знак в сайдбаре', () => {
  check('виден над вкладками и подписан на широком сайдбаре', async p => {
    eq(await isVisible(p, '.nav-brand'), true, 'видимость знака');
    eq(await isVisible(p, '.nav-brand .nav-lbl'), true, 'подпись V.O.I.D.');
    const brand = await rect(p, '.nav-brand');
    const first = await rect(p, '#nav-day');
    if (brand.y + brand.height > first.y + 1)
      throw new Error('знак не над вкладками: низ ' + (brand.y + brand.height) + ', верх «Дня» ' + first.y);
  });
  check('цвет берётся из темы, а не захардкожен', async p => {
    const fill = t => p.evaluate(th => {
      window.setTheme(th);
      return getComputedStyle(document.querySelector('.nav-brand svg circle')).fill;
    }, t);
    const light = await fill('light'), dark = await fill('dark');
    if (light === dark) throw new Error('знак не меняет цвет со сменой темы: ' + light);
    // В тёмной теме знак обязан быть светлым, иначе сольётся с фоном
    const [r, g, b] = dark.match(/\d+/g).map(Number);
    if ((r + g + b) / 3 < 128) throw new Error('в тёмной теме знак тёмный: ' + dark);
    await p.evaluate(() => window.setTheme('auto'));
  });
});

suite(390, 'на телефоне знака в интерфейсе нет', () => {
  check('ни в навбаре, ни в шапке «Бюджета»', async p => {
    eq(await isVisible(p, '.nav-brand'), false, 'знак в мобильном навбаре');
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    // Знак = залитый диск плюс две дуги, единственный <circle> в разметке.
    // Раньше здесь стояло «любой svg на вкладке», но с v1.58.1 в интерфейсе
    // появились значки-иконки (карандаш «Лимиты»), и прокси стал ловить их.
    eq(await p.evaluate(() => !!document.querySelector('#page-budget svg circle')), false, 'знак в шапке «Бюджета»');
  });
});

suite(390, 'иконки приложения', () => {
  check('фавикон объявлен и это SVG', async p => {
    const icon = await p.evaluate(() => {
      const l = document.querySelector('link[rel="icon"]');
      return l ? { href: l.getAttribute('href'), type: l.getAttribute('type') } : null;
    });
    if (!icon) throw new Error('link[rel=icon] отсутствует — вкладка браузера без иконки');
    eq(icon.type, 'image/svg+xml', 'тип фавикона');
    if (!/^data:image\/svg\+xml,/.test(icon.href)) throw new Error('фавикон не data-URI: ' + icon.href.slice(0, 40));
    const svg = decodeURIComponent(icon.href.replace('data:image/svg+xml,', ''));
    // v1.57.0 задавал цвета через <style>, а CSS перебивает presentation-атрибут
    // fill="none" — дуги залились сегментами, и во вкладке была клякса вместо
    // кольца. Цвета обязаны стоять атрибутами на самих фигурах.
    if (/<style/.test(svg)) throw new Error('в фавиконе снова <style> — он перебьёт fill="none" у дуг');
    if (!/fill='none'|fill="none"/.test(svg)) throw new Error('дуги фавикона без fill=none — зальются сегментами');
    // Плашка: одинаково читается в светлой и тёмной вкладке, не зависит от
    // того, поддерживает ли браузер @media внутри фавикона.
    if (!/<rect/.test(svg)) throw new Error('фавикон без плашки-подложки');
  });
  check('манифест отдаёт тот же знак, а не старое «₽»', async p => {
    const icons = await p.evaluate(async () => {
      const r = await fetch(document.querySelector('link[rel=manifest]').href);
      return (await r.json()).icons.map(i => i.src);
    });
    eq(icons.length, 3, 'число иконок манифеста');
    for (const src of icons) {
      if (/text|%E2%82%BD|₽/.test(src)) throw new Error('в манифесте осталась старая иконка с ₽');
      if (!src.includes('circle')) throw new Error('иконка манифеста без знака: ' + src.slice(0, 60));
    }
  });
});

suite(390, 'изоляция кешей service worker', () => {
  check('activate удаляет только старые кеши app-*', async p => {
    const deleted = await p.evaluate(async () => {
      const source = await fetch('./sw.js').then(r => r.text());
      const handlers = {};
      const self = {
        addEventListener: (name, fn) => { handlers[name] = fn; },
        skipWaiting: () => Promise.resolve(),
        clients: { claim: () => Promise.resolve() },
      };
      const removed = [];
      const cacheNames = ['app-old', 'foreign-app'];
      const caches = {
        keys: async () => [...cacheNames, self.__cacheName],
        delete: async name => { removed.push(name); return true; },
      };
      new Function('self', 'caches', 'location', 'fetch', source + '\n;self.__cacheName=CACHE;')(
        self, caches, { origin: location.origin }, window.fetch,
      );
      let pending;
      handlers.activate({ waitUntil: promise => { pending = promise; } });
      await pending;
      return removed;
    });
    eq(deleted.join(','), 'app-old', 'текущий и чужой кеши не удаляются');
  });
});

// Массовая подстановка средних в редакторе лимитов однажды стёрла настроенный
// август целиком: «подставить все» заполняло 17 полей без вопроса, «Сохранить»
// записывало их без пути назад, а средние выглядят правдоподобно — заметны
// только выбросы. Сторожим оба барьера: вопрос перед подстановкой и отмену
// после сохранения.
suite(390, 'лимиты: подтверждение и отмена', () => {
  const openEditor = p => p.evaluate(() => {
    window.showPage('budget', document.getElementById('nav-budget'));
    window.openLimitEditor();
    return [...document.querySelectorAll('.limit-edit-input')].map(i => i.value);
  });

  check('«подставить все» спрашивает, и отказ ничего не меняет', async p => {
    const before = await openEditor(p);
    const got = await p.evaluate(async () => {
      let asked = 0;
      const orig = window.confirmDialog;
      window.confirmDialog = async () => { asked++; return false; };
      await window.applyAllLimitAvgs();
      window.confirmDialog = orig;
      return { asked, vals: [...document.querySelectorAll('.limit-edit-input')].map(i => i.value) };
    });
    eq(got.asked, 1, 'число вопросов перед массовой подстановкой');
    eq(got.vals.join('|'), before.join('|'), 'значения полей после отказа');
  });

  check('согласие подставляет средние и помечает изменённые поля', async p => {
    await openEditor(p);
    const got = await p.evaluate(async () => {
      // Поле «Еда вне дома» заранее равно своему ⌀ — подстановка его не меняет,
      // значит и метки на нём быть не должно: пометка означает «строка уехала».
      document.getElementById('lim_2').value = '8000';
      const orig = window.confirmDialog;
      window.confirmDialog = async () => true;
      await window.applyAllLimitAvgs();
      window.confirmDialog = orig;
      const inp = [...document.querySelectorAll('.limit-edit-input')];
      return {
        rent: inp[0].value,
        noHistory: inp[5].value,
        marked: inp.filter(i => i.style.background).length,
        same: inp[2].style.background || '',
      };
    });
    // Аренда: единственный прошлый месяц с данными даёт ⌀ = 30 000
    eq(got.rent, '30000', 'подставленное среднее по аренде');
    eq(got.noHistory, '0', 'категория без трат получает ⌀ = 0');
    eq(got.marked, 6, 'сколько полей подсвечено как изменённые');
    eq(got.same, '', 'совпавшее со средним поле не помечено');
  });

  check('после «Сохранить» отмена возвращает прежние лимиты', async p => {
    await openEditor(p);
    const got = await p.evaluate(async () => {
      const key = document.getElementById('limit-month-sel').value;
      const before = JSON.stringify(DB.limits[key]);
      const orig = window.confirmDialog;
      window.confirmDialog = async () => true;
      await window.applyAllLimitAvgs();
      window.confirmDialog = orig;
      window.saveLimits();
      const after = JSON.stringify(DB.limits[key]);
      const btn = document.querySelector('#toast .toast-undo');
      if (btn) btn.click();
      return { before, after, undone: JSON.stringify(DB.limits[key]), hadBtn: !!btn };
    });
    if (!got.hadBtn) throw new Error('после сохранения лимитов нет кнопки «Отменить»');
    if (got.before === got.after) throw new Error('подстановка не изменила лимиты — проверка вакуумна');
    eq(got.undone, got.before, 'лимиты после отмены');
  });
});

// ✕ ✓ ✎ ⚠ ↻ в Golos Text отсутствуют: как текст они уезжали в системный
// шрифт — чужое начертание рядом со своим, а ⚠ на iOS ещё и цветная эмодзи
// вместо значка по теме. Заменены на спрайт <symbol> + <use>: цвет берётся
// из currentColor, размер — из font-size, от гарнитуры больше не зависят.
suite(390, 'значки интерфейса — иконки, а не символы шрифта', () => {
  const GLYPHS = '✕✓✎⚠↻';

  check('спрайт содержит общие значки и значки настроек', async p => {
    const ids = await p.evaluate(() =>
      [...document.querySelectorAll('#ico-sprite symbol')].map(s => s.id).sort().join(','));
    eq(ids, 'i-calendar,i-check,i-close,i-edit,i-gear,i-purchase,i-refresh,i-warn,st-back,st-bell,st-bin,st-book,st-box,st-chart,st-check,st-cloud,st-copy,st-eye,st-file,st-find,st-grid,st-info,st-layout,st-moon,st-next,st-rules,st-send,st-sun,st-sync,st-tag', 'символы спрайта');
    // Спрайт обязан стоять раньше первой ссылки, иначе Safari рисует пустоту
    const ok = await p.evaluate(() => {
      const sp = document.getElementById('ico-sprite');
      const first = document.querySelector('use');
      return !!sp && !!first && (sp.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    eq(ok, true, 'спрайт стоит до первого <use>');
  });

  check('крестик каждой модалки — иконка, шрифтового знака не осталось', async p => {
    const got = await p.evaluate(() => {
      const btns = [...document.querySelectorAll('.close-btn')];
      return {
        n: btns.length,
        withIcon: btns.filter(b => b.querySelector('use[href="#i-close"]')).length,
        withGlyph: btns.filter(b => b.textContent.includes('✕')).length,
      };
    });
    if (got.n < 20) throw new Error('модалок с крестиком всего ' + got.n + ' — проверка не о том');
    eq(got.withIcon, got.n, 'кнопок с иконкой из ' + got.n);
    eq(got.withGlyph, 0, 'кнопок, где остался символ ✕');
  });

  check('иконка красится темой, а не своим цветом', async p => {
    const got = await p.evaluate(() => {
      const b = document.querySelector('.close-btn');
      const svg = b.querySelector('svg.ico');
      return { stroke: getComputedStyle(svg).stroke, color: getComputedStyle(b).color,
               fill: getComputedStyle(svg).fill };
    });
    eq(got.stroke, got.color, 'обводка иконки против цвета кнопки');
    eq(got.fill, 'none', 'заливка иконки');
  });

  check('карандаш правки и значок аудита тоже иконки', async p => {
    const got = await p.evaluate(() => {
      // Карандаш из строк «Дня» снят в v1.86.0 (правка — тапом по строке);
      // иконку правки проверяем на списке доходов.
      window.showPage('income', document.getElementById('nav-income'));
      const pencil = document.querySelector('#income-list button');
      window.showPage('assets', document.getElementById('nav-assets'));
      const badge = document.getElementById('assets-audit-badge');
      return {
        pencil: pencil ? !!pencil.querySelector('use[href="#i-edit"]') : 'кнопки правки нет',
        pencilGlyph: pencil ? pencil.textContent.includes('✎') : false,
        badge: !!badge.querySelector('use[href="#i-warn"]'),
        badgeGlyph: badge.textContent.includes('⚠'),
      };
    });
    eq(got.pencil, true, 'карандаш в списке доходов — иконка');
    eq(got.pencilGlyph, false, 'символ ✎ остался в кнопке правки');
    eq(got.badge, true, 'значок аудита — иконка');
    eq(got.badgeGlyph, false, 'символ ⚠ остался в значке аудита');
  });

  check('подстановки значков раскрыты, а не выведены текстом', async p => {
    // ICO.* подставляется и в шаблонные литералы (${ICO.check}), и в склейку
    // строк ('+ICO.check+'). Перепутать легко: ${…} внутри одинарных кавычек
    // молча печатается как есть, и ошибку видно только глазами на нужной ветке.
    const dirty = [];
    for (const pg of ['day', 'budget', 'income', 'stats', 'assets', 'settings']) {
      const bad = await p.evaluate(n => {
        window.showPage(n, document.getElementById('nav-' + n));
        // Только контейнер вкладки: в body.innerHTML попадает и весь инлайновый
        // <script>, где эти строки лежат в исходном виде — проверка бы всегда врала.
        const h = document.getElementById('page-' + n).innerHTML;
        // Только сырая подстановка: «undefined» в разметке встречается
        // законно в чужих местах и к значкам отношения не имеет.
        return h.includes('${ICO.') || h.includes('[object') ? n : null;
      }, pg);
      if (bad) dirty.push(bad);
    }
    if (dirty.length) throw new Error('сырая подстановка на вкладках: ' + dirty.join(', '));
  });

  check('в кнопках интерфейса не осталось шрифтовых значков', async p => {
    const left = await p.evaluate(g => {
      const out = [];
      document.querySelectorAll('button, .sec-action').forEach(el => {
        const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('');
        for (const ch of g) if (own.includes(ch)) out.push(ch + ' @ ' + (el.className || el.id || el.tagName));
      });
      return out;
    }, GLYPHS);
    if (left.length) throw new Error('осталось ' + left.length + ': ' + left.slice(0, 4).join('; '));
  });
});

// Дневной конверт: «Остаток на сегодня» на вкладке «День» и первая строка шапки
// «Бюджета». Абсолютную сумму не проверяем — она зависит от даты прогона и от
// резерва особых; стережём поведение конверта, ради которого он и делался:
// знаменатель дня («из N ₽») в течение дня стоит на месте, а остаток тает ровно
// на сумму траты. Порядок чеков значим — они накапливают траты в DB.
suite(390, 'остаток на сегодня', () => {
  const read = p => p.evaluate(() => {
    const box = document.getElementById('day-envelope');
    const nums = t => (t.replace(/[   ](?=\d)/g, '').match(/-?\d+/g) || []).map(Number);
    const sub = nums(box.querySelector('.day-env-sub').textContent);
    // С v1.86.0 «потрачено» в конверте не печатается — та же цифра стоит в
    // соседней ячейке героя: #day-total, а при обязательных/разовых повседневные
    // уходят в подпись #day-total-sub.
    const tsub = document.getElementById('day-total-sub');
    const spent = tsub.style.display !== 'none' ? nums(tsub.textContent)[0] : nums(document.getElementById('day-total').textContent)[0];
    return {
      lbl: box.querySelector('.day-env-lbl').textContent,
      val: nums(box.querySelector('.day-env-val').textContent)[0],
      cls: box.querySelector('.day-env-val').className,
      cap: sub[0], spent,
    };
  });
  const addToday = (p, e) => p.evaluate(ex => {
    DB.expenses.push(Object.assign({ date: today(), catId: 'cat0002', cat: 1, comment: '', updatedAt: 1 }, ex));
    renderDay();
  }, e);

  check('на сегодняшней дате блок виден, остаток = потолок дня минус траты дня', async p => {
    // Базовая фикстура сидит в перерасходе (лимит 76 249 против 88 200 трат),
    // а конверт надо проверять и в зелёной ветке — поднимаем лимиты на этой
    // странице. Своя страница у каждой сюиты, чужие проверки это не задевает.
    await p.evaluate(() => {
      const now = new Date();
      DB.limits[monthKey(now.getFullYear(), now.getMonth())] = DB.categories.map(() => 30000);
      saveDB();
      window.showPage('day', document.getElementById('nav-day'));
    });
    eq(await isVisible(p, '#day-envelope'), true, 'видимость блока');
    const g = await read(p);
    eq(g.lbl, 'Доступно сегодня', 'подпись');
    eq(g.val, g.cap - g.spent, 'остаток = «из N» − «потрачено»');
  });

  check('трата уменьшает остаток ровно на себя, потолок дня не прыгает', async p => {
    const before = await read(p);
    await addToday(p, { id: 'eEnv1', amount: 1000 });
    const after = await read(p);
    eq(after.cap, before.cap, 'потолок дня после траты');
    eq(after.spent, before.spent + 1000, '«потрачено» после траты');
    eq(after.val, before.val - 1000, 'остаток после траты');
  });

  check('особая трата не съедает день целиком, а размазывается по остатку месяца', async p => {
    // Аренда, оплаченная сегодня, не должна обнулять дневной конверт — она живёт
    // в резерве особых (_budgetFree). Но если особых потрачено больше, чем было
    // зарезервировано, свободных денег в месяце реально меньше: превышение
    // делится на оставшиеся дни. Здесь резерв уже выбран, поэтому 9 000 ₽ снимают
    // с сегодняшнего остатка ровно 9000/дней_до_конца, а не все 9 000.
    const before = await read(p);
    const daysLeft = await p.evaluate(() => {
      const n = new Date();
      return new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate() - n.getDate() + 1;
    });
    await addToday(p, { id: 'eEnv2', amount: 9000, catId: 'cat0001', cat: 0, special: true });
    const after = await read(p);
    eq(after.spent, before.spent, '«потрачено сегодня» не считает особые');
    near(before.val - after.val, Math.round(9000 / daysLeft), 'просадка остатка от особой траты', 1);
  });

  check('перерасход подписан словом и покрашен красным', async p => {
    const before = await read(p);
    await addToday(p, { id: 'eEnv3', amount: before.val + 340 });
    const g = await read(p);
    eq(g.lbl, 'Перерасход', 'подпись при перерасходе');
    eq(g.cls.includes('over'), true, 'класс .over: ' + g.cls);
    eq(g.val, 340, 'величина перерасхода');
  });

  check('дневной перерасход не дублируется в бюджете', async p => {
    eq(await p.evaluate(()=>{
      showPage('budget');
      return !document.querySelector('#fab,#budget-envelope') && !/сегодня/i.test(document.querySelector('#budget-summary').textContent);
    }),true,'только месяц');
  });

  check('на не-сегодняшней дате блока нет', async p => {
    await p.evaluate(() => {
      window.showPage('day', document.getElementById('nav-day'));
      window.changeDay(-1);
    });
    eq(await isVisible(p, '#day-envelope'), false, 'блок на вчерашней дате');
  });
});

// Ручная бронь особых: прогноз резервирует под ещё не оплаченные особые сумму
// по истории категории, и этот резерв съедает дневной конверт. Редактор в строке
// «особые» позволяет сказать «этого в этом месяце не будет». Фикстура даёт такую
// бронь сама: в прошлом месяце особая «Аренда» на 30 000, в этом — на 36 407,
// плюс двухточечная история нужна _specialForecastByCat, поэтому подсыпаем
// позапрошлый месяц прямо здесь.
suite(390, 'ручная бронь особых', () => {
  const setup = p => p.evaluate(() => {
    const n = new Date();
    const mk = (y, m) => y + '-' + String(m + 1).padStart(2, '0');
    // Две точки истории по «Маме» (cat 5) и «Подпискам» (cat 6) — иначе категория
    // не попадёт в прогноз: одна точка закономерностью не считается.
    // Две забронированные категории: одну гасит чек с галочкой, второй правит
    // сумму следующий чек. С одной строкой второй проверке нечего было бы найти.
    // С v1.79.0 обязательность — у категории, и ВСЕ её траты месяца идут в
    // «оплачено»: поэтому категории без трат в текущем месяце фикстуры.
    for (const k of [1, 2]) {
      const d = new Date(n.getFullYear(), n.getMonth() - k, 12);
      const key = mk(d.getFullYear(), d.getMonth()) + '-12';
      DB.expenses.push({ id: 'sp' + k, date: key,
        cat: 5, catId: 'cat0006', amount: 12000, comment: '', updatedAt: 1 });
      DB.expenses.push({ id: 'sq' + k, date: key,
        cat: 6, catId: 'cat0007', amount: 6000, comment: '', updatedAt: 1 });
    }
    DB.limits[mk(n.getFullYear(), n.getMonth())] = DB.categories.map(() => 30000);
    DB.catOblig = { cat0001: true, cat0006: true, cat0007: true };
    saveDB();
    sessionStorage.setItem('oblOpen', '1');
    window.showPage('budget', document.getElementById('nav-budget'));
  });
  const state = p => p.evaluate(() => {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    const limits = getLimits(y, m);
    let tl = 0, ts = 0;
    DB.categories.forEach((_, i) => { tl += limits[i] || 0; });
    getMonthExpenses(y, m).forEach(e => { ts += e.amount; });
    const fc = _monthForecast(y, m);
    const f = _budgetFree(y, m, ts, tl, fc);
    const dl = new Date(y, m + 1, 0).getDate() - n.getDate() + 1;
    const env = _dayEnvelopeFrom(y, m, f, dl);
    return { reserve: Math.round(f.reserve), remain: Math.round(fc ? fc.specRemain : 0),
      total: fc && fc.total, left: env && env.left,
      rows: [...document.querySelectorAll('#spec-editor-rows input[type=text]')].length };
  });

  check('тап по строке особых открывает редактор со списком брони', async p => {
    await setup(p);
    const g = await state(p);
    if (!(g.remain > 0)) throw new Error('прогноз ничего не забронировал: remain=' + g.remain);
    // Кликаем именно по строке: отдельной ссылки «править» быть не должно —
    // рядом «Лимиты ✎», и две ссылки правки спорили бы друг с другом.
    const words = await p.evaluate(() => document.getElementById('budget-obl-row').textContent);
    if (/править|скрыть/.test(words)) throw new Error('в строке остался глагол правки: «' + words + '»');
    const rows = await p.evaluate(() => {
      document.querySelector('#budget-obl-row div').click();
      return document.querySelectorAll('#spec-editor-rows input[type=text]').length;
    });
    if (!(rows > 0)) throw new Error('строк в редакторе: ' + rows);
    eq(await isVisible(p, '#modal-spec'), true, 'модалка открыта');
  });

  check('«Отмена» не пишет правку в базу, «Сохранить» — пишет', async p => {
    const before = await state(p);
    const draft = () => p.evaluate(() => {
      const inp = document.querySelector('#spec-editor-rows input[type=text]');
      inp.value = '1 000';
      inp.dispatchEvent(new Event('change'));
    });
    await draft();
    await p.evaluate(() => window.closeModal('modal-spec'));
    const cancelled = await state(p);
    eq(cancelled.remain, before.remain, 'бронь после «Отмены»');
    await p.evaluate(() => window.openSpecEditor());
    await draft();
    await p.evaluate(() => window.saveSpecPlan());
    const saved = await state(p);
    if (!(saved.remain < before.remain)) throw new Error('бронь не уменьшилась: ' + before.remain + ' → ' + saved.remain);
    if (!(saved.left > before.left)) throw new Error('дневной остаток не вырос: ' + before.left + ' → ' + saved.left);
    const stored = await p.evaluate(() => {
      const n = new Date();
      return Object.values(DB.specPlan[monthKey(n.getFullYear(), n.getMonth())] || {});
    });
    if (!stored.includes(1000)) throw new Error('в DB.specPlan нет 1000: ' + JSON.stringify(stored));
  });

  check('кнопка строки гасит бронь и возвращает её обратно', async p => {
    await p.evaluate(() => window.openSpecEditor());
    const g = await p.evaluate(() => {
      const btn = document.querySelector('#spec-editor-rows button');
      const was = document.querySelector('#spec-editor-rows input[type=text]').value;
      btn.click();
      const off = { label: document.querySelector('#spec-editor-rows button').textContent,
        val: document.querySelector('#spec-editor-rows input[type=text]').value };
      document.querySelector('#spec-editor-rows button').click();
      return { was, off, back: document.querySelector('#spec-editor-rows input[type=text]').value };
    });
    eq(g.off.val, '0', 'сумма после «не будет»');
    eq(g.off.label, 'вернуть', 'подпись кнопки в погашенном состоянии');
    eq(g.back, g.was, 'сумма вернулась к расчётной');
  });

  check('«Всё оплачено» обнуляет черновик, «Вернуть прогноз» восстанавливает авто', async p => {
    await p.evaluate(() => { window.specDraftAllPaid(); window.saveSpecPlan(); });
    const paid = await state(p);
    eq(paid.remain, 0, 'остаток брони после «Всё оплачено»');
    await p.evaluate(() => { window.openSpecEditor(); window.specDraftReset(); window.saveSpecPlan(); });
    const back = await state(p);
    if (!(back.remain > 0)) throw new Error('прогноз не вернулся: remain=' + back.remain);
    // Совпавшее с авто значение не должно оставаться оверрайдом — иначе прогноз
    // замёрзнет на сегодняшней цифре и перестанет реагировать на новые траты.
    const clean = await p.evaluate(() => {
      const n = new Date();
      return !(DB.specPlan || {})[monthKey(n.getFullYear(), n.getMonth())];
    });
    eq(clean, true, 'оверрайды месяца стёрты');
  });

  check('бронь не уезжает в payload как device-local и переживает merge', async p => {
    const g = await p.evaluate(() => {
      const n = new Date(), mk = monthKey(n.getFullYear(), n.getMonth());
      // Локальная правка после «синка»: baseline пуст, значит удалённое значение
      // для этого месяца применяться не должно — иначе своя бронь гибнет.
      DB._lastSyncedSpecPlan = {};
      DB.specPlan = { [mk]: { cat0006: 0 } };
      const p = buildPayload();
      mergePullData({ specPlan: { [mk]: { cat0006: 7777 } } });
      return { inPayload: !!p.specPlan, baselineStripped: p._lastSyncedSpecPlan === undefined,
        kept: DB.specPlan[mk].cat0006 };
    });
    eq(g.inPayload, true, 'specPlan уходит в payload');
    eq(g.baselineStripped, true, '_lastSyncedSpecPlan вырезан из payload');
    eq(g.kept, 0, 'локальная правка пережила merge');
  });
});

// Обязательные и разовые (v1.79.0): одна галочка «особое» разделена на свойство
// категории (обязательная — бронируется по истории) и отметку траты (разовая —
// вне темпа, но вперёд не бронируется). Сторожим миграцию старых особых, то,
// что разовая не создаёт брони, и экран разметки.
suite(390, 'обязательные и разовые', () => {
  check('миграция: особые в ≥3 месяцах → обязательная категория, остальные — разовые, траты не штампуются', async p => {
    const g = await p.evaluate(() => {
      const saved = { exp: DB.expenses, obl: DB.catOblig };
      const ms = ['2026-03', '2026-04', '2026-05'];
      DB.expenses = [
        ...ms.map((m, i) => ({ id: 'mA' + i, date: m + '-01', cat: 0, catId: 'cat0001', amount: 33000, special: true, updatedAt: 1 })),
        ...ms.slice(0, 2).map((m, i) => ({ id: 'mB' + i, date: m + '-10', cat: 4, catId: 'cat0005', amount: 20000, special: true, updatedAt: 1 })),
      ];
      delete DB.catOblig;
      _ensureCatIds();
      const r = {
        obl: Object.keys(DB.catOblig).sort().join(','),
        rentOneoff: DB.expenses.filter(e => e.catId === 'cat0001').some(e => _isOneoff(e)),
        stamped: DB.expenses.some(e => e.updatedAt !== 1),
        meta: (DB.listsMeta || {}).catOblig || 0,
        wishOneoff: DB.expenses.filter(e => e.catId === 'cat0005').every(e => _isOneoff(e)),
      };
      DB.expenses = saved.exp; DB.catOblig = saved.obl;
      return r;
    });
    eq(g.obl, 'cat0001', 'обязательные после миграции');
    eq(g.rentOneoff, false, 'траты обязательной категории не читаются разовыми');
    eq(g.stamped, false, 'миграция не штампует updatedAt — не затрёт разметку других устройств');
    eq(g.meta, 0, 'авторазметка без LWW-метки');
    eq(g.wishOneoff, true, 'двухмесячные «Хотелки» остались разовыми');
  });

  check('миграция ждёт данных: без трат catOblig не создаётся', async p => {
    const g = await p.evaluate(() => {
      const saved = { exp: DB.expenses, obl: DB.catOblig };
      DB.expenses = []; delete DB.catOblig;
      _ensureCatIds();
      const r = DB.catOblig === undefined;
      DB.expenses = saved.exp; DB.catOblig = saved.obl;
      return r;
    });
    eq(g, true, 'catOblig не создан на пустых данных');
  });

  check('разовая в истории не бронируется, обязательная — бронируется', async p => {
    const g = await p.evaluate(() => {
      const hist = [1, 2].map(k => ({ exps: [
        { cat: 0, amount: 30000, date: '2026-0' + k + '-02' },                  // Аренда — обязательная
        { cat: 4, amount: 15000, date: '2026-0' + k + '-12', special: true },   // Хотелки — разовая
      ] }));
      return _specialForecastByCat([], hist).map(f => f.cat).join(',');
    });
    eq(g, '0', 'в брони только обязательная категория');
  });

  check('разовая сегодня не входит в «потрачено сегодня»', async p => {
    const g = await p.evaluate(() => {
      const n = new Date(), y = n.getFullYear(), m = n.getMonth();
      DB.limits[monthKey(y, m)] = DB.categories.map(() => 30000);
      const env = () => {
        let ts = 0; getMonthExpenses(y, m).forEach(e => { ts += e.amount; });
        const f = _budgetFree(y, m, ts, DB.categories.length * 30000, _monthForecast(y, m));
        return { spent: _dayEnvelopeFrom(y, m, f, 5).spentToday, one: f.oneoffSpent };
      };
      const before = env();
      DB.expenses.push({ id: 'oneT', date: today(), cat: 4, catId: 'cat0005', amount: 9000, special: true, updatedAt: 1 });
      const after = env();
      DB.expenses = DB.expenses.filter(e => e.id !== 'oneT');
      return { before, after };
    });
    eq(g.after.spent, g.before.spent, '«потрачено сегодня» без разовой');
    eq(g.after.one - g.before.one, 9000, 'разовая учтена в oneoffSpent');
  });

  check('итог дня: без отдельных трат одна цифра, с разовой — «всего» и «повседневные»', async p => {
    // v1.86.0: обе цифры в одной ячейке героя — крупно «всего», подписью повседневные
    const g = await p.evaluate(() => {
      const num = el => Number(el.textContent.replace(/\D/g, ''));
      const nums = el => [num(el), num(document.getElementById('day-total-sub'))];
      currentDay = today();
      // Чужие траты дня прячем на время проверки и возвращаем: 1-го числа под
      // фильтр попадала фикстурная e01 (dd(1)), и следующая проверка её не находила.
      const saved = DB.expenses;
      DB.expenses = DB.expenses.filter(e => e.date !== today());
      DB.expenses.push({ id: 'dA', date: today(), cat: 1, catId: 'cat0002', amount: 1200, comment: '', updatedAt: 1 });
      renderDay();
      const el = document.getElementById('day-total');
      const one = { pair: document.getElementById('day-total-sub').style.display !== 'none', lbl: document.getElementById('day-total-lbl').textContent };
      DB.expenses.push({ id: 'dB', date: today(), cat: 4, catId: 'cat0005', amount: 9000, comment: '', special: true, updatedAt: 1 });
      renderDay();
      const two = { nums: nums(el), lbl: document.getElementById('day-total-lbl').textContent };
      DB.expenses = saved;
      renderDay();
      return { one, two };
    });
    eq(g.one.pair, false, 'без отдельных трат подписи «повседневные» нет');
    eq(g.one.lbl, 'Потрачено', 'подпись одной цифры');
    eq(g.two.nums.join('|'), '10200|1200', 'всего | повседневные');
    eq(g.two.lbl, 'Всего за день', 'подпись при двух цифрах');
  });

  check('модалка траты: в обязательной категории свой выбор, крупная сумма даёт подсказку', async p => {
    const g = await p.evaluate(() => {
      openAddExpense();
      const sel = document.getElementById('exp-cat'), amt = document.getElementById('exp-amount');
      const seg = document.getElementById('exp-spec-seg'), note = document.getElementById('exp-kind-note');
      const first = () => seg.querySelector('button').textContent;
      sel.value = '0'; _expKindUi();
      const oblig = { seg: seg.style.display, note: note.style.display, first: first() };
      sel.value = '2'; amt.value = '7 000'; _expKindUi();
      const big = { seg: seg.style.display, note: note.style.display, first: first() };
      amt.value = '500'; _expKindUi();
      const small = note.style.display;
      closeModal('modal-expense');
      return { oblig, big, small };
    });
    eq(g.oblig.seg, 'flex', 'в обязательной категории выбор доступен');
    eq(g.oblig.first, 'Обязательная', 'первый чип назван по виду категории');
    eq(g.oblig.note, 'block', 'пояснение про резерв');
    eq(g.big.seg + '|' + g.big.note, 'flex|block', 'крупная трата: сегмент и подсказка');
    eq(g.big.first, 'Обычная', 'в обычной категории первый чип прежний');
    eq(g.small, 'none', 'мелкая трата без подсказки');
  });

  check('экран разметки: крупная без отметки видна, тап отмечает разовой; категорию можно сделать обязательной', async p => {
    const g = await p.evaluate(() => {
      DB.expenses.push({ id: 'bigU', date: today(), cat: 3, catId: 'cat0004', amount: 12000, comment: 'Куртка', updatedAt: 1 });
      saveDB();
      openKindsManager();
      const btn = document.querySelector('#kinds-history .km-mark[data-exp="bigU"]');
      const label = btn && btn.textContent;
      btn && btn.click();
      const marked = _isOneoff(DB.expenses.find(e => e.id === 'bigU'));
      const after = document.querySelector('#kinds-history .km-mark[data-exp="bigU"]');
      const meta0 = (DB.listsMeta || {}).catOblig || 0;
      document.querySelectorAll('#kinds-cats .kind-chip')[6].click();   // «Подписки»
      const chip = document.querySelectorAll('#kinds-cats .kind-chip')[6];
      const r = { label, marked, markedOn: !!after && after.classList.contains('on'),
        obl: !!DB.catOblig.cat0007, touched: (DB.listsMeta.catOblig || 0) > meta0,
        catOn: chip.classList.contains('on') && chip.getAttribute('aria-pressed') === 'true',
        strip: !!document.querySelector('#kinds-history .km-strip .ks-one') };
      closeModal('modal-kinds');
      return r;
    });
    eq(g.label, 'отметить', 'крупная без отметки предложена');
    eq(g.marked, true, 'тап отметил разовой');
    eq(g.markedOn, true, 'после отметки кнопка в состоянии «разовая»');
    eq(g.strip, true, 'разовая появилась штриховкой в полоске месяца');
    eq(g.obl, true, 'категория стала обязательной');
    eq(g.touched, true, 'listsMeta.catOblig обновлён для синка');
    eq(g.catOn, true, 'чип категории включён и помечен aria-pressed');
  });

  // Разовая внутри ОБЯЗАТЕЛЬНОЙ категории (v1.80.0): подписка на два года вперёд
  // в «Связи» — категория обязательная, а платёж не повторится. Раньше он ехал
  // в историю резерва и полгода бронировал деньги под то, чего не будет.
  check('разовая в обязательной категории: вне брони, но вне темпа', async p => {
    const g = await p.evaluate(() => {
      const hist = [1, 2].map(k => ({ exps: [
        { cat: 0, amount: 30000, date: '2026-0' + k + '-02' },                 // Аренда — обязательная
        { cat: 0, amount: 60000, date: '2026-0' + k + '-20', oneoff: true },   // оплата вперёд
      ] }));
      const fc = _specialForecastByCat([], hist);
      const pre = { cat: 0, catId: 'cat0001', amount: 60000, date: today(), oneoff: true };
      return { cats: fc.map(f => f.cat).join(','), plan: Math.round(fc[0].unpaid),
        spec: _isSpec(pre), obl: _isOblig(pre), one: _isOneoff(pre), badge: _kindBadge(pre) };
    });
    eq(g.cats, '0', 'обязательная категория осталась в брони');
    eq(g.plan, 30000, 'разовая оплата вперёд не задрала резерв');
    eq(g.one, true, 'читается разовой');
    eq(g.obl, false, 'в бронь по истории не идёт');
    eq(g.spec, true, 'но остаётся вне темпа «в день»');
    eq(g.badge.includes('разовая'), true, 'бейдж разовой перебивает «обяз.»');
  });

  check('старый special в обязательной категории разовым не стал', async p => {
    const g = await p.evaluate(() => {
      const e = DB.expenses.find(x => x.id === 'e01');   // фикстура: special:true в обязательной «Аренде»
      return { one: _isOneoff(e), obl: _isOblig(e), badge: _kindBadge(e) };
    });
    eq(g.one, false, 'legacy-special в обязательной категории не разовая');
    eq(g.obl, true, 'осталась обязательной');
    eq(g.badge.includes('обяз.'), true, 'бейдж «обяз.»');
  });

  check('сохранение: разовость в обязательной категории пишется в e.oneoff', async p => {
    const g = await p.evaluate(() => {
      openAddExpense();
      document.getElementById('exp-cat').value = '0';           // Аренда — обязательная
      document.getElementById('exp-amount').value = '60 000';
      document.getElementById('exp-date').value = today();
      setExpSpecial('1');
      saveExpense();
      const e = DB.expenses.filter(x => x.cat === 0 && x.amount === 60000).pop();
      const r = { has: !!e, field: !!(e && e.oneoff), legacy: !!(e && e.special), one: !!e && _isOneoff(e) };
      DB.expenses = DB.expenses.filter(x => x !== e);
      saveDB();
      return r;
    });
    eq(g.has, true, 'трата сохранена');
    eq(g.field, true, 'разовость в новом поле oneoff');
    eq(g.legacy, false, 'legacy-поле special не пишется');
    eq(g.one, true, 'читается разовой');
  });

  check('экран разметки: разовая обязательной категории — строка в «Разовых», тап снимает отметку', async p => {
    const g = await p.evaluate(() => {
      DB.expenses.push({ id: 'oblOne', date: today(), cat: 0, catId: 'cat0001', amount: 60000, comment: 'Год вперёд', oneoff: true, updatedAt: 1 });
      saveDB();
      openKindsManager();
      const btn = document.querySelector('#kinds-history .km-mark[data-exp="oblOne"]');
      const r = { row: !!btn, label: btn && btn.textContent, on: !!btn && btn.classList.contains('on') };
      btn && btn.click();
      const e = DB.expenses.find(x => x.id === 'oblOne');
      r.off = !_isOneoff(e);
      closeModal('modal-kinds');
      DB.expenses = DB.expenses.filter(x => x.id !== 'oblOne');
      saveDB();
      return r;
    });
    eq(g.row, true, 'строка есть в «Разовых»');
    eq(g.on, true, 'кнопка в состоянии «разовая»');
    eq(g.off, true, 'тап вернул трату в обязательные');
  });

  check('обязательность категории не стирает разовые отметки внутри неё', async p => {
    const g = await p.evaluate(() => {
      const saved = { obl: { ...(DB.catOblig || {}) }, meta: (DB.listsMeta || {}).catOblig };
      DB.expenses.push({ id: 'togOne', date: today(), cat: 3, catId: 'cat0004', amount: 12000, comment: '', oneoff: true, updatedAt: 1 });
      toggleCatOblig(3);                                  // делаем категорию обязательной
      const e = DB.expenses.find(x => x.id === 'togOne');
      const r = { one: _isOneoff(e), stamped: e.updatedAt !== 1 };
      DB.expenses = DB.expenses.filter(x => x.id !== 'togOne');
      DB.catOblig = saved.obl;
      if(saved.meta == null) delete DB.listsMeta.catOblig; else DB.listsMeta.catOblig = saved.meta;
      saveDB();
      closeModal('modal-kinds');
      return r;
    });
    eq(g.one, true, 'отметка пережила включение обязательности');
    eq(g.stamped, false, 'трата не перештампована');
  });

  check('синк: разметка и порог — LWW по своим меткам, не по списку категорий', async p => {
    const g = await p.evaluate(() => {
      const saved = { obl: DB.catOblig, meta: { ...(DB.listsMeta || {}) }, thr: DB.oneoffThreshold };
      const remote = (obl, meta, thr) => {
        const d = JSON.parse(JSON.stringify(buildPayload()));
        d.catOblig = obl; d.oneoffThreshold = thr;
        d.listsMeta = { ...(d.listsMeta || {}), ...meta };
        return d;
      };
      const out = {};
      // 1. Обе стороны без метки (авторазметка) и разные — сходимся к версии с Drive,
      //    хотя список категорий на удалённой стороне НЕ новее
      DB.catOblig = { cat0001: true }; delete DB.listsMeta.catOblig;
      mergePullData(remote({ cat0006: true }, {}, 6000));
      out.tie = Object.keys(DB.catOblig).join(',');
      // 2. Явная правка на удалённом устройстве новее — берём
      DB.listsMeta.catOblig = 1000;
      mergePullData(remote({ cat0002: true }, { catOblig: 2000 }, 6000));
      out.newer = Object.keys(DB.catOblig).join(',');
      // 3. Локальная правка новее — удалённая старая не перетирает
      DB.listsMeta.catOblig = Date.now();
      mergePullData(remote({ cat0004: true }, { catOblig: 3000 }, 6000));
      out.localWins = Object.keys(DB.catOblig).join(',');
      // 4. Порог с другого устройства
      DB.listsMeta.oneoffThreshold = 10;
      mergePullData(remote(DB.catOblig, { oneoffThreshold: 20 }, 9000));
      out.thr = _oneoffThreshold();
      out.inPayload = buildPayload().oneoffThreshold === 9000 && !!buildPayload().catOblig;
      DB.catOblig = saved.obl; DB.listsMeta = saved.meta; DB.oneoffThreshold = saved.thr;
      return out;
    });
    eq(g.tie, 'cat0006', 'без меток — версия с Drive');
    eq(g.newer, 'cat0002', 'более свежая удалённая правка');
    eq(g.localWins, 'cat0002', 'свежая локальная правка не перетёрта');
    eq(g.thr, 9000, 'порог пришёл с другого устройства');
    eq(g.inPayload, true, 'порог и разметка уходят в payload');
  });
});

// Лимиты и цвета категорий хранятся по catId (v1.64.0). До этого limits были
// позиционным массивом, а catColors — словарём по индексу, тогда как сам список
// categories мержится LWW целиком: после правки категорий на двух устройствах
// позиция N значила одну категорию в списке и другую в лимитах, и деньги
// молча приписывались чужой строке. Сторожим и миграцию, и сам сценарий.
suite(390, 'лимиты и цвета по catId', () => {
  // Свежая база под каждый чек: чеки одной сюиты делят страницу.
  const seed = (p, extra = {}) => p.evaluate(ex => {
    DB.categories = ['A', 'B', 'C'];
    DB.catIds     = ['i1', 'i2', 'i3'];
    DB.catColors  = { i1: '#111111', i2: '#222222', i3: '#333333' };
    DB.expenses = []; DB.templates = [];
    DB.limits = {}; DB._lastSyncedLimits = {};
    Object.assign(DB, ex);
    return true;
  }, extra);

  check('старый формат конвертируется в ключи catId без потери сумм', async p => {
    await p.evaluate(() => {
      DB.categories = ['A', 'B', 'C'];
      DB.catIds     = ['i1', 'i2', 'i3'];
      DB.limits     = { '2026-01': [100, 200, 300] };                 // позиционный массив
      DB.catColors  = { 0: '#111111', 1: '#222222', 2: '#333333' };   // ключ-индекс
      DB._lastSyncedLimits = { '2026-01': [100, 200, 300] };
      _ensureCatIds();
    });
    const got = await p.evaluate(() => ({
      lim:  DB.limits['2026-01'],
      base: DB._lastSyncedLimits['2026-01'],
      col:  DB.catColors,
      read: getLimits(2026, 0),
      c1:   getCatColor(1),
    }));
    eq(Array.isArray(got.lim), false, 'лимиты остались массивом');
    eq(JSON.stringify(got.lim), JSON.stringify({ i1: 100, i2: 200, i3: 300 }), 'лимиты по catId');
    eq(JSON.stringify(got.base), JSON.stringify({ i1: 100, i2: 200, i3: 300 }), 'baseline мигрирован вместе с лимитами');
    eq(JSON.stringify(got.col), JSON.stringify({ i1: '#111111', i2: '#222222', i3: '#333333' }), 'цвета по catId');
    eq(JSON.stringify(got.read), JSON.stringify([100, 200, 300]), 'getLimits отдаёт прежний позиционный массив');
    eq(got.c1, '#222222', 'цвет второй категории');
  });

  check('удаление категории не сдвигает лимиты и цвета соседей', async p => {
    await seed(p, { limits: { '2026-01': { i1: 100, i2: 200, i3: 300 } } });
    await p.evaluate(async () => {
      window.confirmDialog = async () => true;   // removeCategory спрашивает подтверждение
      await removeCategory(1);                   // выбрасываем B из середины
    });
    const got = await p.evaluate(() => ({
      cats: DB.categories, read: getLimits(2026, 0),
      colors: DB.categories.map((_, i) => getCatColor(i)),
      leftover: Object.keys(DB.limits['2026-01']),
    }));
    eq(JSON.stringify(got.cats), JSON.stringify(['A', 'C']), 'список категорий');
    eq(JSON.stringify(got.read), JSON.stringify([100, 300]), 'лимиты поехали за своими категориями');
    eq(JSON.stringify(got.colors), JSON.stringify(['#111111', '#333333']), 'цвета поехали за своими категориями');
    eq(JSON.stringify(got.leftover), JSON.stringify(['i1', 'i3']), 'ключ удалённой категории убран');
  });

  check('добавление категории не делает все месяцы «локально изменёнными»', async p => {
    // Раньше addCategory дописывал элемент в КАЖДЫЙ месяц, поэтому 3-way merge
    // считал локально изменёнными все месяцы разом и молча выбрасывал чужие
    // правки лимитов за прошлые месяцы.
    await p.evaluate(() => {
      const n = new Date();
      const cur  = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0');
      const prev = (n.getMonth() ? n.getFullYear() : n.getFullYear() - 1) + '-' +
                   String(n.getMonth() ? n.getMonth() : 12).padStart(2, '0');
      DB.categories = ['A', 'B', 'C'];
      DB.catIds     = ['i1', 'i2', 'i3'];
      DB.catColors  = { i1: '#111111', i2: '#222222', i3: '#333333' };
      DB.expenses = []; DB.templates = [];
      DB.limits = { [cur]: { i1: 100, i2: 200, i3: 300 }, [prev]: { i1: 10, i2: 20, i3: 30 } };
      DB._lastSyncedLimits = JSON.parse(JSON.stringify(DB.limits));
      window._tPrev = prev; window._tCur = cur;
      document.getElementById('new-cat-name').value = 'Такси';
      addCategory();
      mergePullData({ limits: { [prev]: { i1: 11, i2: 22, i3: 33 } } });
    });
    const got = await p.evaluate(() => {
      const [py, pm] = window._tPrev.split('-').map(Number);
      return { prev: getLimits(py, pm - 1), curKeys: Object.keys(DB.limits[window._tCur]).length };
    });
    eq(JSON.stringify(got.prev.slice(0, 3)), JSON.stringify([11, 22, 33]), 'чужие лимиты нетронутого месяца приняты');
    eq(got.prev[3], 0, 'новой категории в прошлом месяце лимита нет');
    eq(got.curKeys, 4, 'в текущем месяце у новой категории лимит появился');
  });

  check('две категории, добавленные на разных устройствах, не путают лимиты', async p => {
    // Тот самый разъезд: список категорий побеждает удалённый целиком, а лимиты
    // раньше оставались локальным массивом — позиция 4 значила «Такси» в одном
    // и «Спорт» в другом, и лимит такси показывался у спорта.
    await seed(p, { limits: { '2026-01': { i1: 100, i2: 200, i3: 300, i4: 3000 } },
                    _lastSyncedLimits: { '2026-01': { i1: 100, i2: 200, i3: 300 } } });
    await p.evaluate(() => {
      DB.categories = ['A', 'B', 'C', 'Такси'];
      DB.catIds     = ['i1', 'i2', 'i3', 'i4'];
      DB.listsMeta  = { categories: 1000 };
      mergePullData({
        categories: ['A', 'B', 'C', 'Спорт'],
        catIds:     ['i1', 'i2', 'i3', 'r5'],
        catColors:  { i1: '#111111', i2: '#222222', i3: '#333333', r5: '#555555' },
        listsMeta:  { categories: 2000 },              // удалённый список свежее — он и побеждает
        limits:     { '2026-01': { i1: 100, i2: 200, i3: 300, r5: 777 } },
      });
    });
    const got = await p.evaluate(() => ({ cats: DB.categories, read: getLimits(2026, 0) }));
    eq(got.cats[3], 'Спорт', 'победил удалённый список категорий');
    if (got.read[3] === 3000) throw new Error('лимит «Такси» приписан категории «Спорт» — позиции разъехались');
    eq(JSON.stringify(got.read.slice(0, 3)), JSON.stringify([100, 200, 300]), 'лимиты прежних категорий на месте');
  });

  check('порядок ключей не выдаёт нетронутый месяц за изменённый', async p => {
    // Ключи limits/specPlan — catId, и с разных устройств они приходят в разном
    // порядке. JSON.stringify зависит от порядка вставки, поэтому сравнение
    // «локально менялось?» врало бы на ровном месте.
    await seed(p, { limits: { '2026-01': { i3: 300, i1: 100, i2: 200 } },
                    _lastSyncedLimits: { '2026-01': { i1: 100, i2: 200, i3: 300 } } });
    await p.evaluate(() => mergePullData({ limits: { '2026-01': { i1: 111, i2: 222, i3: 333 } } }));
    const got = await p.evaluate(() => getLimits(2026, 0));
    eq(JSON.stringify(got), JSON.stringify([111, 222, 333]), 'месяц признан нетронутым, удалённые лимиты приняты');
  });

  check('новое устройство не затирает лимиты текущего месяца дефолтами', async p => {
    // Первый запуск раньше писал DEFAULT_LIMITS в текущий месяц под свежими
    // случайными catId. Baseline пустой → месяц «локально изменён» → удалённые
    // лимиты отвергнуты, а дефолты с чужими id уходили на Drive. Все устройства
    // принимали их и видели в текущем месяце нули.
    const got = await p.evaluate(() => {
      const n = new Date();
      const cur = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0');
      const saved = localStorage.getItem('budgetDB_v2');
      localStorage.removeItem('budgetDB_v2');
      Object.keys(DB).forEach(k => delete DB[k]);
      DB.limits = {}; DB.expenses = [];
      loadDB();                                            // первый запуск: пусто
      if(saved) localStorage.setItem('budgetDB_v2', saved);
      mergePullData({
        categories: ['A', 'B', 'C'], catIds: ['i1', 'i2', 'i3'],
        listsMeta:  { categories: 1000 },
        limits:     { [cur]: { i1: 100, i2: 200, i3: 300 } },
      });
      return { read: getLimits(n.getFullYear(), n.getMonth()), push: buildPayload().limits[cur] };
    });
    eq(JSON.stringify(got.read), JSON.stringify([100, 200, 300]), 'лимиты текущего месяца пришли с Drive');
    eq(JSON.stringify(got.push), JSON.stringify({ i1: 100, i2: 200, i3: 300 }), 'на Drive уйдут те же лимиты');
  });
});

// В установленной PWA на iOS <a download> игнорируется — копия уходит через
// системное «Поделиться» с файлом. iOS тут не воспроизвести, поэтому проверяем
// развилку: standalone + Web Share → share(), иначе — загрузка blob-ссылкой.
suite(390, 'резервная копия', () => {
  check('в PWA копия уходит в «Поделиться» файлом .json', async p => {
    const got = await p.evaluate(async () => {
      const saved = { st: Object.getOwnPropertyDescriptor(navigator, 'standalone'),
                      share: navigator.share, can: navigator.canShare };
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      let shared = null;
      navigator.canShare = () => true;
      navigator.share = async d => { shared = d; };
      const r = await _saveFile('{"a":1}', 'budget_backup_x.json', 'application/json');
      const f = shared && shared.files[0];
      const out = { r, name: f && f.name, text: f && await f.text() };
      delete navigator.standalone; if(saved.st) Object.defineProperty(navigator, 'standalone', saved.st);
      navigator.share = saved.share; navigator.canShare = saved.can;
      return out;
    });
    eq(got.r, 'shared', 'результат');
    eq(got.name, 'budget_backup_x.json', 'имя файла');
    eq(got.text, '{"a":1}', 'содержимое');
  });

  check('в браузере копия скачивается blob-ссылкой с именем файла', async p => {
    const got = await p.evaluate(async () => {
      let clicked = null;
      const orig = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function(){ clicked = { href: this.href, dl: this.download }; };
      const r = await _saveFile('{}', 'budget_backup_y.json', 'application/json');
      HTMLAnchorElement.prototype.click = orig;
      return { r, ...clicked };
    });
    eq(got.r, 'downloaded', 'результат');
    eq(got.dl, 'budget_backup_y.json', 'имя файла');
    eq(got.href.startsWith('blob:'), true, 'blob-ссылка, не data:');
  });
});

suite(390, 'экспорт Excel', () => {
  check('в PWA xlsx уходит в «Поделиться» и читается обратно', async p => {
    const got = await p.evaluate(async () => {
      const saved = { st: Object.getOwnPropertyDescriptor(navigator, 'standalone'),
                      share: navigator.share, can: navigator.canShare };
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      let shared = null;
      navigator.canShare = () => true;
      navigator.share = async d => { shared = d; };
      await exportExcel(); // сама подгружает vendor/xlsx.style.min.js
      for(let i = 0; i < 50 && !shared; i++) await new Promise(r => setTimeout(r, 20));
      const f = shared && shared.files[0];
      const wb = f && XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: 'array' });
      delete navigator.standalone; if(saved.st) Object.defineProperty(navigator, 'standalone', saved.st);
      navigator.share = saved.share; navigator.canShare = saved.can;
      return { name: f && f.name, sheets: wb ? wb.SheetNames.length : 0 };
    });
    eq(/^budget_\d{4}-\d{2}-\d{2}\.xlsx$/.test(got.name || ''), true, 'имя файла ' + got.name);
    eq(got.sheets > 0, true, 'в книге есть листы');
  });
}, { demo: true });

// Средние за месяц и период графиков. Две отдельные истории, но обе про одно:
// цифра под графиком обязана отвечать ровно за тот набор данных, который на
// графике нарисован — за выбранный период и за невыключенные ряды легенды.
suite(390, 'средние и период графиков', () => {
  const bDigits = (p, sel) => p.evaluate(s => {
    const b = document.querySelector(s + ' b');
    return b ? (b.textContent.match(/\d/g) || []).join('') : null;
  }, sel);
  // Под стэк-графиками две цифры: сумма за период и среднее за завершённые месяцы.
  const digitsOf = (p, sel) => p.evaluate(s => {
    const el = document.querySelector(s);
    return el ? (el.textContent.match(/\d/g) || []).join('') : null;
  }, sel);
  const avgDigits = (p, sel) => digitsOf(p, sel + ' .sa-avg');
  const sumDigits = (p, sel) => digitsOf(p, sel + ' .sa-sum');
  const chartSum = (p, name) => p.evaluate(n =>
    String(Math.round(_stackVisTotals(charts[n]).reduce((s, v) => s + v, 0))), name);

  check('Сравнение и норма накопления используют общий период', async p => {
    await p.evaluate(()=>showPage('stats'));
    eq(await p.evaluate(()=>statsPeriodMode),'6','по умолчанию');
    for(const n of [1,3,12,6]){
      await p.click('#sp-'+n);
      eq(await p.evaluate(()=>[charts.incVsExp,charts.savingsRate].map(c=>c.data.labels.length).join()),n+','+n,'период');
    }
  });
  check('среднее считается по завершённым месяцам, текущий не в счёт', async p => {
    // Фикстура: прошлый месяц — 50 000 ₽ расходов и ни рубля дохода,
    // текущий — 88 207 ₽ и 207 550 ₽. «Всё» = два месяца, завершён один.
    await p.evaluate(() => setStatsPeriod('all'));
    eq(await p.evaluate(() => charts.incVsExp.data.labels.length), 2, 'месяцев на графике');
    const txt = await p.evaluate(() => document.getElementById('inc-exp-avg').textContent);
    const bs = await p.evaluate(() => [...document.querySelectorAll('#inc-exp-avg b')]
      .map(b => (b.textContent.match(/\d/g) || []).join('')));
    eq(bs.join('|'), '0|50000', 'средние доход и расход: ' + txt);
  });

  check('норма накопления: шкала −100…100%, точный выброс и штриховка текущего', async p => {
    const r = await p.evaluate(() => {
      const saved = { expenses: DB.expenses, incomes: DB.incomes, period: statsPeriodMode };
      const now = new Date();
      const mk = offset => {
        const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        return monthKey(d.getFullYear(), d.getMonth());
      };
      const exp = (offset, amount) => ({ id: 'sr-e' + offset, date: mk(offset) + '-01', cat: 0, catId: 'cat0001', amount });
      const inc = (offset, amount) => ({ id: 'sr-i' + offset, date: mk(offset) + '-01', source: 'X', amount, tag: '' });
      try {
        DB.expenses = [exp(-2, 42000), exp(-1, 75000), exp(0, 74100)];
        DB.incomes = [inc(-2, 100000), inc(-1, 100000), inc(0, 10000)];
        showPage('stats');
        document.getElementById('rate-fold').open=true;
        setStatsPeriod(6);
        const c = charts.savingsRate, ds = c.data.datasets[0], last = ds.data.length - 1;
        const plugin = (c.config.plugins || []).find(p => p.id === 'savingsRateOverflowLabels');
        const labels = [];
        if (plugin) {
          const original = c.ctx.fillText;
          c.ctx.fillText = function(text, x, y, ...rest) {
            labels.push({ text: String(text), x, y });
            return original.call(this, text, x, y, ...rest);
          };
          try { plugin.afterDatasetsDraw(c); } finally { c.ctx.fillText = original; }
        }
        return {
          min: c.options.scales.y.min, max: c.options.scales.y.max,
          data: ds.data, raw: ds.data[last],
          tooltip: c.options.plugins.tooltip.callbacks.label({ dataIndex: last, raw: ds.data[last] }),
          avg: document.getElementById('savings-rate-avg').textContent,
          hatch: ds.backgroundColor[last] instanceof CanvasPattern,
          doneSolid: typeof ds.backgroundColor[last - 1] === 'string',
          labels,
        };
      } finally {
        DB.expenses = saved.expenses; DB.incomes = saved.incomes;
        setStatsPeriod(saved.period);
      }
    });
    eq(r.data.join(','), ',,,58,25,-641', 'исходные нормы не обрезаны');
    eq(r.raw, -641, 'текущий выброс остался в dataset');
    eq(r.tooltip, '-641%', 'tooltip показывает точное значение');
    eq(r.avg, '42%', 'среднее 58% и 25%, текущий −641% не в счёт');
    eq([r.min, r.max, r.hatch].join(','), '-100,100,true', 'границы шкалы и штриховка текущего');
    eq(r.doneSolid, true, 'завершённые столбцы остаются сплошными');
    eq(r.labels.length, 1, 'подпись только у выброса, не у 58% и 25%');
    eq(r.labels[0].text, '-641% ↓', 'точная подпись и стрелка вниз');
  });

  check('норма накопления: null без подписи, отсутствие дохода — «Нет данных»', async p => {
    const r = await p.evaluate(() => {
      const saved = { expenses: DB.expenses, incomes: DB.incomes, period: statsPeriodMode };
      const now = new Date();
      const mk = offset => {
        const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        return monthKey(d.getFullYear(), d.getMonth());
      };
      const exp = (offset, amount) => ({ id: 'srn-e' + offset, date: mk(offset) + '-01', cat: 0, catId: 'cat0001', amount });
      try {
        DB.expenses = [exp(-1, 25000), exp(0, 74100)];
        DB.incomes = [
          { id: 'srn-old', date: mk(-2) + '-01', source: 'X', amount: 100000, tag: '' },
          { id: 'srn-now', date: mk(0) + '-01', source: 'X', amount: 10000, tag: '' },
        ];
        showPage('stats');
        document.getElementById('rate-fold').open=true;
        setStatsPeriod(6);
        const c = charts.savingsRate, ds = c.data.datasets[0], last = ds.data.length - 1;
        const plugin = (c.config.plugins || []).find(p => p.id === 'savingsRateOverflowLabels');
        const labels = [];
        if (plugin) {
          const original = c.ctx.fillText;
          c.ctx.fillText = function(text, x, y, ...rest) {
            labels.push({ text: String(text), x, y });
            return original.call(this, text, x, y, ...rest);
          };
          try { plugin.afterDatasetsDraw(c); } finally { c.ctx.fillText = original; }
        }
        const nullX = c.getDatasetMeta(0).data[3].x;
        return {
          min: c.options.scales.y.min, max: c.options.scales.y.max,
          untracked: ds.data[3], noIncome: ds.data[4],
          noIncomeTooltip: c.options.plugins.tooltip.callbacks.label({ dataIndex: 4, raw: ds.data[4] }),
          nullLabels: labels.filter(l => Math.abs(l.x - nullX) < 1).length,
          labels,
        };
      } finally {
        DB.expenses = saved.expenses; DB.incomes = saved.incomes;
        setStatsPeriod(saved.period);
      }
    });
    eq(r.untracked, null, 'месяц без учёта трат остаётся null');
    eq(r.noIncome, 0, 'месяц без дохода остаётся нулевым столбцом');
    eq(r.noIncomeTooltip, 'Нет данных', 'подсказка месяца без дохода');
    eq([r.min, r.max].join(','), '-100,100', 'границы шкалы сохранены');
    eq(r.nullLabels, 0, 'у null нет подписи выброса');
    eq(r.labels.length, 1, 'у нулевого столбца без дохода тоже нет подписи');
  });

  check('«всё» берёт весь доступный период, а не фиксированное число', async p => {
    eq(await p.evaluate(() => _dataMonthsSpan()), 2, 'месяцев в данных фикстуры');
    await p.evaluate(() => { DB.expenses.push({id:'old1', date:'2025-01-10', cat:0, catId:'cat0001', amount:100, updatedAt:1}); saveDB(); });
    eq(await p.evaluate(() => _dataMonthsSpan()) > 12, true, 'старая трата растянула период');
    await p.evaluate(() => { DB.expenses = DB.expenses.filter(e => e.id !== 'old1'); saveDB(); });
  });

  check('доход за месяц до первой траты: не «0 расходов и 100%», а «не вносились»', async p => {
    // Реальный случай: доходы за февраль внесли задним числом, траты — нет.
    const r = await p.evaluate(() => {
      const d = new Date();
      const y = d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear();
      const ds = y + '-' + String((d.getMonth() + 10) % 12 + 1).padStart(2, '0') + '-15';
      DB.incomes.push({ id: 'feb1', date: ds, source: 'X', amount: 100000, tag: '', updatedAt: 1 }); saveDB();
      setStatsPeriod('all');
      const out = {
        n: charts.incVsExp.data.labels.length,
        exp0: charts.incVsExp.data.datasets[1].data[0],
        rate0: charts.savingsRate.data.datasets[0].data[0],
        bs: [...document.querySelectorAll('#inc-exp-avg b')].map(b => (b.textContent.match(/\d/g) || []).join('')).join('|'),
      };
      window.showPage('stats', document.getElementById('nav-stats'));
      setStatsPeriod('all');
      document.getElementById('grouped-fold').open=true;
      out.grouped = charts.grouped.data.labels.length;
      out.note = (document.querySelector('#stats-summary .ss-note') || {}).textContent || '';
      uiSet('reportYear', String(y));
      const sel = document.getElementById('report-year'); sel.innerHTML = '';
      window.showPage('report');
      out.dashRows = [...document.querySelectorAll('#report-body tr')].filter(tr => tr.textContent.includes('—')).length;
      out.repNote = (document.querySelector('#rep-summary > .rep-note') || {}).textContent || '';
      out.inCard = [...document.querySelectorAll('#rep-summary .s-card')].some(c => /учит|учёт/.test(c.textContent));
      DB.incomes = DB.incomes.filter(x => x.id !== 'feb1'); saveDB();
      sel.innerHTML = ''; uiSet('reportYear', ''); window.showPage('stats', document.getElementById('nav-stats'));
      return out;
    });
    eq(r.n, 3, 'на «Доходы vs Расходы» месяц с доходом остался');
    eq(r.exp0, 50000, 'на месте расхода — штриховка высотой в средний расход');
    eq(r.rate0, null, 'нормы у такого месяца нет');
    eq(r.bs, '50000|50000', '⌀ доход по двум месяцам, ⌀ расход — только с начала учёта');
    eq(r.grouped, 2, '«Расходы по группам» в режиме «всё» начинаются с первой траты');
    eq(/Расходы учитываются с \S+ \d{4}/.test(r.note), true, 'в сводке общей строкой подписано, откуда считается «Накоплено»: ' + r.note);
    eq(r.dashRows >= 1, true, 'в таблице отчёта у месяца прочерки');
    eq(/Расходы учитываются с \S+ \d{4}/.test(r.repNote), true, 'в отчёте та же общая строка под карточками: ' + r.repNote);
    eq(r.inCard, false, 'внутри карточек сводки отчёта подписи нет');
  });

  check('Произвольный период общий для всех месячных графиков', async p => {
    await p.evaluate(()=>setStatsPeriod(24));
    eq(await p.evaluate(()=>charts.incVsExp.data.labels.length),24,'сравнение');
    eq(await p.evaluate(() => charts.grouped.data.labels.length), 24, 'аналитика на 24 мес');
  });

  check('легенда стэк-графиков — HTML-чипы с пальцевой тап-зоной', async p => {
    await p.evaluate(() => setStatsPeriod(6));
    // Встроенную легенду Chart.js рисует внутри канваса: хитбокс высотой в строку
    // шрифта (~11px). Она должна быть выключена у обоих стэк-графиков.
    await p.evaluate(()=>document.getElementById('income-fold').open=true);
    eq(await p.evaluate(() => [charts.grouped, charts.incomeTags]
      .map(c => c.options.plugins.legend.display).join(',')), 'false,false', 'встроенная легенда выключена');
    const box = await p.evaluate(() => ['grouped-legend','income-tags-legend'].map(id => {
      const chips = [...document.querySelectorAll('#' + id + ' .sl-chip')];
      const rs = chips.map(c => c.getBoundingClientRect());
      return { id, n: chips.length, minH: Math.min(...rs.map(r => r.height)), minW: Math.min(...rs.map(r => r.width)) };
    }));
    eq(box.map(b => b.n).join(','), '5,2', 'чипов столько же, сколько рядов');
    box.forEach(b => {
      eq(b.minH >= 36, true, b.id + ': высота тап-зоны ' + b.minH);
      eq(b.minW >= 44, true, b.id + ': ширина тап-зоны ' + b.minW);
    });
  });

  check('выключение ряда в легенде пересчитывает среднее и подписи над столбцами', async p => {
    await p.evaluate(() => setStatsPeriod(6));
    // Из шести месяцев завершены пять, но траты вносятся только с прошлого (50 000 ₽):
    // четыре месяца до первой траты — «не вносились», а не нули (v1.77.0).
    await p.evaluate(()=>{document.getElementById('grouped-fold').open=true});
    eq(await avgDigits(p, '#grouped-avg'), '50000', 'среднее по всем группам');
    // Сумма — по ВСЕМ столбцам графика, включая текущий неполный месяц (в отличие
    // от среднего), поэтому она строго больше суммы завершённых месяцев.
    eq(await sumDigits(p, '#grouped-avg'), await chartSum(p, 'grouped'), 'сумма = все столбцы графика');
    eq(+(await sumDigits(p, '#grouped-avg')) > 50000, true, 'текущий месяц входит в сумму');
    const hidden = await p.evaluate(() => {
      const c = charts.grouped;
      const i = c.data.datasets.findIndex(d => d.label.startsWith('Аренда'));
      document.querySelectorAll('#grouped-legend .sl-chip')[i].click();
      return { i, prev: _stackVisTotals(c)[c.data.labels.length - 2], n: c.data.datasets.length };
    });
    eq(hidden.prev, 20000, 'подпись над столбцом прошлого месяца без «Аренды»');
    eq(await avgDigits(p, '#grouped-avg'), '20000', 'среднее пересчиталось под выбор');
    eq(await sumDigits(p, '#grouped-avg'), await chartSum(p, 'grouped'), 'сумма пересчиталась под выбор');
    const txt = await p.evaluate(() => document.getElementById('grouped-avg').textContent);
    eq(/выбрано 4 из 5/.test(txt), true, 'подписано, сколько рядов осталось: ' + txt);
  });

  check('«Кат. / Гр.» на стэк-графике расходов и ⌀ у каждого ряда', async p => {
    // В фикстуре у всех категорий свой цвет — групп нет, тогл не нужен.
    await p.evaluate(() => { setStatsPeriod(6); });
    eq(await p.evaluate(() => getComputedStyle(document.getElementById('grouped-view-toggle')).display), 'none', 'без групп тогла нет');
    const r = await p.evaluate(() => {
      const sum = () => _stackVisTotals(charts.grouped).reduce((s, v) => s + v, 0);
      const keep = DB.catColors.cat0002;
      DB.catColors.cat0002 = DB.catColors.cat0001;          // «Аренда» + «Продукты» — одна группа
      setGroupedViewMode('groups');
      const out = { toggle: getComputedStyle(document.getElementById('grouped-view-toggle')).display,
                    gN: charts.grouped.data.datasets.length, gSum: sum(),
                    gTitle: document.getElementById('grouped-title').textContent };
      setGroupedViewMode('cats');
      const c = charts.grouped;
      out.cN = c.data.datasets.length; out.cSum = sum();
      out.cTitle = document.getElementById('grouped-title').textContent;
      out.stored = localStorage.getItem('groupedViewMode');
      const i = c.data.datasets.findIndex(d => d.label === 'Аренда');
      out.colors = [c.data.datasets[i].backgroundColor, c.data.datasets[i + 1].backgroundColor];
      out.chipAvg = (document.querySelectorAll('#grouped-legend .sl-chip')[i].querySelector('.sl-avg').textContent.match(/\d/g) || []).join('');
      out.chips = document.querySelectorAll('#grouped-legend .sl-avg').length;
      DB.catColors.cat0002 = keep;
      setGroupedViewMode('groups');
      return out;
    });
    eq(r.toggle, 'flex', 'с группой из двух категорий тогл появился');
    eq(r.gN, 4, 'по группам: две категории слились в один ряд');
    eq(r.cN, 5, 'по категориям: ряд на категорию');
    eq(r.cSum, r.gSum, 'сумма графика от режима не зависит');
    eq(r.gTitle + '|' + r.cTitle, 'Расходы по группам|Расходы по категориям', 'заголовок следует за режимом');
    eq(r.stored, 'cats', 'режим запоминается');
    eq(r.colors[0] !== r.colors[1], true, 'категории одной группы различимы: ' + r.colors.join(' / '));
    eq(r.chipAvg, '30000', '⌀ «Аренды» в чипе легенды');
    eq(r.chips, 5, '⌀ стоит у каждого ряда');
  });

  check('среднее по тегам дохода живёт по тем же правилам', async p => {
    await p.evaluate(() => {
      const d = new Date(); let m = d.getMonth() - 1, y = d.getFullYear();
      if (m < 0) { m += 12; y--; }
      const mk = y + '-' + String(m + 1).padStart(2, '0');
      DB.incomes.push({id:'pi1', date: mk + '-05', source:'Зарплата', amount:60000, tag:'Оплата труда', updatedAt:1});
      DB.incomes.push({id:'pi2', date: mk + '-06', source:'Вклад', amount:20000, tag:'Проценты', updatedAt:1});
      saveDB(); renderStats();
    });
    await p.evaluate(()=>document.getElementById('income-fold').open=true);
    eq(await avgDigits(p, '#income-tags-avg'), '16000', 'среднее по всем тегам (80 000 за 5 завершённых мес.)');
    eq(await sumDigits(p, '#income-tags-avg'), await chartSum(p, 'incomeTags'), 'сумма по всем тегам = все столбцы');
    await p.evaluate(() => {
      const c = charts.incomeTags;
      const i = c.data.datasets.findIndex(d => d.label === 'Проценты');
      document.querySelectorAll('#income-tags-legend .sl-chip')[i].click();
    });
    eq(await avgDigits(p, '#income-tags-avg'), '12000', 'среднее без «Процентов»');
    eq(await sumDigits(p, '#income-tags-avg'), await chartSum(p, 'incomeTags'), 'сумма без «Процентов»');
  });
});

suite(390, 'свой период на чипах «…»', () => {
  // Тап по «…» → поле; how: 'enter' | 'esc' | 'blur'
  const typeChip = (p, id, val, how = 'enter') => p.evaluate((id, val, how) => {
    // Чип — кнопка, поле встаёт НА ЕГО МЕСТО (input внутри button невалиден),
    // ищем его по data-chip; по завершении чип обязан вернуться в DOM
    const chip = document.getElementById(id);
    chip.click();
    const find = () => document.querySelector('input[data-chip="' + id + '"]');
    const inp = find();
    if (!inp) return 'нет поля';
    inp.value = val;
    if (how === 'blur') inp.dispatchEvent(new FocusEvent('blur'));
    else inp.dispatchEvent(new KeyboardEvent('keydown', { key: how === 'esc' ? 'Escape' : 'Enter' }));
    if (find()) return 'поле не закрылось';
    return document.getElementById(id) ? 'ok' : 'чип не вернулся';
  }, id, val, how);
  const on = (p, id) => p.evaluate(i => document.getElementById(i).style.background !== '', id);
  const txt = (p, id) => p.evaluate(i => document.getElementById(i).textContent, id);

  check('Аналитика: 9 месяцев с «…» — графики на 9 столбцов, чип «9 мес»', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>document.getElementById('income-fold').open=true);
    eq(await txt(p, 'sp-c'), '…', 'по умолчанию «…»');
    eq(await typeChip(p, 'sp-c', '9'), 'ok', 'ввод');
    const s = await p.evaluate(() => ({ mode: statsPeriodMode, per: statsPeriod, stored: uiGet('statsPeriod'),
      bars: charts.incomeTags ? charts.incomeTags.data.labels.length : -1 }));
    eq(s.mode + '|' + s.per + '|' + s.stored, '9|9|9', 'режим, месяцы, сохранено');
    eq(s.bars, 9, 'столбцов на «Доходах по тегам»');
    eq(await txt(p, 'sp-c'), '9 мес', 'подпись чипа');
    eq(await on(p, 'sp-c'), true, 'свой чип подсвечен');
    eq(await on(p, 'sp-6'), false, '«6 мес» погашен');
  });

  check('пустое поле и Escape — отмена, больше 240 — до 240, готовое число — готовый чип', async p => {
    await p.evaluate(() => { window.showPage('stats', document.getElementById('nav-stats')); setStatsPeriod(9); });
    await typeChip(p, 'sp-c', '', 'blur');
    eq(await p.evaluate(() => statsPeriodMode), '9', 'пустое поле ничего не меняет');
    await typeChip(p, 'sp-c', '5', 'esc');
    eq(await p.evaluate(() => statsPeriodMode), '9', 'Escape ничего не меняет');
    eq(await txt(p, 'sp-c'), '9 мес', 'подпись вернулась');
    await typeChip(p, 'sp-c', '999');
    eq(await p.evaluate(() => statsPeriodMode), '240', 'обрезано до 240');
    await typeChip(p, 'sp-c', '12');
    eq(await p.evaluate(() => statsPeriodMode), '12', '12 с клавиатуры');
    eq(await on(p, 'sp-12'), true, 'подсвечен готовый «12 мес»');
    eq(await txt(p, 'sp-c') + (await on(p, 'sp-c')), '…false', 'свой чип снова «…» и погашен');
  });

  check('поиск, глубина средней, накопления, доходность, лимиты', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>{showPage('day');toggleDaySearch()});
    await typeChip(p, 'esp-c', '9');
    eq(await p.evaluate(() => _expSearchPeriod()), 9, 'поиск по тратам: 9');
    eq(await txt(p, 'esp-c'), '9', 'подпись в поиске');
    await p.evaluate(()=>{toggleDaySearch();showPage('stats');renderStats()});
    await p.$eval('#daily-fold',el=>el.open=true);
    await typeChip(p, 'dam-c', '40');
    eq(await p.evaluate(() => uiGet('dayAvgMonths')), '36', 'глубина средней обрезана до 36');
    eq(await txt(p, 'dam-c'), '36', 'подпись глубины');
    await p.evaluate(()=>showPage('assets'));
    await typeChip(p, 'dyp-c', '9');
    eq(await p.evaluate(() => uiGet('depYieldPeriod')), '9', 'доходность вкладов: 9');
    eq(await txt(p, 'dyp-c'), '9 мес', 'подпись доходности');
    await p.evaluate(() => {
      const k = monthKey(currentMonth.y, currentMonth.m);
      const sel = document.getElementById('limit-month-sel');
      sel.innerHTML = `<option value="${k}">${k}</option>`; sel.value = k;
    });
    await typeChip(p, 'lam-c', '7');
    eq(await p.evaluate(() => sessionStorage.getItem('limitAvgMonths')), '7', 'лимиты: 7');
    eq(await txt(p, 'lam-c'), '7', 'подпись в редакторе лимитов');
  });

  check('при старте свой период проходит проверку, мусор — к умолчанию', async p => {
    const r = await p.evaluate(() => {
      const out = [_periodMode('9', '6'), _periodMode('500', '6'), _periodMode('abc', '6'), _periodMode('all', '6')];
      uiSet('expSearchPeriod', '0'); out.push(_expSearchPeriod());
      uiSet('expSearchPeriod', '18'); out.push(_expSearchPeriod());
      return out.join('|');
    });
    eq(r, '9|240|6|all|6|18', '_periodMode и _expSearchPeriod');
  });
});

suite(390, 'доходность вкладов и архив закрытых', () => {
  // 100 000 ровно на 365 дней, фактические проценты 10 000 → 10% годовых.
  const CLOSED = { id: 'y1', name: 'Тест', amount: 100000, rate: 10, openDate: '2025-01-01', endDate: '2026-01-01',
    capitalization: 'end', closedAt: '2026-01-01', closedInterest: 10000, _deleted: true, updatedAt: 1 };

  check('_depYield: начислено по деньго-дням, получено по дате закрытия', async p => {
    const r = await p.evaluate(c => {
      DB.deposits = [c];
      const all = _depYield('0000-01-01', '9999-12-31');
      const half = _depYield('2025-01-01', '2025-07-02');     // 182 дня из 365
      const after = _depYield('2026-01-01', '2027-01-01');
      return { all: [all.accrued, all.received, all.rate], half: [half.accrued, half.received, half.rate],
               after: [after.accrued, after.received, after.rate, after.rows.length] };
    }, CLOSED);
    eq(r.all.join('|'), '10000|10000|10', 'всё время');
    eq(await p.evaluate(() => _depYield('0000-01-01', '9999-12-31').avgBody), 100000, '«в среднем на вкладах» за всё = тело');
    eq(await p.evaluate(() => _depYield('2025-01-01', '2026-01-01').avgBody), 100000, 'за год жизни вклада — тоже тело');
    // Вклад открыт в июле: окно 2025 года всё равно с 01.01 — до v1.79.7 обрезалось по открытию
    const w = await p.evaluate(c => { DB.deposits = [{ ...c, openDate: '2025-07-02' }];
      const y = _depYield('2025-01-01', '2026-01-01');
      return [y.pFrom, y.pTo, y.pDays, y.avgBody, Math.round(y.avgBody * y.rate / 100 * y.pDays / 365) - y.accrued]; }, CLOSED);
    eq(w.slice(0, 4).join('|'), '2025-01-01|2026-01-01|365|50137', 'окно года с 01.01, хоть вклад открыт в июле');
    eq(Math.abs(w[4]) <= 1, true, 'средняя × ставка × дни/365 = начислено, расхождение ' + w[4]);
    await p.evaluate(c => { DB.deposits = [c]; }, CLOSED);
    eq(r.half.join('|'), '4986|0|10', 'полгода: 10 000 × 182/365, получено 0');
    eq(r.after.map(String).join('|'), '0|10000|null|1', 'год закрытия после срока: только получено');
  });

  check('взвешенная средняя, а не среднее ставок', async p => {
    const rate = await p.evaluate(c => {
      // 1 000 000 на полгода под ~20% и 100 000 на год под 10%
      DB.deposits = [c, { ...c, id: 'y2', amount: 1000000, openDate: '2025-01-01', endDate: '2025-07-02',
        closedAt: '2025-07-02', closedInterest: 99726 }];
      return Math.round(_depYield('0000-01-01', '9999-12-31').rate * 10) / 10;
    }, CLOSED);
    // 109 726 ÷ ((100 000×365 + 1 000 000×182) / 365) — а среднее ставок дало бы 15%
    eq(rate, 18.3, 'средняя доходность');
  });

  check('строки: закрытые сверху с «факт», открытые ниже с полным доходом за срок', async p => {
    const r = await p.evaluate(c => {
      DB.deposits = [{ ...c, id: 'o1', name: 'Открытый', openDate: '2025-06-01', endDate: '2099-01-01', closedAt: undefined, closedInterest: undefined, _deleted: false }, c];
      const y = _depYield('0000-01-01', '9999-12-31');
      const html = _depYieldHtml(y);
      const els = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('.dy-row')];
      return { order: y.rows.map(x => x.d.id).join(','), rows: els.map(el => el.textContent.replace(/\s+/g, ' ')),
               bars: els.map(el => !!el.querySelector('.dy-bar')).join(','), cells: els.map(el => el.children.length).join(',') };
    }, CLOSED);
    eq(r.order, 'y1,o1', 'закрытый первым');
    const ord = await p.evaluate(c => {
      const o = (id, openDate, endDate) => ({ ...c, id, openDate, endDate, closedAt: undefined, closedInterest: undefined, _deleted: false });
      DB.deposits = [o('late', '2025-02-01', '2099-06-01'), o('soon', '2025-09-01', '2099-01-01'), { ...c, id: 'old', closedAt: '2025-06-01', endDate: '2026-01-01' }, c];
      return _depYield('0000-01-01', '9999-12-31').rows.map(x => x.d.id).join(',');
    }, CLOSED);
    eq(ord, 'old,y1,soon,late', 'по дате закрытия: closedAt у закрытых, endDate у открытых — не по открытию');
    eq(r.cells, '4,4', 'строки — таблица из четырёх колонок: вклад, ставка, за период, за срок');
    eq(/закрыт 01\.01\.26 .*10\.0%/.test(r.rows[0]), true, 'закрытый: ' + r.rows[0]);
    eq(/до 01\.01\.99 .*[\d.]+%/.test(r.rows[1]) && !/~/.test(r.rows[1]), true, 'открытый: ' + r.rows[1]);
    eq(r.bars, 'false,true', 'полоска «сколько набежало» только у открытого');
  });

  check('вкладка «Выплачено»: закрытые в периоде и открытые в «Ожидается»', async p => {
    const r = await p.evaluate(c => {
      DB.deposits = [c, { ...c, id: 'o2', name: 'Открытый', openDate: '2025-06-01', endDate: '2099-01-01', closedAt: undefined, closedInterest: undefined, _deleted: false }];
      window.showPage('deposits');
      setDepYieldPeriod('all');
      const accRate = !!document.querySelector('#dep-yield-body .dy-rate');
      setDepYieldTab('rec');
      const body = document.getElementById('dep-yield-body');
      const out = { accRate, saved: uiGet('depYieldTab'), rec: (body.querySelector('.dy-rec').textContent.match(/\d/g) || []).join(''),
        closed: body.querySelectorAll('.dy-row').length, open: body.querySelectorAll('.dy-open').length,
        noRate: !body.querySelector('.dy-rate'), recOn: document.getElementById('dyt-rec').style.fontWeight };
      setDepYieldTab('acc');
      return out;
    }, CLOSED);
    eq(r.accRate, true, 'по умолчанию «Начислено» со средней доходностью');
    eq(r.saved, 'rec', 'выбор вкладки сохранён');
    eq(r.rec, '10000', 'выплачено = проценты закрытого');
    eq(r.closed + '|' + r.open, '1|1', 'одна строка закрытого, одна в «Ожидается»');
    eq(r.noRate, true, 'на «Выплачено» начисленных цифр нет');
    eq(r.recOn, '600', 'чип вкладки подсвечен');
  });

  check('отчёт за текущий год: начислено + ещё до 31.12 = доход за год', async p => {
    const r = await p.evaluate(() => {
      const Y = +today().slice(0, 4);
      DB.deposits = [{ id: 'cy', name: 'Год', amount: 100000, rate: 10, openDate: Y + '-01-01', endDate: (Y + 1) + '-01-01', capitalization: 'end', updatedAt: 1 }];
      const y = _depYield(Y + '-01-01', (Y + 1) + '-01-01');
      const I = depositValueAt(DB.deposits[0], (Y + 1) + '-01-01') - 100000;
      const html = _depYieldHtml(y, 'report', { per: 'за год', restLbl: 'ещё до 31.12' });
      return { sum: y.accrued + y.expected, I, rest: y.expected, full: html.includes('dy-full'), rec: html.includes('dy-rec') };
    });
    eq(r.rest > 0, true, 'ещё набежит: ' + r.rest);
    eq(Math.abs(r.sum - r.I) <= 1, true, 'итого ' + r.sum + ' ≈ доход за год ' + r.I);
    eq(r.full && r.rec, true, 'в отчёте строки «Итого за год» и «Выплачено за год»');
  });

  check('архив закрытых свёрнут по умолчанию, раскрывается и запоминается', async p => {
    const r = await p.evaluate(c => {
      DB.deposits = [c]; window.showPage('deposits');
      const list = document.getElementById('deposits-closed-list');
      const before = getComputedStyle(list).display;
      const title = document.getElementById('deposits-closed-title').textContent;
      toggleClosedDeps();
      return { before, title, after: getComputedStyle(list).display, saved: uiGet('showClosedDeps', '0') };
    }, CLOSED);
    eq(r.before, 'none', 'свёрнут');
    eq(r.title, 'Закрытые вклады (1)', 'заголовок со счётчиком');
    eq(r.after !== 'none', true, 'раскрылся');
    eq(r.saved, '1', 'выбор сохранён');
  });

  check('вклад, закрытый задним числом, уходит из ряда активов в дату закрытия', async p => {
    const s = await p.evaluate(c => { DB.deposits = [c]; return _buildAssetSeries(['2025-06-01', '2026-02-01']).depSeries; }, CLOSED);
    eq(s.join('|'), '100000|0', 'до закрытия есть, после — нет');
  });

  check('чистка 90 дней не трогает закрытые, миграция узнаёт закрытый по доходу', async p => {
    const r = await p.evaluate(c => {
      DB.deposits = [c,
        { id: 'y3', name: 'Удалён', amount: 5000, rate: 5, openDate: '2025-01-01', endDate: '2025-06-01', capitalization: 'end', _deleted: true, updatedAt: 1 },
        { id: 'y4', name: 'Старый', amount: 5000, rate: 5, openDate: '2025-01-01', endDate: '2025-06-01', capitalization: 'end', _deleted: true, updatedAt: 1 },
        { id: 'y5', name: 'Стёрт', amount: 5000, rate: 5, openDate: '2025-01-01', endDate: '2025-06-01', capitalization: 'end', _deleted: true, closedAt: null, updatedAt: 1 }];
      DB.incomes.push({ id: 'yi', date: '2025-06-01', source: 'Проценты по вкладу Старый', amount: 120, tag: '', updatedAt: 1 });
      DB.incomes.push({ id: 'yj', date: '2025-06-01', source: 'Проценты по вкладу Стёрт', amount: 120, tag: '', updatedAt: 1 });
      saveDB(); loadDB();
      const old = DB.deposits.find(d => d.id === 'y4');
      return { ids: DB.deposits.map(d => d.id).sort().join(','), old: old ? old.closedAt + '/' + old.closedInterest : '' };
    }, CLOSED);
    eq(r.ids, 'y1,y4', 'остались закрытый и мигрированный');
    eq(r.old, '2025-06-01/120', 'миграция: closedAt и проценты из дохода');
  });

  check('закрытие: дата окончания по умолчанию, без записи в доходы по галке', async p => {
    const r = await p.evaluate(() => {
      DB.deposits = [{ id: 'y6', name: 'Ретро', amount: 100000, rate: 12, openDate: '2025-01-01', endDate: '2025-07-01', capitalization: 'end', updatedAt: 1 }];
      const before = DB.incomes.length;
      openCloseDeposit('y6');
      const date = document.getElementById('close-dep-date').value;
      const interest = parseMoney(document.getElementById('close-dep-interest').value);
      document.getElementById('close-dep-to-income').checked = false;
      confirmCloseDeposit();
      const d = DB.deposits[0];
      return { date, interest, closed: d.closedAt + '/' + d.closedInterest + '/' + d._deleted, added: DB.incomes.length - before };
    });
    eq(r.date, '2025-07-01', 'дата закрытия = endDate');
    eq(r.interest, 5951, 'расчётные проценты 100 000 × 12% × 181/365');
    eq(r.closed, '2025-07-01/5951/true', 'вклад закрыт');
    eq(r.added, 0, 'доход не записан');
  });

  check('закрытие в дату снимка: тело с пополнениями уходит в выбранный банк', async p => {
    const r = await p.evaluate(() => {
      DB.banks = ['Сбербанк', 'Т-Банк'];
      DB.assets = [{ id: 'ya', date: '2025-07-01', bankName: 'Т-Банк', amount: 50000, updatedAt: 1 }];
      DB.deposits = [{ id: 'y8', name: 'С пополнением', amount: 100000, rate: 12,
        openDate: '2025-01-01', endDate: '2025-07-01', capitalization: 'end',
        contributions: [{ id: 'yc', date: '2025-03-01', amount: 20000 }], updatedAt: 1 }];
      openCloseDeposit('y8');
      const shown = getComputedStyle(document.getElementById('close-dep-bank-grp')).display !== 'none';
      const banks = Array.from(document.getElementById('close-dep-bank').options).map(o => o.value);
      document.getElementById('close-dep-bank').value = 'Т-Банк';
      document.getElementById('close-dep-to-income').checked = false;
      confirmCloseDeposit();
      const rec = DB.assets.find(a => a.bankName === 'Т-Банк' && a.date === '2025-07-01' && !a._deleted);
      const series = _buildAssetSeries(['2025-07-01']);
      return { shown, banks, amount: rec && rec.amount, records: DB.assets.filter(a => !a._deleted).length,
        bankSeries: series.bankSeries[0], depSeries: series.depSeries[0] };
    });
    eq(r.shown, true, 'при совпадении дат выбор банка показан');
    eq(r.banks.join('|'), 'Сбербанк|Т-Банк', 'в модалке спрашивают банк');
    eq(r.amount, 170000, '50 000 в снимке + 100 000 тела + 20 000 пополнения');
    eq(r.records, 1, 'снимок на эту дату изменён, а не продублирован');
    eq(r.bankSeries, 170000, 'тело не пропало из ряда банков');
    eq(r.depSeries, 0, 'закрытый вклад не считается второй раз');
  });

  check('закрытие без снимка на эту дату не спрашивает банк и не создаёт запись', async p => {
    const r = await p.evaluate(() => {
      DB.banks = ['Сбербанк'];
      DB.assets = [{ id: 'yb', date: '2025-06-30', bankName: 'Сбербанк', amount: 50000, updatedAt: 1 }];
      DB.deposits = [{ id: 'y9', name: 'Без снимка', amount: 100000, rate: 12,
        openDate: '2025-01-01', endDate: '2025-07-01', capitalization: 'end', updatedAt: 1 }];
      openCloseDeposit('y9');
      const grp = document.getElementById('close-dep-bank-grp');
      const initiallyHidden = grp.style.display === 'none';
      document.getElementById('close-dep-date').value = '2025-06-30';
      _closeDepRecalc();
      const shownOnMatch = grp.style.display !== 'none';
      document.getElementById('close-dep-date').value = '2025-07-01';
      _closeDepRecalc();
      const hiddenAgain = grp.style.display === 'none';
      confirmCloseDeposit();
      return { initiallyHidden, shownOnMatch, hiddenAgain, amount: DB.assets[0].amount,
        records: DB.assets.length, closed: DB.deposits[0]._deleted === true };
    });
    eq(r.initiallyHidden && r.hiddenAgain, true, 'без совпадения дат выбор банка скрыт');
    eq(r.shownOnMatch, true, 'смена даты на дату снимка показывает выбор');
    eq(r.amount, 50000, 'банковский снимок не изменился');
    eq(r.records, 1, 'новая запись банка не создана');
    eq(r.closed, true, 'вклад закрыт без перевода');
  });

  check('досрочное закрытие: кнопка на открытом вкладе, проценты сгорели', async p => {
    const r = await p.evaluate(() => {
      DB.deposits = [{ id: 'y7', name: 'Досрочный', amount: 100000, rate: 12, openDate: '2025-01-01', endDate: '2099-01-01', capitalization: 'monthly', updatedAt: 1 }];
      const before = DB.incomes.length;
      window.showPage('deposits');
      // кнопка живёт в модалке правки вклада, не на карточке (v1.75.2)
      openDepositModal('y7');
      const btn = document.getElementById('deposit-close-btn');
      if(!btn || btn.style.display === 'none') return { btn: false };
      btn.click();
      const date = document.getElementById('close-dep-date').value;
      const prefill = parseMoney(document.getElementById('close-dep-interest').value);
      _closeDepZero();
      _closeDepRecalc(); // смена даты не должна затереть ручной 0
      const tagHidden = document.getElementById('close-dep-tag-grp').style.display === 'none';
      confirmCloseDeposit();
      const d = DB.deposits[0];
      return { btn: true, date, prefill, tagHidden, closed: d.closedAt === today() && d.closedInterest === 0 && d._deleted === true,
               added: DB.incomes.length - before, inOpen: document.getElementById('deposits-list').textContent.includes('Досрочный') };
    });
    eq(r.btn, true, 'кнопка «Закрыть досрочно» есть');
    eq(r.date, await p.evaluate(() => today()), 'дата закрытия — сегодня');
    eq(r.prefill > 0, true, 'начисленные проценты предзаполнены: ' + r.prefill);
    eq(r.tagHidden, true, 'при 0 выбор тега скрыт');
    eq(r.closed, true, 'закрыт сегодня с нулевыми процентами');
    eq(r.added, 0, 'доход не записан');
    eq(r.inOpen, false, 'из открытых ушёл');
  });
});

suite(390, 'демо-набор покрывает всё приложение', () => {
  // Эти экраны до v1.69.0 не проверял никто: в FIXTURE deposits/investments/
  // credits/templates были пустыми массивами, и рендерить было нечего.
  check('вклады: три живых, у каждого тело, срок и доход', async p => {
    await p.evaluate(() => window.showPage('deposits'));
    const n = await p.evaluate(() => document.querySelectorAll('#deposits-list > div').length);
    eq(n >= 3, true, 'карточек вкладов на странице: ' + n);
    const total = await p.evaluate(() => (document.getElementById('deposits-total-now').textContent.match(/\d/g) || []).join(''));
    eq(Number(total) > 0, true, '«На вкладах сейчас» посчитано: ' + total);
    const txt = await p.evaluate(() => document.getElementById('deposits-list').textContent);
    eq(/капитализац/i.test(txt), true, 'месячная капитализация подписана');
    eq(/пополнени/i.test(txt), true, 'пополнения показаны');
  });

  check('удалённый вклад в список не попадает', async p => {
    const shown = await p.evaluate(() => document.getElementById('deposits-list').textContent.includes('Старый вклад'));
    eq(shown, false, 'вклад с _deleted не отрисован');
    eq(await p.evaluate(() => DB.deposits.some(d => d._deleted)), true, 'при этом тумбстоун в данных есть');
  });

  check('закрытый вклад — в архиве, доходность на странице вкладов и в отчёте', async p => {
    await p.evaluate(() => window.showPage('deposits'));
    const st = await p.evaluate(() => ({
      open: document.getElementById('deposits-list').textContent.includes('ВТБ · полгода'),
      closed: document.getElementById('deposits-closed-list').textContent.includes('ВТБ · полгода'),
      grp: getComputedStyle(document.getElementById('deposits-closed-grp')).display,
      yieldShown: getComputedStyle(document.getElementById('deposits-yield-wrap')).display,
    }));
    eq(st.open, false, 'закрытый не в списке открытых');
    eq(st.closed, true, 'закрытый в «Закрытых вкладах»');
    eq(st.grp !== 'none', true, 'секция закрытых видна');
    eq(st.yieldShown !== 'none', true, 'карточка «Доходность» видна');
    await p.evaluate(() => setDepYieldPeriod('all'));
    const txt = await p.evaluate(() => document.querySelector('#dep-yield-body .dy-rate').textContent);
    eq(/^\d+\.\d%/.test(txt), true, 'средняя доходность печатается: ' + txt);
    await p.evaluate(() => { uiSet('reportYear', 'all'); window.showPage('report'); });
    const rows = await p.evaluate(() => document.querySelectorAll('#rep-dep-yield .dy-row').length);
    eq(rows >= 4, true, 'в отчёте «всё время» строки вкладов: ' + rows);
    // вернуть отчёт на последний год — страница у сюиты общая, «Всё время» ломало бы проверки дальше
    await p.evaluate(() => { const s = document.getElementById('report-year'); s.value = s.options[0].value; uiSet('reportYear', s.value); renderReport(); });
  });

  check('инвестиции: снимки и вывод средств', async p => {
    await p.evaluate(() => window.showPage('investments'));
    const n = await p.evaluate(() => document.getElementById('investments-list').children.length);
    eq(n >= 1, true, 'карточек инвестиций: ' + n);
    const withdrawn = await p.evaluate(() => (DB.investments[0].contributions || []).some(c => c.amount < 0));
    eq(withdrawn, true, 'в наборе есть вывод средств (amount < 0)');
    const total = await p.evaluate(() => (document.getElementById('investments-total-now').textContent.match(/\d/g) || []).join(''));
    eq(Number(total) > 0, true, '«Стоимость сейчас» посчитана: ' + total);
  });

  check('кредиты: грейс и сплит с отметками оплаты', async p => {
    await p.evaluate(() => window.showPage('assets', document.getElementById('nav-assets')));
    const txt = await p.evaluate(() => document.getElementById('credits-list').textContent);
    eq(/грейс/i.test(txt), true, 'грейс-кредитка в списке: ' + txt.slice(0, 80));
    eq(/сплит/i.test(txt), true, 'сплит в списке');
    eq(/оплачено 2\/4/.test(txt), true, 'видно, сколько платежей закрыто: ' + txt.slice(0, 120));
    // Суммы долгов красные — как минусы кредиток в списке счетов, а не синие «как актив»
    const col = await p.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--red)';
      document.body.appendChild(probe);
      const red = getComputedStyle(probe).color;
      probe.remove();
      const amts = [...document.querySelectorAll('#credits-list .asset-amount')].map(e => getComputedStyle(e).color);
      return { red, amts };
    });
    eq(col.amts.length >= 2 && col.amts.every(c => c === col.red), true, 'суммы кредитов красные: ' + JSON.stringify(col));
  });

  check('«Всего активов» = банки + вклады + инвестиции', async p => {
    const parts = await p.evaluate(() => {
      const num = id => Number((document.getElementById(id).textContent.match(/\d/g) || []).join(''));
      return { total: num('total-val'), banks: num('total-banks-val'), deps: num('total-deps-val'), inv: num('total-inv-val') };
    });
    eq(parts.banks > 0 && parts.deps > 0 && parts.inv > 0, true, 'все три части ненулевые: ' + JSON.stringify(parts));
    near(parts.total, parts.banks + parts.deps + parts.inv, 'итог сходится с разбивкой', 2);
  });

  check('история активов: колонки и глубина', async p => {
    const head = await p.evaluate(() => [...document.querySelectorAll('#assets-history-table th')].map(th => th.textContent.trim()).join('|'));
    eq(/Счета/.test(head) && /Вклады/.test(head) && /Всего/.test(head), true, 'колонки истории: ' + head);
    const rows = await p.evaluate(() => document.querySelectorAll('#assets-history-table tbody tr, #assets-history-table tr').length);
    eq(rows > 5, true, 'строк в истории: ' + rows);
  });

  check('шаблоны быстрых трат нарисованы чипами', async p => {
    await p.evaluate(() => window.showPage('day', document.getElementById('nav-day')));
    const n = await p.evaluate(() => document.querySelectorAll('#template-chips > *').length);
    eq(n,5,'все шаблоны');
    eq(await p.$$eval('#template-chips button',els=>new Set(els.map(e=>getComputedStyle(e).backgroundColor)).size>1),true,'разные цвета');
  });

  check('история — 14 месяцев, все периоды графиков наполнены', async p => {
    eq(await p.evaluate(() => _dataMonthsSpan()), 14, 'месяцев в данных');
    await p.evaluate(() => { window.showPage('stats', document.getElementById('nav-stats')); setStatsPeriod(12); });
    await p.evaluate(()=>{document.getElementById('grouped-fold').open=true});
    const empty = await p.evaluate(() => charts.grouped.data.labels
      .filter((_, i) => _stackVisTotals(charts.grouped)[i] === 0).length);
    eq(empty, 0, 'пустых столбцов на 12 месяцах: ' + empty);
  });

  check('тумбстоуны есть в данных и не попадают в суммы', async p => {
    const t = await p.evaluate(() => ({
      exp: DB.expenses.filter(e => e._deleted).length,
      inc: DB.incomes.filter(i => i._deleted).length,
      ast: DB.assets.filter(a => a._deleted).length,
      leak: getMonthExpenses(new Date().getFullYear(), new Date().getMonth()).some(e => e._deleted),
    }));
    eq(t.exp > 0 && t.inc > 0 && t.ast > 0, true, 'тумбстоуны всех видов: ' + JSON.stringify(t));
    eq(t.leak, false, 'удалённые не попадают в расходы месяца');
  });

  check('бронь особых заполнена и видна в шапке «Бюджета»', async p => {
    await p.evaluate(() => window.showPage('budget', document.getElementById('nav-budget')));
    const txt = await p.evaluate(() => document.getElementById('budget-days-row').parentElement.textContent);
    eq(/обязательные/i.test(txt), true, 'ячейка обязательных на месте');
    eq(await p.evaluate(() => Object.keys(DB.specPlan[monthKey(new Date().getFullYear(), new Date().getMonth())] || {}).length), 2, 'категорий в брони');
  });

  check('дни недели и подушка живут на «Аналитике»', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>{document.getElementById('grouped-fold').open=true});
    const got = await p.evaluate(() => ({
      wd: !!charts.weekday, cu: !!charts.cushion,
      now: document.getElementById('cushion-now').textContent,
    }));
    eq(got.wd, true, 'график дней недели');
    eq(got.cu, true, 'график подушки');
    eq(/мес/.test(got.now), true, 'текущая подушка в месяцах');
  });

  check('подушка и дни недели есть в годовом отчёте', async p => {
    await p.evaluate(() => window.showPage('report'));
    const txt = await p.evaluate(() => document.getElementById('report-body').textContent);
    eq(/Финансовая подушка/.test(txt), true, 'блок подушки в отчёте');
    eq(/Дешевле всего/.test(txt), true, 'вывод про дни недели в отчёте');
  });

  check('тап по столбику отчёта показывает цифру тостом', async p => {
    await p.evaluate(() => window.showPage('report'));
    const cushion = await p.evaluate(() => {
      document.querySelector('.rb-bar').click();
      return document.getElementById('toast').textContent;
    });
    eq(/: [\d.]+ мес/.test(cushion), true, 'тост подушки с месяцами: ' + cushion);
    const wd = await p.evaluate(() => {
      document.querySelector('.rb-wd').click();
      return document.getElementById('toast').textContent;
    });
    eq(/⌀ [\d\s ]+₽/.test(wd), true, 'тост дня недели с суммой: ' + wd);
  });

  check('годовой отчёт наполнен и на прошлый год тоже', async p => {
    await p.evaluate(() => window.showPage('report'));
    const rows = await p.evaluate(() => document.querySelectorAll('#rep-col-a table tr').length);
    eq(rows > 3, true, 'строк в помесячной таблице: ' + rows);
    const years = await p.evaluate(() => document.querySelectorAll('#report-year option').length);
    eq(years >= 2, true, 'лет на выбор: ' + years);
  });

  check('«всё» в Аналитике и «Всё время» в отчёте дают одни дни недели', async p => {
    const nums = s => (s.match(/⌀\s*[\d\s ]+₽/g) || []).map(x => x.replace(/\D/g, ''));
    const a = await p.evaluate(() => {
      window.showPage('stats', document.getElementById('nav-stats'));
      document.getElementById('grouped-fold').open=true;
      setStatsPeriod('all');
      return document.getElementById('weekday-summary').textContent;
    });
    const b = await p.evaluate(() => {
      window.showPage('report');
      const sel = document.getElementById('report-year');
      sel.value = 'all'; renderReport();
      return [...document.querySelectorAll('#rep-col-b .chart-card')]
        .map(c => c.textContent).find(t => /Дешевле всего/.test(t)) || '';
    });
    await p.evaluate(() => { // вернуть состояние соседним чекам
      document.getElementById('report-year').value = String(new Date().getFullYear());
      renderReport();
      setStatsPeriod(6);
    });
    eq(nums(a).length, 2, 'в сводке Аналитики две суммы');
    eq(nums(a).join('|'), nums(b).join('|'), 'средние совпали с отчётом');
  });
}, { demo: true });

// Дни недели и финансовая подушка: общий движок (_weekdayAvgs/_cushionAt)
// для карточек «Аналитики» и блоков годового отчёта.
suite(390, 'дни недели и подушка', () => {
  check('карточки на «Аналитике» отрисованы на фикстуре', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>{document.getElementById('grouped-fold').open=true});
    const got = await p.evaluate(() => ({
      wd: !!charts.weekday,
      sum: document.getElementById('weekday-summary').textContent,
      now: document.getElementById('cushion-now').textContent,
    }));
    eq(got.wd, true, 'график дней недели создан');
    eq(/Дешевле всего/.test(got.sum), true, 'строка-вывод про дешёвый день');
    eq(got.now.length > 0, true, 'плашка подушки не пустая');
  });

  check('_weekdayAvgs: среднее по дню недели, особые и удалённые вне', async p => {
    const got = await p.evaluate(() => {
      const saved = DB.expenses;
      DB.expenses = [
        {id:'w1', date:'2026-06-01', cat:1, catId:DB.catIds[1], amount:1000},               // Пн
        {id:'w2', date:'2026-06-08', cat:1, catId:DB.catIds[1], amount:3000},               // Пн
        {id:'w3', date:'2026-06-02', cat:1, catId:DB.catIds[1], amount:500, special:true},  // Вт — особая, вне
        {id:'w4', date:'2026-06-03', cat:1, catId:DB.catIds[1], amount:700, _deleted:true}, // Ср — удалена, вне
      ];
      const wd = _weekdayAvgs('2026-06-01', '2026-06-14'); // две полные недели Пн–Вс
      DB.expenses = saved;
      return {mon: wd.avgs[0], tue: wd.avgs[1], wed: wd.avgs[2], cnt: wd.counts[0]};
    });
    eq(got.cnt, 2, 'понедельников в периоде');
    eq(got.mon, 2000, '⌀ понедельника');
    eq(got.tue, 0, 'особая не вошла во вторник');
    eq(got.wed, 0, 'удалённая не вошла в среду');
  });

  check('_cushionAt: активы ÷ ⌀ расход завершённых месяцев', async p => {
    const got = await p.evaluate(() => {
      const series = {dates:['2026-06-20','2026-08-20'], bankSeries:[80000,100000], depSeries:[15000,15000], invSeries:[5000,5000]};
      const expBy = {'2026-06': 30000, '2026-07': 20000, '2026-08': 10000};
      const atEnd  = _cushionAt(series, expBy, '2026-08-31'); // авг завершён: окно июн–авг
      const midSep = _cushionAt(series, expBy, '2026-09-15'); // сен не завершён: то же окно
      const firstM = _cushionAt(series, expBy, '2026-06-30'); // один завершённый месяц — уже точка
      const early  = _cushionAt(series, expBy, '2026-06-15'); // ни одного завершённого месяца
      return {m1: atEnd && atEnd.months, m2: midSep && midSep.months, m0: firstM && firstM.months, early};
    });
    eq(got.m1, 6, 'подушка на конец августа'); // 120000 ÷ 20000
    eq(got.m2, 6, 'середина сентября считает по тем же завершённым месяцам');
    near(got.m0, 100000/30000, 'первый месяц истории виден', 0.01); // порог — 1 месяц
    eq(got.early, null, 'ни одного завершённого месяца — null');
  });

  check('пустые дни до первой траты не размывают средние дней недели', async p => {
    const got = await p.evaluate(() => {
      const saved = DB.expenses;
      DB.expenses = [
        {id:'w1', date:'2026-06-01', cat:1, catId:DB.catIds[1], amount:1000}, // Пн
        {id:'w2', date:'2026-06-08', cat:1, catId:DB.catIds[1], amount:3000}, // Пн
      ];
      // Аналитика зовёт с первого числа раннего месяца, отчёт — с даты первой
      // траты; движок обязан привести оба к одному началу
      const a = _weekdayAvgs('2026-04-01', '2026-06-14');
      const b = _weekdayAvgs('2026-06-01', '2026-06-14');
      DB.expenses = saved;
      return {aMon: a.avgs[0], bMon: b.avgs[0], aCnt: a.counts[0], bCnt: b.counts[0]};
    });
    eq(got.aCnt, got.bCnt, 'число понедельников совпало');
    eq(got.aMon, 2000, '⌀ понедельника без разбавления пустым апрелем-маем');
    eq(got.aMon, got.bMon, 'средние совпали');
  });
});

suite(390, 'копирование Apps Script', () => {
  check('одна кнопка копирует backend и Telegram-бота единым скриптом', async p => {
    const got = await p.evaluate(async () => {
      const core = await fetch('./apps-script/Code.gs').then(r => r.text());
      const telegram = await fetch('./apps-script/Telegram.gs').then(r => r.text());
      window._APPS_SCRIPT_CODE = '';
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async text => { copied = text; } },
      });
      await copyAppsScript();
      return { copied, core, telegram };
    });
    eq(got.copied, got.core + '\n' + got.telegram, 'в буфере полный скрипт одним текстом');
    new Function(got.copied);
  });

  check('syncToken подставляется в SECRET только в текст для копирования', async p => {
    const got = await p.evaluate(async () => {
      const previous = DB.syncToken;
      const token = 'тест " \\ \n next';
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async text => { copied = text; } },
      });
      try {
        DB.syncToken = token;
        await copyAppsScript();
        showScriptModal();
        const modal = document.getElementById('script-code-ta').value;
        closeModal('modal-script');
        const cached = window._APPS_SCRIPT_CODE;
        const withSecret = copied;
        DB.syncToken = '';
        await copyAppsScript();
        return {
          copied: withSecret, modal, cached, token,
          expected: 'const SECRET = ' + JSON.stringify(token) + ';',
          empty: copied.includes("const SECRET = '';"),
        };
      } finally {
        DB.syncToken = previous;
      }
    });
    eq(got.copied.includes(got.expected), true, 'clipboard содержит сериализованный SECRET');
    eq(got.modal, got.copied.replace(/\r\n/g, '\n'), 'fallback содержит тот же готовый код');
    eq(got.cached.includes(got.token), false, 'кэш исходника не содержит токен');
    eq(got.empty, true, 'пустой токен оставляет пустой SECRET');
    new Function(got.copied);
  });
});

// Секрет Apps Script скрыт звёздочками, а дата снимка принимает будущее:
// вечером 31-го вносят состояние на 1-е, и «🏷 грейс» обязан сохранить снимок
// за выбранную дату. С max=today() пикер молча ел будущую дату, и снимок
// уезжал на сегодня.
suite(390, 'секрет синка и дата снимка', () => {
  check('поле секрета — password, глаз переключает видимость', async p => {
    await p.evaluate(() => openSyncSettings());
    eq(await p.evaluate(() => document.getElementById('sync-token-input').type), 'password', 'тип поля при открытии');
    await p.evaluate(() => toggleSyncTokenVis(document.getElementById('sync-token-eye')));
    eq(await p.evaluate(() => document.getElementById('sync-token-input').type), 'text', 'после глаза секрет видно');
    await p.evaluate(() => { closeModal('modal-sync'); openSyncSettings(); });
    eq(await p.evaluate(() => document.getElementById('sync-token-input').type), 'password', 'повторное открытие снова прячет');
    await p.evaluate(() => closeModal('modal-sync'));
  });

  check('снимок сохраняется за будущую дату, «грейс» берёт введённую сумму', async p => {
    const got = await p.evaluate(() => {
      // старый баланс кредитки — именно его грейс подставлял вместо введённого,
      // пока «остаток банка» отсекался по today() и не видел будущий снимок
      DB.assets.push({ id: 'tst-alfa', date: '2026-01-01', bankName: 'Альфа-Банк', bank: 2, amount: 12000, updatedAt: 1 });
      const t = new Date(Date.now() + 86400000);
      const tomorrow = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      openEditAssetDate(tomorrow, true);
      const noMax = !document.getElementById('asset-edit-date').getAttribute('max');
      const idx = getAllBanks().indexOf('Альфа-Банк');
      const inp = document.getElementById('asset-edit-inp-' + idx);
      inp.value = '5 000';
      _tagCreditSnapshot('Альфа-Банк', 'grace');
      const rec = DB.assets.find(a => !a._deleted && a.bankName === 'Альфа-Банк' && a.date === tomorrow);
      const graceOpen = document.getElementById('modal-grace').classList.contains('open');
      const graceAmt = parseMoney(document.getElementById('grace-amount').value);
      closeModal('modal-grace');
      return { noMax, amount: rec ? rec.amount : null, graceOpen, graceAmt };
    });
    eq(got.noMax, true, 'у даты снимка нет max');
    eq(got.amount, 5000, 'снимок кредитки лёг на завтрашнюю дату');
    eq(got.graceOpen, true, 'модалка грейса открылась после сохранения');
    eq(got.graceAmt, 5000, 'в сумме грейса введённый баланс, а не старый');
  });
});

suite(390, 'чипы «банки / вклады / инвестиции» на графике накоплений', () => {
  const open = (p, stored) => p.evaluate(v => {
    localStorage.removeItem('assetsChartDeps');
    if (v === null) localStorage.removeItem('assetsChartParts'); else localStorage.setItem('assetsChartParts', v);
    window.showPage('assets', document.getElementById('nav-assets'));
  }, stored);
  const active = p => p.evaluate(() => ['banks', 'deps', 'inv']
    .filter(k => document.getElementById('acp-' + k).style.fontWeight === '600').join(','));
  const last = p => p.evaluate(() => { const d = charts.assets.data.datasets[0].data; return d[d.length - 1]; });
  const tap = (p, k) => p.evaluate(key => document.getElementById('acp-' + key).click(), k);
  const sums = p => p.evaluate(() => {
    const s = _buildAssetSeries(); const i = s.dates.length - 1;
    return { banks: s.bankSeries[i], deps: s.depSeries[i], inv: s.invSeries[i] };
  });

  check('по умолчанию три чипа видны и все включены', async p => {
    await open(p, null);
    eq(await isVisible(p, '#assets-chart-parts-toggle'), true, 'переключатель виден');
    const cells = await p.evaluate(() => [...document.querySelectorAll('#assets-chart-parts-toggle > button')]
      .filter(s => s.style.display !== 'none').map(s => s.textContent.trim()));
    eq(cells.join('|'), 'банки|вклады|инвестиции', 'состав чипов');
    eq(await active(p), 'banks,deps,inv', 'все включены');
    const s = await sums(p);
    near(await last(p), s.banks + s.deps + s.inv, 'последняя точка = банки + вклады + инвестиции', 2);
  });

  check('чипы выключаются независимо, линия пересчитывается', async p => {
    await open(p, null);
    const s = await sums(p);
    await tap(p, 'deps');
    eq(await active(p), 'banks,inv', 'после выключения вкладов');
    near(await last(p), s.banks + s.inv, 'без вкладов', 2);
    await tap(p, 'banks');
    eq(await active(p), 'inv', 'только инвестиции');
    near(await last(p), s.inv, 'одни инвестиции', 2);
    eq(await p.evaluate(() => localStorage.getItem('assetsChartParts')), 'inv', 'выбор сохранён на устройстве');
  });

  check('последний включённый чип выключить нельзя', async p => {
    await open(p, 'deps');
    eq(await active(p), 'deps', 'стартовое состояние');
    await tap(p, 'deps');
    eq(await active(p), 'deps', 'чип остался включённым');
    const s = await sums(p);
    near(await last(p), s.deps, 'линия по-прежнему одни вклады', 2);
  });

  check('старый тумблер «только банки» переезжает в чипы', async p => {
    await p.evaluate(() => { localStorage.removeItem('assetsChartParts'); localStorage.setItem('assetsChartDeps', '0');
      window.showPage('assets', document.getElementById('nav-assets')); });
    eq(await active(p), 'banks', 'явный выбор «банки» сохранён');
    await p.evaluate(() => { localStorage.setItem('assetsChartDeps', '1');
      window.showPage('assets', document.getElementById('nav-assets')); });
    eq(await active(p), 'banks,deps,inv', '«+вклады·инвест» → всё включено');
    await p.evaluate(() => { localStorage.removeItem('assetsChartDeps'); localStorage.removeItem('assetsChartParts'); });
  });
}, { demo: true });

// «Списать из банка» у инвестсчёта не пишет одинокую запись банка (v1.80.6):
// она плодила лишнюю дату в истории. Перевод живёт в пополнении (c.bank) и
// вычитается из остатка банка, пока банк не получит запись на эту дату или позже.
suite(390, 'перевод в инвестсчёт ждёт снимка банка', () => {
  const run = (p, mode) => p.evaluate(m => {
    const savedA = JSON.stringify(DB.assets), savedI = JSON.stringify(DB.investments || []);
    const t = today();
    // банк с самой крупной записью до сегодняшнего дня — он точно виден в списке
    const bank = DB.banks.map(b => ({ b, v: _lastKnownAmount(b, '9999') || 0,
      old: DB.assets.some(a => !a._deleted && a.bankName === b && a.date < t) }))
      .filter(x => x.old).sort((x, y) => y.v - x.v)[0].b;
    DB.assets = DB.assets.filter(a => !(a.bankName === bank && a.date >= t));
    if (m === 'direct') _bankAdjust(bank, t, 0);
    const prev = _lastKnownAmount(bank, t);
    const nAssets = DB.assets.length;
    const totalBefore = _buildAssetSeries([t]).bankSeries[0];
    const nDates = _buildAssetSeries().dates.length;
    openInvestModal();
    document.getElementById('invest-name').value = 'ПИФ тест';
    document.getElementById('invest-invested').value = '30000';
    document.getElementById('invest-value').value = '30000';
    const sel = document.getElementById('invest-src-bank');
    const opts = [...sel.options].map(o => o.value);
    sel.value = m === 'none' ? '' : bank;
    saveInvestment();
    const inv = DB.investments.find(x => x.name === 'ПИФ тест' && !x._deleted);
    const res = { opts, banks: DB.banks.slice(), prev, added: DB.assets.length - nAssets,
      invested: inv ? invInvested(inv, t) : null, cBank: inv ? (inv.contributions[0].bank || '') : null,
      bank, drop: totalBefore - _buildAssetSeries([t]).bankSeries[0],
      known: _lastKnownAmount(bank, t), newDates: _buildAssetSeries().dates.length - nDates,
      hint: [...document.querySelectorAll('#assets-list .pend-line')].map(e => e.textContent).join('|') };
    // следующий снимок: подставленный остаток уже за вычетом перевода
    DB.assets = DB.assets.filter(a => !(a.bankName === bank && a.date >= t));
    openEditAssetDate(t, true);
    const inp = document.getElementById('asset-edit-inp-' + getAllBanks().indexOf(bank));
    res.prefill = Number(inp.value.replace(/[^\d-]/g, ''));
    res.tag = (inp.parentElement.querySelector('.carried-tag') || {}).textContent || '';
    closeModal('modal-asset-edit');
    // вернуть базу как была — сюиты делят одну страницу
    DB.assets = JSON.parse(savedA); DB.investments = JSON.parse(savedI);
    saveDB(); renderAssets();
    return res;
  }, mode);

  check('в селекте «не списывать» и все дебетовые банки', async p => {
    const r = await run(p, 'none');
    eq(r.opts.join('|'), [''].concat(r.banks).join('|'), 'состав селекта');
    eq(r.added, 0, 'записей активов не появилось');
    eq(r.cBank, '', 'банк в пополнении не записан');
    eq(r.drop, 0, 'ряд банков не изменился');
    eq(r.prefill, r.prev, 'в снимок подставлен прежний остаток');
  });

  check('снимка на дату нет — запись банка не создаётся, перевод ждёт', async p => {
    const r = await run(p, 'deferred');
    eq(r.added, 0, 'записей активов не появилось');
    eq(r.known, r.prev, 'последняя запись банка не тронута');
    eq(r.cBank, r.bank, 'банк записан в пополнении');
    eq(r.newDates, 0, 'снимок инвестсчёта не добавил строку в историю');
    eq(r.drop, 30000, 'ряд банков уменьшен — сумма не задвоена с инвестициями');
    eq(r.hint.includes('войдёт в следующий снимок'), true, 'строка банка подписана');
    eq(r.prefill, r.prev - 30000, 'в снимок подставлен остаток за вычетом перевода');
    eq(r.tag.includes('с переводом'), true, 'подставленное подписано');
  });

  check('снимок на дату есть — правится он, второй раз не вычитается', async p => {
    const r = await run(p, 'direct');
    eq(r.added, 0, 'новых записей нет');
    eq(r.known, r.prev - 30000, 'запись банка уменьшена');
    eq(r.drop, 30000, 'ряд банков уменьшен ровно один раз');
    eq(r.hint, '', 'ожидающих переводов нет');
  });
}, { demo: true });

suite(390, 'связь доходов с инвестсчетами', () => {
  const reset = p => p.evaluate(() => {
    DB.incomes = [];
    DB.incomeTags = ['Купон'];
    DB.incomeTagOrder = ['Купон'];
    DB.investments = [
      {id:'inv-test',name:'Тестовый счёт',snapshots:{[today()]:1000.55},contributions:[],updatedAt:1},
      {id:'inv-second',name:'Второй счёт',snapshots:{[today()]:2000},contributions:[],updatedAt:1},
      {id:'inv-deleted',name:'Удалённый счёт',snapshots:{[today()]:0},contributions:[],_deleted:true,updatedAt:1}
    ];
  });

  check('доход можно связать с текущим или архивным инвестсчётом', async p => {
    await reset(p);
    const r = await p.evaluate(() => {
      openAddIncome();
      const sel = document.getElementById('inc-investment');
      const options = [...sel.options].map(o=>o.value).join('|');
      document.getElementById('inc-source').value = 'Купон ОФЗ';
      setMoneyInput('inc-amount',50.25);
      sel.value = 'inv-test';
      saveIncome();
      return {options,count:DB.incomes.length,invId:DB.incomes[0].invId,amount:DB.incomes[0].amount};
    });
    eq(r.options,'|inv-second|inv-test','пустой вариант и два неудалённых счёта по имени');
    eq(r.count,1,'создан один доход'); eq(r.invId,'inv-test','связь сохранена'); near(r.amount,50.25,'копейки сохранены',0.001);
  });

  check('редактирование меняет и очищает связь без новой записи', async p => {
    await reset(p);
    const r = await p.evaluate(() => {
      DB.incomes = [{id:'inc-test',source:'Купон',amount:50.25,date:today(),comment:'',tag:'Купон',invId:'inv-test',_deleted:false,updatedAt:1}];
      editIncome('inc-test');
      const initial = document.getElementById('inc-investment').value;
      document.getElementById('inc-investment').value = 'inv-second';
      saveIncome();
      const changed = {...DB.incomes[0]};
      editIncome('inc-test');
      document.getElementById('inc-investment').value = '';
      saveIncome();
      return {initial,changed,count:DB.incomes.length,cleared:DB.incomes[0].invId};
    });
    eq(r.initial,'inv-test','существующая связь подставлена');
    eq(r.changed.invId,'inv-second','связь изменена'); eq(r.changed.updatedAt>1,true,'updatedAt обновлён');
    eq(r.count,1,'запись не продублирована'); eq(!r.cleared,true,'пустой выбор очищает связь');
  });

  check('обычный доход остаётся без связи, недоступный выбранный счёт сохраняется', async p => {
    await reset(p);
    const r = await p.evaluate(() => {
      openAddIncome();
      document.getElementById('inc-source').value = 'Зарплата';
      setMoneyInput('inc-amount',1000);
      saveIncome();
      const ordinary = DB.incomes[0].invId;
      DB.incomes[0].invId = 'inv-deleted';
      editIncome(DB.incomes[0].id);
      const sel = document.getElementById('inc-investment');
      return {ordinary,selected:sel.value,label:sel.selectedOptions[0].textContent};
    });
    eq(!r.ordinary,true,'обычный доход без invId'); eq(r.selected,'inv-deleted','выбранный удалённый счёт сохранён');
    eq(r.label.includes('Удалённый счёт'),true,'недоступный счёт подписан');
  });
});

suite(390, 'вывод инвестиций и исправление сумм', () => {
  const reset = (p, direct = false) => p.evaluate(direct => {
    const td = today();
    DB.banks = ['Тестовый банк'];
    DB.assets = [{id:'inv-bank',bankName:DB.banks[0],date:direct?td:'2020-01-01',amount:5000,updatedAt:1}];
    DB.deposits = [];
    DB.investments = [{id:'inv-test',name:'Тестовый счёт',snapshots:{[td]:1000.55},
      contributions:[{id:'inv-initial',date:'2020-01-01',amount:800.25,updatedAt:1}],updatedAt:1}];
    showPage('investments');
  }, direct);
  const withdraw = (p, amount) => p.evaluate(amount => {
    openInvContribution('inv-test', -1);
    setMoneyInput('inv-contrib-amount', amount);
    document.getElementById('inv-contrib-bank').value = DB.banks[0];
    saveInvContribution();
    return {value:invValueAt(DB.investments[0],today()), bank:_bankPending(DB.banks[0],'2020-01-01',today())};
  }, amount);

  check('частичный вывод после снимка сегодня уменьшает остаток до копеек', async p => {
    await reset(p);
    const r = await withdraw(p, 250.25);
    near(r.value,750.30,'остаток после частичного вывода',0.001);
    near(r.bank,250.25,'перевод ждёт снимка банка',0.001);
  });
  check('полный вывод обнуляет счёт и зачисляет точную сумму в банк один раз', async p => {
    await reset(p,true);
    const r = await p.evaluate(() => {
      openInvContribution('inv-test',-1); setInvWithdrawMode('all');
      document.getElementById('inv-contrib-bank').value = DB.banks[0];
      saveInvContribution();
      const v = DB.investments[0];
      return {value:invValueAt(v,today()), bank:DB.assets[0].amount, flows:v.contributions.length,
        profit:invValueAt(v,today())-invInvested(v,today()),deleted:!!v._deleted};
    });
    eq(r.value,0,'остаток'); near(r.bank,6000.55,'банк',0.001);
    eq(r.flows,2,'история сохранена'); eq(r.deleted,false,'счёт сохранён');
    near(r.profit,200.30,'полученная прибыль сохранена',0.001);
  });
  check('полный вывод создаёт доход с прибылью и тегом Инвестиции', async p => {
    await reset(p,true);
    const r = await p.evaluate(() => {
      DB.incomes = [];
      const before = DB.incomes.length;
      openInvContribution('inv-test',-1); setInvWithdrawMode('all');
      const shown = getComputedStyle(document.getElementById('inv-close-income-grp')).display !== 'none';
      const checked = document.getElementById('inv-close-to-income').checked;
      saveInvContribution();
      const added = DB.incomes.slice(before), inc = added[0] || {};
      return {shown,checked,count:added.length,amount:inc.amount,date:inc.date,source:inc.source,tag:inc.tag,invId:inc.invId,
        tags:DB.incomeTags.filter(t=>t==='Инвестиции').length,
        order:DB.incomeTagOrder.filter(t=>t==='Инвестиции').length,
        meta:!!(DB.listsMeta.incomeTags && DB.listsMeta.incomeTagOrder)};
    });
    eq(r.shown,true,'галочка показана'); eq(r.checked,true,'галочка включена по умолчанию');
    eq(r.count,1,'добавлен один доход'); near(r.amount,200.30,'прибыль до копеек',0.001);
    eq(r.date,await p.evaluate(()=>today()),'дата вывода');
    eq(r.source,'Прибыль по инвестициям Тестовый счёт','источник'); eq(r.tag,'Инвестиции','тег дохода'); eq(r.invId,'inv-test','доход связан со счётом');
    eq(r.tags,1,'тег добавлен один раз'); eq(r.order,1,'тег добавлен в порядок списания'); eq(r.meta,true,'списки помечены для синка');
  });
  check('связанный купон вычитается из прибыли при полном выводе', async p => {
    await reset(p,true);
    const r = await p.evaluate(() => {
      DB.incomes = [{id:'coupon',source:'Купон ОФЗ',amount:50.25,date:today(),comment:'',tag:'Купон',invId:'inv-test',_deleted:false,updatedAt:1}];
      openInvContribution('inv-test',-1); setInvWithdrawMode('all');
      const preview = document.getElementById('inv-close-profit').textContent;
      saveInvContribution();
      return {preview,count:DB.incomes.length,amount:DB.incomes[1].amount,invId:DB.incomes[1].invId};
    });
    eq(r.preview.includes('200,3') && r.preview.includes('50,25') && r.preview.includes('150,05'),true,'показаны прибыль, вычет и остаток');
    eq(r.count,2,'добавлен только остаток'); near(r.amount,150.05,'неучтённая прибыль',0.001); eq(r.invId,'inv-test','остаток тоже связан со счётом');
  });
  check('полностью и избыточно учтённая прибыль не создаёт доход или тег', async p => {
    const run = async amount => {
      await reset(p,true);
      return p.evaluate(amount => {
        DB.incomes = [{id:'coupon',source:'Купон',amount,date:today(),comment:'',tag:'Купон',invId:'inv-test',_deleted:false,updatedAt:1}];
        DB.incomeTags = ['Купон']; DB.incomeTagOrder = ['Купон'];
        openInvContribution('inv-test',-1); setInvWithdrawMode('all');
        const disabled = document.getElementById('inv-close-to-income').disabled;
        const tagHidden = document.getElementById('inv-close-tag-grp').style.display === 'none';
        saveInvContribution();
        return {disabled,tagHidden,count:DB.incomes.length,tags:DB.incomeTags.join('|'),order:DB.incomeTagOrder.join('|')};
      }, amount);
    };
    for(const amount of [200.30,250]){
      const r = await run(amount);
      eq(r.disabled,true,'галочка недоступна'); eq(r.tagHidden,true,'тег скрыт'); eq(r.count,1,'новый доход не создан');
      eq(r.tags,'Купон','справочник тегов не изменён'); eq(r.order,'Купон','порядок тегов не изменён');
    }
  });
  check('при закрытии вычитаются только подходящие связанные доходы', async p => {
    for(const kind of ['unlinked','other','deleted','future']){
      await reset(p,true);
      const r = await p.evaluate(kind => {
        const inc = {id:'inc-'+kind,source:'Купон',amount:50,date:today(),comment:'',tag:'Купон',invId:'inv-test',_deleted:false,updatedAt:1};
        if(kind==='unlinked') delete inc.invId;
        if(kind==='other') inc.invId = 'inv-other';
        if(kind==='deleted'){ inc._deleted = true; inc.amount = 0; }
        if(kind==='future') inc.date = '2999-01-01';
        DB.incomes = [inc];
        openInvContribution('inv-test',-1); setInvWithdrawMode('all'); saveInvContribution();
        return {count:DB.incomes.length,amount:DB.incomes[1].amount};
      }, kind);
      eq(r.count,2,kind+': добавлена полная прибыль'); near(r.amount,200.30,kind+': посторонний доход не вычтен',0.001);
    }
  });
  check('повторное закрытие записывает только новую прибыль', async p => {
    await reset(p,true);
    const r = await p.evaluate(() => {
      DB.incomes = [];
      openInvContribution('inv-test',-1); setInvWithdrawMode('all'); saveInvContribution();
      openInvContribution('inv-test',1); setMoneyInput('inv-contrib-amount',1000); saveInvContribution();
      openInvSnapshot('inv-test'); setMoneyInput('inv-snap-value',1200); saveInvSnapshot();
      openInvContribution('inv-test',-1); setInvWithdrawMode('all'); saveInvContribution();
      return {amounts:DB.incomes.map(i=>i.amount),invIds:DB.incomes.map(i=>i.invId)};
    });
    eq(r.amounts.length,2,'два дохода за два цикла'); near(r.amounts[0],200.30,'первый результат',0.001); near(r.amounts[1],200,'только новый остаток',0.001);
    eq(r.invIds.join('|'),'inv-test|inv-test','обе записи связаны со счётом');
  });
  check('частичный вывод и неположительный результат не создают доход', async p => {
    await reset(p,true);
    const r = await p.evaluate(() => {
      const run = (value,all,amount) => {
        DB.investments = [{id:'inv-test',name:'Тестовый счёт',snapshots:{[today()]:value},
          contributions:[{id:'inv-initial',date:'2020-01-01',amount:800.25,updatedAt:1}],updatedAt:1}];
        DB.incomes = [];
        openInvContribution('inv-test',-1);
        if(all) setInvWithdrawMode('all'); else setMoneyInput('inv-contrib-amount',amount);
        const hidden = document.getElementById('inv-close-income-grp').style.display === 'none';
        const tagHidden = document.getElementById('inv-close-tag-grp').style.display === 'none';
        saveInvContribution();
        return {hidden,tagHidden,count:DB.incomes.length};
      };
      return {partial:run(1000.55,false,250.25),loss:run(700,true),zero:run(800.25,true)};
    });
    eq(r.partial.hidden,true,'при частичном выводе блок скрыт'); eq(r.partial.count,0,'частичный вывод без дохода');
    eq(r.loss.tagHidden,true,'при убытке тег скрыт'); eq(r.loss.count,0,'убыток не записан');
    eq(r.zero.tagHidden,true,'при нуле тег скрыт'); eq(r.zero.count,0,'нулевой результат не записан');
  });
  check('галочка отключает доход и создание тега', async p => {
    await reset(p,true);
    const r = await p.evaluate(() => {
      const before = {incomes:DB.incomes.length,tags:JSON.stringify(DB.incomeTags),order:JSON.stringify(DB.incomeTagOrder)};
      openInvContribution('inv-test',-1); setInvWithdrawMode('all');
      document.getElementById('inv-close-to-income').checked = false;
      saveInvContribution();
      return {before,after:{incomes:DB.incomes.length,tags:JSON.stringify(DB.incomeTags),order:JSON.stringify(DB.incomeTagOrder)},
        value:invValueAt(DB.investments[0],today()),flows:DB.investments[0].contributions.length};
    });
    eq(r.after.incomes,r.before.incomes,'доход не добавлен'); eq(r.after.tags,r.before.tags,'теги не изменены');
    eq(r.after.order,r.before.order,'порядок не изменён'); eq(r.value,0,'счёт всё же закрыт'); eq(r.flows,2,'вывод сохранён');
  });
  check('задний полный вывод до более позднего снимка не создаёт доход', async p => {
    await reset(p,true);
    const r = await p.evaluate(() => {
      const v = DB.investments[0]; v.snapshots = {'2020-01-01':800.25,[today()]:1000.55}; DB.incomes = [];
      openInvContribution(v.id,-1); setInvWithdrawMode('all');
      document.getElementById('inv-contrib-date').value = '2020-01-01'; updateInvWithdrawal();
      const tagHidden = document.getElementById('inv-close-tag-grp').style.display === 'none';
      saveInvContribution();
      return {tagHidden,count:DB.incomes.length,value:invValueAt(v,today())};
    });
    eq(r.tagHidden,true,'текущего закрытия нет, тег скрыт'); eq(r.count,0,'доход не создан'); eq(r.value,1000.55,'поздний снимок сохранён');
  });
  check('существующий тег не дублируется, выбранный тег сохраняется', async p => {
    await reset(p,true);
    const existing = await p.evaluate(() => {
      DB.incomes = []; DB.incomeTags = ['Проценты','Инвестиции']; DB.incomeTagOrder = ['Проценты','Инвестиции'];
      openInvContribution('inv-test',-1); setInvWithdrawMode('all'); saveInvContribution();
      return DB.incomeTags.filter(t=>t==='Инвестиции').length;
    });
    await reset(p,true);
    const custom = await p.evaluate(() => {
      DB.incomes = []; DB.incomeTags = ['Проценты']; DB.incomeTagOrder = [];
      openInvContribution('inv-test',-1); setInvWithdrawMode('all');
      document.getElementById('inv-close-income-tag').value = 'Проценты'; saveInvContribution();
      return {tag:DB.incomes[0].tag,tags:DB.incomeTags.filter(t=>t==='Инвестиции').length,
        order:DB.incomeTagOrder.filter(t=>t==='Инвестиции').length};
    });
    eq(existing,1,'существующий тег не продублирован'); eq(custom.tag,'Проценты','выбран другой тег');
    eq(custom.tags,1,'тег по умолчанию добавлен'); eq(custom.order,1,'порядок списания обновлён');
  });
  check('новый снимок поглощает прежний вывод, следующий вывод учитывается сразу', async p => {
    await reset(p); await withdraw(p,250.25);
    await p.evaluate(() => { openInvSnapshot('inv-test'); setMoneyInput('inv-snap-value',760.30); saveInvSnapshot(); });
    const r = await withdraw(p,50);
    near(r.value,710.30,'без повторного вычитания первого вывода',0.001);
  });
  check('ноль стоимости сохраняется, пустое поле не обнуляет счёт', async p => {
    await reset(p);
    const r = await p.evaluate(() => {
      openInvSnapshot('inv-test'); setMoneyInput('inv-snap-value',''); saveInvSnapshot();
      const afterEmpty = invValueAt(DB.investments[0],today());
      setMoneyInput('inv-snap-value',0); saveInvSnapshot();
      return {afterEmpty,afterZero:invValueAt(DB.investments[0],today())};
    });
    near(r.afterEmpty,1000.55,'пустая стоимость отклонена',0.001); eq(r.afterZero,0,'нулевая стоимость');
  });
  check('исправление и удаление вывода меняют остаток и банк на разницу', async p => {
    await reset(p,true); await withdraw(p,250.25);
    const r = await p.evaluate(() => {
      const v = DB.investments[0], c = v.contributions.find(c=>c.amount<0);
      openInvestModal(v.id);
      const edit = document.querySelector('#inv-contribs-list button[aria-label="Изменить сумму"]');
      edit.click(); setMoneyInput('inv-contrib-amount',100.10); saveInvContribution();
      const edited = {value:invValueAt(v,today()),bank:DB.assets[0].amount,amount:c.amount};
      deleteInvContribution(v.id,c.id);
      return {edited,value:invValueAt(v,today()),bank:DB.assets[0].amount};
    });
    near(r.edited.value,900.45,'исправленный остаток',0.001);
    near(r.edited.bank,5100.10,'банк исправлен на разницу',0.001);
    near(r.edited.amount,-100.10,'сумма операции',0.001);
    near(r.value,1000.55,'удаление возвращает остаток',0.001); eq(r.bank,5000,'банк после удаления');
  });
  check('редактирование снимка сохраняет последующий вывод', async p => {
    await reset(p); await withdraw(p,250.25);
    const r = await p.evaluate(() => {
      openInvestModal('inv-test');
      document.querySelector('#inv-snaps-list button[aria-label="Изменить стоимость"]').click();
      setMoneyInput('inv-snap-value',1100.55); saveInvSnapshot();
      return invValueAt(DB.investments[0],today());
    });
    near(r,850.30,'новая стоимость минус последующий вывод',0.001);
  });
  check('legacy-снимок включает старые операции той же даты, новые пополнения видны', async p => {
    await reset(p);
    const r = await p.evaluate(() => {
      const v = DB.investments[0];
      v.contributions.push({id:'old-same-day',date:today(),amount:200,updatedAt:1});
      const legacy = invValueAt(v,today());
      openInvContribution(v.id,1); setMoneyInput('inv-contrib-amount',10.25); saveInvContribution();
      return {legacy,now:invValueAt(v,today())};
    });
    near(r.legacy,1000.55,'старый снимок без изменений',0.001);
    near(r.now,1010.80,'новое пополнение учтено',0.001);
  });
  check('вывод больше остатка отклоняется без изменения банка и истории', async p => {
    await reset(p,true); await withdraw(p,1001);
    const r = await p.evaluate(() => ({count:DB.investments[0].contributions.length,bank:DB.assets[0].amount}));
    eq(r.count,1,'история не изменена'); eq(r.bank,5000,'банк не изменён');
  });
  check('правка отложенного перевода и его удаление не создают снимки банка', async p => {
    await reset(p); await withdraw(p,250.25);
    const r = await p.evaluate(() => {
      const v=DB.investments[0], c=v.contributions.find(c=>c.amount<0);
      openInvContribution(v.id,-1,c.id); setMoneyInput('inv-contrib-amount',125.10); saveInvContribution();
      const pending=_bankPending(DB.banks[0],'2020-01-01',today());
      deleteInvContribution(v.id,c.id);
      return {pending,after:_bankPending(DB.banks[0],'2020-01-01',today()),records:DB.assets.length};
    });
    near(r.pending,125.10,'ожидающая сумма исправлена',0.001); eq(r.after,0,'перевод отменён'); eq(r.records,1,'новых снимков нет');
  });
  check('редактирование пополнения меняет банк, последующий абсолютный снимок сохраняется', async p => {
    await reset(p,true);
    const r=await p.evaluate(() => {
      const v=DB.investments[0];
      openInvContribution(v.id,1); setMoneyInput('inv-contrib-amount',100.10);
      document.getElementById('inv-contrib-bank').value=DB.banks[0]; saveInvContribution();
      const c=v.contributions.find(c=>c.id!=='inv-initial');
      openInvContribution(v.id,1,c.id); setMoneyInput('inv-contrib-amount',200.20); saveInvContribution();
      const before=invValueAt(v,today());
      openInvSnapshot(v.id); setMoneyInput('inv-snap-value',1300.75); saveInvSnapshot();
      openInvContribution(v.id,1,c.id); setMoneyInput('inv-contrib-amount',150.15); saveInvContribution();
      return {before,after:invValueAt(v,today()),bank:DB.assets[0].amount};
    });
    near(r.before,1200.75,'новое пополнение исправлено',0.001);
    near(r.after,1300.75,'абсолютная стоимость не изменена правкой прежнего потока',0.001);
    near(r.bank,4849.85,'банк учитывает только исправленную сумму',0.001);
  });
  check('состав снимка сохраняется в payload и после сериализации', async p => {
    await reset(p); await withdraw(p,250.25);
    const r=await p.evaluate(() => {
      DB.investments=JSON.parse(JSON.stringify(buildPayload().investments));
      return invValueAt(DB.investments[0],today());
    });
    near(r,750.30,'остаток после восстановления payload',0.001);
  });
  check('полный вывод пересчитывается при смене даты', async p => {
    await reset(p);
    const r=await p.evaluate(() => {
      const v=DB.investments[0]; v.snapshots['2020-01-01']=800.25;
      openInvContribution(v.id,-1); setInvWithdrawMode('all');
      const current=parseMoney(document.getElementById('inv-contrib-amount').value);
      const date=document.getElementById('inv-contrib-date'); date.value='2020-01-01'; date.dispatchEvent(new Event('change'));
      const historical=parseMoney(document.getElementById('inv-contrib-amount').value);
      saveInvContribution();
      return {current,historical,then:invValueAt(v,'2020-01-01'),now:invValueAt(v,today())};
    });
    near(r.current,1000.55,'сумма сегодня',0.001); near(r.historical,800.25,'сумма выбранной даты',0.001);
    eq(r.then,0,'остаток в дату вывода'); near(r.now,1000.55,'более поздний снимок авторитетен',0.001);
  });
  check('правка или удаление пополнения не допускает минус после последующего вывода', async p => {
    await reset(p);
    const r=await p.evaluate(() => {
      const v=DB.investments[0]; v.snapshots={'2020-01-01':1000};
      v.contributions=[{id:'initial',date:'2020-01-01',amount:1000},
        {id:'topup',date:'2020-01-02',amount:500},{id:'out',date:'2020-01-03',amount:-1500}];
      openInvContribution(v.id,1,'topup'); setMoneyInput('inv-contrib-amount',100); saveInvContribution();
      const edited=v.contributions.find(c=>c.id==='topup').amount;
      deleteInvContribution(v.id,'topup');
      return {edited,deleted:!!v.contributions.find(c=>c.id==='topup')._deleted,value:invValueAt(v,today())};
    });
    eq(r.edited,500,'уменьшение пополнения отклонено'); eq(r.deleted,false,'удаление отклонено'); eq(r.value,0,'остаток не ушёл в минус');
  });
  check('исправление снимка и вывод задним числом не допускают последующий минус', async p => {
    await reset(p);
    const r=await p.evaluate(() => {
      const v=DB.investments[0]; v.snapshots={'2020-01-01':1000};
      v.contributions=[{id:'initial',date:'2020-01-01',amount:1000},{id:'out',date:'2020-01-03',amount:-1000}];
      openInvSnapshot(v.id,'2020-01-01'); setMoneyInput('inv-snap-value',500); saveInvSnapshot();
      const snapshot=v.snapshots['2020-01-01'];
      closeModal('modal-inv-snap'); openInvContribution(v.id,-1);
      document.getElementById('inv-contrib-date').value='2020-01-02'; setMoneyInput('inv-contrib-amount',100); saveInvContribution();
      return {snapshot,flows:v.contributions.length,value:invValueAt(v,today())};
    });
    eq(r.snapshot,1000,'исправление снимка отклонено'); eq(r.flows,2,'новый вывод отклонён'); eq(r.value,0,'остаток сохранён');
  });
  check('запятая и точка без цифр не считаются нулевой стоимостью', async p => {
    await reset(p);
    const r=await p.evaluate(() => {
      openInvSnapshot('inv-test');
      return [',','.'].map(raw=>{document.getElementById('inv-snap-value').value=raw;saveInvSnapshot();return invValueAt(DB.investments[0],today());});
    });
    r.forEach(value=>near(value,1000.55,'ввод без цифр отклонён',0.001));
  });
});

for(const width of [390,1600]) suite(width, 'архив инвестсчетов', () => {
  const seed = p => p.evaluate(() => {
    uiSet('showArchivedInvs','0');
    DB.banks=['Тестовый банк']; DB.deposits=[];
    DB.assets=[{id:'bank-old',bankName:DB.banks[0],date:'2020-01-01',amount:5000},
      {id:'bank-now',bankName:DB.banks[0],date:today(),amount:5000}];
    DB.investments=[
      {id:'gain',name:'Закрытый <прибыль>',snapshots:{'2020-01-01':1000,'2020-02-01':1200},
        contributions:[{id:'g-in',date:'2020-01-01',amount:1000},{id:'g-out',date:'2020-02-02',amount:-1200}]},
      {id:'loss',name:'Закрытый убыток',snapshots:{'2020-01-01':1000,'2020-02-01':800},
        contributions:[{id:'l-in',date:'2020-01-01',amount:1000},{id:'l-out',date:'2020-02-02',amount:-800},
          {id:'deleted',date:'2020-02-01',amount:999,_deleted:true},{id:'future',date:'2099-01-01',amount:999}]},
      {id:'active',name:'Рабочий',snapshots:{'2020-01-01':1000,[today()]:500},
        contributions:[{id:'a-in',date:'2020-01-01',amount:1000},{id:'a-out',date:'2020-02-02',amount:-800}]}
    ];
    showPage('investments');
  });
  const money = (p,sel) => p.$eval(sel,el=>Number(el.textContent.replace(/[^\d,.-]/g,'').replace(',','.')));
  check('старые нулевые счета убраны из текущих, архив по умолчанию свёрнут',async p=>{
    await seed(p);
    eq(await p.$$eval('#investments-list .chart-card',els=>els.length),1,'текущая карточка одна');
    eq(await p.$eval('#investments-list',el=>el.textContent.includes('Закрытый')),false,'архивных названий в текущих нет');
    eq(await isVisible(p,'#investments-archive-list'),false,'архив свёрнут');
    eq(await p.$eval('#investments-archive-toggle',el=>el.getAttribute('aria-expanded')),'false','aria-expanded');
    eq(await money(p,'#investments-total-now'),500,'текущая стоимость');
  });
  check('архив показывает внесено, выведено и прибыль или убыток без годовых',async p=>{
    await p.click('#investments-archive-toggle');
    eq(await isVisible(p,'#investments-archive-list'),true,'архив раскрыт');
    eq(await p.evaluate(()=>uiGet('showArchivedInvs')),'1','выбор сохранён на устройстве');
    eq(await money(p,'[data-inv-id="gain"] .inv-cash-in'),1000,'внесено');
    eq(await money(p,'[data-inv-id="gain"] .inv-cash-out'),1200,'выведено');
    eq(await money(p,'[data-inv-id="gain"] .inv-cash-result'),200,'прибыль');
    eq(await money(p,'[data-inv-id="loss"] .inv-cash-result'),-200,'убыток, удалённые/будущие потоки исключены');
    eq(await p.$eval('#investments-archive-list',el=>/годовых|вложено/.test(el.textContent)),false,'нет годовых и отрицательного вложено');
    eq(await p.$eval('[data-inv-id="gain"]',el=>el.textContent.includes('Закрытый <прибыль>')),true,'название экранировано');
    eq(await p.$eval('[data-inv-id="gain"]',el=>el.querySelector('прибыль')===null),true,'название не стало HTML');
    eq(await money(p,'[data-inv-id="active"] .inv-cash-in'),1000,'активный счёт тоже показывает все внесённые деньги');
  });
  check('архив не меняет историю, ожидающие переводы и живые записи',async p=>{
    const r=await p.evaluate(()=>{
      const v=DB.investments.find(v=>v.id==='gain'); v.contributions[1].bank=DB.banks[0];
      DB.assets=DB.assets.filter(a=>a.id!=='bank-now');
      const before=JSON.stringify(_buildAssetSeries(['2020-01-01','2020-02-01','2020-02-02']));
      toggleArchivedInvs();toggleArchivedInvs();
      const after=JSON.stringify(_buildAssetSeries(['2020-01-01','2020-02-01','2020-02-02']));
      return {same:before===after,values:_buildAssetSeries(['2020-01-01','2020-02-01','2020-02-02']).invSeries,
        pending:_bankPending(DB.banks[0],'2020-01-01',today()),deleted:!!v._deleted,count:DB.investments.length};
    });
    eq(r.same,true,'история не меняется'); eq(r.values.join(','),'3000,3000,200','исторические стоимости сохранены');
    eq(r.pending,1200,'ожидающее зачисление сохраняется'); eq(r.deleted,false,'архив не является удалением');eq(r.count,3,'записи сохранены');
  });
  check('текущие активы и счётчик исключают архив, история доступна из карточки',async p=>{
    await p.evaluate(()=>showPage('assets',document.getElementById('nav-assets')));
    eq(await p.$eval('#asset-invest-list',el=>el.textContent.includes('Закрытый')),false,'архивных строк в текущих активах нет');
    eq(await p.$eval('#invest-btn-count',el=>el.textContent.trim()),'· 1','счётчик только текущих');
    await p.evaluate(()=>{showPage('investments');document.querySelector('[data-inv-id="gain"] .inv-archive-open').click();});
    eq(await isVisible(p,'#modal-investment'),true,'история открывается');
    eq(await p.$$eval('#inv-contribs-list button[aria-label="Изменить сумму"]',els=>els.length),2,'старые операции редактируются');
    await p.evaluate(()=>closeModal('modal-investment'));
  });
  check('пополнение архива возвращает счёт в текущие, отрицательный остаток не скрывается',async p=>{
    await p.evaluate(()=>{openInvContribution('gain',1);setMoneyInput('inv-contrib-amount',50.25);saveInvContribution();
      DB.investments.push({id:'negative',name:'Ошибка остатка',snapshots:{[today()]:-100},contributions:[]});
      renderInvestments();renderAssets();});
    eq(await p.$$eval('#investments-list .chart-card',els=>els.length),3,'вернувшийся, рабочий и отрицательный счёт');
    eq(await p.$$eval('#investments-archive-list .chart-card',els=>els.length),1,'в архиве остался только убыток');
    eq(await money(p,'#investments-list [data-inv-id="gain"] .inv-current-value'),50.25,'точный остаток после пополнения');
    eq(await p.$eval('#investments-list',el=>el.textContent.includes('Ошибка остатка')),true,'ошибка остатка видна');
  });
  check('без текущих счетов годовая ставка скрыта, архив доступен, приватность сохранена',async p=>{
    await seed(p);
    await p.evaluate(()=>{DB.investments=DB.investments.filter(v=>v.id!=='active');setPrivacyMode(true);renderInvestments();});
    eq(await isVisible(p,'#investments-rate'),false,'нет ставки по закрытым счетам');
    await p.click('#investments-archive-toggle');
    eq(await p.$$eval('#investments-archive-list .prv',els=>els.length>=6),true,'суммы используют приватные span');
    const r=await p.evaluate(()=>{
      const list=document.getElementById('investments-archive-list');
      return {overflow:list.scrollWidth>list.clientWidth+1,hidden:[...list.querySelectorAll('.prv')].every(el=>getComputedStyle(el).color==='rgba(0, 0, 0, 0)')};
    });
    eq(r.overflow,false,'архив помещается по ширине');eq(r.hidden,true,'приватность скрывает суммы');
  });
});

suite(390, 'без вкладов и инвестиций чипов графика нет', () => {
  check('переключатель скрыт, линия = банки', async p => {
    await p.evaluate(() => { localStorage.removeItem('assetsChartParts'); window.showPage('assets', document.getElementById('nav-assets')); });
    eq(await isVisible(p, '#assets-chart-parts-toggle'), false, 'переключатель скрыт');
    const ok = await p.evaluate(() => { const s = _buildAssetSeries(); const d = charts.assets.data.datasets[0].data;
      return d.every((v, i) => v === s.bankSeries[i]); });
    eq(ok, true, 'линия совпадает с рядом банков');
  });
});

// Чипы «Аналитики» и «Накоплений» — настройка устройства, а не сессии: в PWA
// сессия кончается вместе со свёрнутым приложением, и до v1.73.0 выбор
// сбрасывался при каждом холодном старте. Харнесс чистит localStorage на
// каждой новой странице, поэтому проверяем сам факт записи в него.
suite(390, 'чипы графиков переживают перезапуск', () => {
  check('«Аналитика» пишет выбор в localStorage, а не в sessionStorage', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(() => {
      setStatsPeriod('all'); setDayAvgMonths(12); setDayExpenseMode('noOneoff');
      setDayCompareMode('full'); setExpViewMode('groups'); setExpSearchPeriod(3);
    });
    const got = await p.evaluate(() => ['statsPeriod','dayAvgMonths','dayExpenseMode',
      'dayCompareMode','expViewMode','expSearchPeriod'].map(k => k + '=' + localStorage.getItem(k)).join(','));
    eq(got, 'statsPeriod=all,dayAvgMonths=12,dayExpenseMode=noOneoff,dayCompareMode=full,expViewMode=groups,expSearchPeriod=3', 'все ключи device-local');
    const leaked = await p.evaluate(() => ['statsPeriod','dayAvgMonths','dayExpenseMode','expViewMode','expSearchPeriod']
      .filter(k => sessionStorage.getItem(k) !== null));
    eq(leaked.length, 0, 'в sessionStorage не осталось ничего: ' + leaked.join(','));
  });

  check('состояние модулей поднимается из localStorage при старте', async p => {
    // Значения читаются на инициализации модулей, поэтому проверяем чтение
    // через те же хелперы, что и модульные переменные.
    eq(await p.evaluate(() => uiGet('statsPeriod', '6')), 'all', 'период аналитики прочитан');
    eq(await p.evaluate(() => uiGet('dayCompareMode', 'today')), 'full', 'режим «Месяц/Сегодня» прочитан');
    eq(await p.evaluate(() => uiGet('нетТакогоКлюча', 'умолчание')), 'умолчание', 'дефолт для отсутствующего ключа');
    await p.evaluate(() => { setStatsPeriod(6); setDayExpenseMode('all'); setDayCompareMode('today'); setExpViewMode('cats'); });
  });

  check('«Показать нулевые счета» запоминается', async p => {
    // В фикстуре все счета с деньгами — заводим пустой, чтобы строка появилась
    await p.evaluate(() => { DB.banks.push('Пустой счёт'); saveDB();
      window.showPage('assets', document.getElementById('nav-assets')); });
    eq(await p.evaluate(() => _showZeroBanks), false, 'по умолчанию скрыты');
    const tgl = await p.evaluate(() => {
      const row = [...document.querySelectorAll('#assets-list div')].find(d => /нулевые/i.test(d.textContent||''));
      if (!row) return null; row.click(); return true;
    });
    if (tgl === null) throw new Error('строки «Показать нулевые счета» нет в списке');
    eq(await p.evaluate(() => localStorage.getItem('showZeroBanks')), '1', 'выбор записан device-locally');
    eq(await p.evaluate(() => uiGet('showZeroBanks', '0')), '1', 'читается тем же хелпером, что и при старте');
    await p.evaluate(() => { DB.banks = DB.banks.filter(b => b !== 'Пустой счёт'); saveDB(); });
  });
});


// Подписи делений оси Y (fmtAxis). fmtShort печатает миллионы всегда с одним
// знаком, а тысячи — без знаков вовсе, поэтому на узком диапазоне соседние
// деления читались одинаково: «Рост активов» между 1.05М и 1.15М давал два
// «1.1М» подряд, а «Расход по дням недели» — «1к 2к 2к 3к 3к».
suite(390, 'подписи оси Y не повторяются', () => {
  const axis = (p, vals) => p.evaluate(v => v.map(x => fmtAxis(x, v.map(y => ({ value: y })))).join(' '), vals);

  check('узкий диапазон миллионов получает второй знак', async p => {
    eq(await axis(p, [1000000, 1050000, 1100000, 1150000]), '1.00М 1.05М 1.10М 1.15М', 'шаг 50к');
    eq(await axis(p, [650000, 750000, 850000, 950000, 1050000, 1150000]),
      '0.65М 0.75М 0.85М 0.95М 1.05М 1.15М', 'ось из реального бэкапа');
  });

  check('привычный вид сохраняется, пока подписи различаются', async p => {
    eq(await axis(p, [0, 200000, 400000, 600000, 800000, 1000000, 1200000]),
      '0 200к 400к 600к 800к 1М 1.2М', 'широкий диапазон — как fmtShort');
    eq(await axis(p, [0, 50000, 100000, 150000]), '0 50к 100к 150к', 'сотни тысяч');
  });

  check('ниже 10к печатаются рубли, а не «0.5к»', async p => {
    eq(await axis(p, [0, 500, 1000, 1500, 2000, 2500, 3000]), '0 500 1000 1500 2000 2500 3000', 'дни недели');
  });
});

// Тот же fmtAxis, но на живых графиках демо-набора: «Расход по дням недели»
// упирается в тысячи с шагом 500 — на fmtShort у него дублировались подписи.
suite(390, 'на графиках демо все деления оси различаются', () => {
  check('ни у одного видимого графика нет двух одинаковых подписей', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>{document.getElementById('grouped-fold').open=true});
    const dup = await p.evaluate(() => {
      const bad = [];
      for (const [k, ch] of Object.entries(charts)) {
        if (!ch || !ch.scales || !ch.scales.y || !ch.canvas || !ch.canvas.offsetParent) continue;
        const l = ch.scales.y.ticks.map(t => t.label);
        if (new Set(l).size !== l.length) bad.push(k + ': ' + l.join(' '));
      }
      return bad.join(' | ');
    });
    eq(dup, '', 'дублей нет');
    const wd = await p.evaluate(() => charts.weekday.scales.y.ticks.map(t => t.label).join(' '));
    eq(wd.includes('к'), false, 'дни недели подписаны рублями: ' + wd);
  });
}, { demo: true });

suite(390, 'напоминания о снимках только 1 и 16 числа', () => {
  check('устаревший снимок не вызывает уведомлений в другие дни, повтор в тот же день подавляется', async p => {
    const got = await p.evaluate(() => {
      const RealDate = window.Date, RealNotification = window.Notification;
      const oldEnabled = DB.notifsEnabled, oldAssets = DB.assets;
      const sent = [];
      DB.notifsEnabled = true;
      DB.assets = [{ id: 'old-snap', date: '2026-01-01', bankName: 'Сбербанк', amount: 1000 }];
      window.Notification = function(title, options){ sent.push({ title, body: options.body }); };
      window.Notification.permission = 'granted';
      const at = day => {
        const iso = '2026-11-' + String(day).padStart(2, '0');
        window.Date = class extends RealDate {
          constructor(...args){ super(...(args.length ? args : [iso + 'T12:00:00'])); }
          static now(){ return new RealDate(iso + 'T12:00:00').getTime(); }
        };
        checkAssetNotification();
      };
      try {
        at(2);
        at(1); at(1);
        at(16);
        at(17);
        return sent;
      } finally {
        window.Date = RealDate;
        window.Notification = RealNotification;
        DB.notifsEnabled = oldEnabled;
        DB.assets = oldAssets;
      }
    });
    eq(got.length, 2, 'ровно два уведомления за пять запусков');
    eq(got.every(n => n.title === 'Обновите активы'), true, 'только календарные напоминания');
    eq(got[0].body.includes('1-е'), true, 'первое напоминание 1 числа');
    eq(got[1].body.includes('16-е'), true, 'второе напоминание 16 числа');
  });
});

// Аудит v1.82.0: сироты catId, полная очистка, снимки на месте, синк с таймаутом
// и хэшем, локальные настройки без пуша, своё подтверждение, чипы-кнопки,
// отложенная перезагрузка SW. Проверка очистки — последней: после неё база пуста.
suite(390, 'аудит v1.82.0', () => {
  check('сирота catId рисуется в первой категории, но catId не переписывается', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'orph1', date: today(), cat: 3, catId: 'ghost-cat', amount: 100, comment: '', updatedAt: Date.now() });
      _ensureCatIds();
      const e = DB.expenses.find(x => x.id === 'orph1');
      const countOrphans = () => DB.expenses.filter(x => x.catId && !DB.catIds.includes(x.catId) && !x._deleted).length;
      const before = { cat: e.cat, catId: e.catId, orphans: countOrphans() };
      // «правильный» список приехал — запись сама встаёт на место
      DB.categories.push('Призрак'); DB.catIds.push('ghost-cat');
      _ensureCatIds();
      const after = { cat: e.cat, orphans: countOrphans() };
      DB.categories.pop(); DB.catIds.pop();
      DB.expenses = DB.expenses.filter(x => x.id !== 'orph1'); _ensureCatIds();
      return { before, after, helperAbsent: typeof _orphanExpenseCount === 'undefined' };
    });
    eq(got.before.cat, 0, 'сирота показывается в первой категории');
    eq(got.before.catId, 'ghost-cat', 'catId сироты сохранён');
    eq(got.before.orphans, 1, 'счётчик сирот');
    eq(got.after.cat, 7, 'после появления категории запись встала на своё место');
    eq(got.after.orphans, 0, 'сирот не осталось');
    eq(got.helperAbsent, true, 'test-only helper отсутствует в production');
  });

  check('снимок счетов правится на месте, без тумбстоунов на каждое сохранение', async p => {
    const got = await p.evaluate(() => {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
      const date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-15';
      const ids = () => DB.assets.filter(a => a.date === date && !a._deleted).map(a => a.id).sort().join(',');
      const tomb = () => DB.assets.filter(a => a.date === date && a._deleted).length;
      const i0 = getAllBanks().indexOf('Сбербанк'), i1 = getAllBanks().indexOf('Т-Банк');
      openEditAssetDate(date, false);
      document.getElementById('asset-edit-inp-' + i0).value = '100 000';
      document.getElementById('asset-edit-inp-' + i1).value = '200 000';
      saveAssetEdit();
      const first = ids(), t1 = tomb();
      openEditAssetDate(date, false);
      document.getElementById('asset-edit-inp-' + i0).value = '150 000';
      saveAssetEdit();
      const second = ids(), t2 = tomb();
      const sber = DB.assets.find(a => a.date === date && !a._deleted && a.bankName === 'Сбербанк');
      // Т-Банк опустел — вот тут тумбстоун законен
      openEditAssetDate(date, false);
      document.getElementById('asset-edit-inp-' + i1).value = '';
      saveAssetEdit();
      return { n1: first.split(',').length, same: second === first, t1, t2, amount: sber.amount, t3: tomb(), live3: ids().split(',').length };
    });
    eq(got.n1, 2, 'после первого сохранения две записи');
    eq(got.same, true, 'после правки id записей те же');
    eq(got.t1 + got.t2, 0, 'тумбстоунов не появилось');
    eq(got.amount, 150000, 'сумма обновлена на месте');
    eq(got.t3, 1, 'опустевший банк — один тумбстоун');
    eq(got.live3, 1, 'живой осталась одна запись');
  });

  check('синк: зависший запрос обрывается по таймауту и не блокирует следующий цикл', async p => {
    const got = await p.evaluate(async () => {
      const origFetch = window.fetch, origUrl = DB.syncUrl, origT = SYNC_TIMEOUT_MS;
      DB.syncUrl = 'https://example.invalid/exec'; SYNC_TIMEOUT_MS = 60;
      window.fetch = (u, o) => new Promise((_, rej) =>
        o.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
      const t0 = Date.now();
      const r1 = await syncCycle();
      const dt = Date.now() - t0;
      window.fetch = async () => ({ ok: true, text: async () => '{"empty":true}' });
      const r2 = await syncCycle();
      window.fetch = origFetch; DB.syncUrl = origUrl; SYNC_TIMEOUT_MS = origT; _syncFailCount = 0; setSyncStatus('none');
      return { e1: r1.error || '', dt, ok2: !!r2.ok };
    });
    eq(/Нет ответа/.test(got.e1), true, 'ошибка таймаута: ' + got.e1);
    eq(got.dt < 2000, true, 'цикл завершился быстро, а не висел: ' + got.dt + ' мс');
    eq(got.ok2, true, 'следующий цикл прошёл');
  });

  check('синк: повторный pull несёт хэш, {unchanged} ничего не мержит', async p => {
    const got = await p.evaluate(async () => {
      const origFetch = window.fetch, origUrl = DB.syncUrl;
      DB.syncUrl = 'https://example.invalid/exec'; _lastPullHash = '';
      const bodies = [];
      const remoteText = JSON.stringify({ categories: DB.categories, catIds: DB.catIds, listsMeta: {} });
      window.fetch = async (u, o) => {
        const b = JSON.parse(o.body); bodies.push(b);
        if (b.action === 'pull') return { ok: true, text: async () => (b.hash ? '{"unchanged":true}' : remoteText) };
        return { ok: true, text: async () => '{"ok":true}' };
      };
      DB._dirty = false;
      const r1 = await syncCycle();
      const h1 = _lastPullHash;
      DB._dirty = false;
      const r2 = await syncCycle();
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(remoteText));
      const expect = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
      window.fetch = origFetch; DB.syncUrl = origUrl; _lastPullHash = ''; setSyncStatus('none');
      const pulls = bodies.filter(b => b.action === 'pull');
      return { ok: !!(r1.ok && r2.ok), h1, expect, hash1: pulls[0].hash, hash2: pulls[1].hash, merged2: r2.merged };
    });
    eq(got.ok, true, 'оба цикла прошли');
    eq(got.hash1, undefined, 'первый pull без хэша');
    eq(got.h1, got.expect, 'хэш — SHA-256 полученного текста');
    eq(got.hash2, got.expect, 'второй pull несёт этот хэш');
    eq(got.merged2, false, '{unchanged} ничего не мержит');
  });

  check('тема и уведомления сохраняются без пометки _dirty', async p => {
    const got = await p.evaluate(() => {
      DB._dirty = false;
      const prev = DB.theme;
      setTheme('dark'); const a = DB._dirty;
      saveNotifThreshold('80'); const b = DB._dirty;
      setTheme(prev || 'auto');
      DB._dirty = false;
      return { a, b, stored: JSON.parse(localStorage.getItem('budgetDB_v2')).notifThreshold };
    });
    eq(got.a, false, 'смена темы не требует пуша');
    eq(got.b, false, 'порог уведомлений не требует пуша');
    eq(got.stored, 80, 'но на диск записано');
  });

  check('confirmDialog: «OK» — true, закрытие — false', async p => {
    const got = await p.evaluate(async () => {
      const p1 = confirmDialog('Вопрос?', { ok: 'Да', danger: true });
      const open = document.getElementById('modal-confirm').classList.contains('open');
      const txt = document.getElementById('confirm-text').textContent;
      const okCls = document.getElementById('confirm-ok').className;
      _confirmAnswer(true);
      const r1 = await p1;
      const p2 = confirmDialog('Ещё?');
      closeModal('modal-confirm');
      const r2 = await p2;
      return { open, txt, okCls, r1, r2, closed: !document.getElementById('modal-confirm').classList.contains('open') };
    });
    eq(got.open, true, 'модалка открылась');
    eq(got.txt, 'Вопрос?', 'текст вопроса');
    eq(/danger/.test(got.okCls), true, 'опасная кнопка красная');
    eq(got.r1, true, 'OK → true');
    eq(got.r2, false, 'закрытие → false');
    eq(got.closed, true, 'модалка закрыта');
  });

  check('чипы периодов — кнопки с aria-pressed, span-чипов в .seg нет', async p => {
    const got = await p.evaluate(() => {
      window.showPage('stats', document.getElementById('nav-stats'));
      setStatsPeriod(12);
      const q = id => document.getElementById(id);
      const out = {
        tag: q('sp-6').tagName, cls: q('sp-6').parentElement.className,
        on12: q('sp-12').getAttribute('aria-pressed'), off6: q('sp-6').getAttribute('aria-pressed'),
        kinds: [...document.querySelectorAll('#kinds-period > *')].map(e => e.tagName).join(','),
        spans: document.querySelectorAll('.seg > span, .spec-seg > span').length,
      };
      setStatsPeriod(6);
      return out;
    });
    eq(got.tag, 'BUTTON', 'чип — кнопка');
    eq(got.cls, 'seg', 'контейнер — .seg');
    eq(got.on12 + '/' + got.off6, 'true/false', 'aria-pressed следует за выбором');
    eq(got.kinds, 'BUTTON,BUTTON,BUTTON', 'чипы «История» тоже кнопки');
    eq(got.spans, 0, 'span-чипов не осталось');
  });

  check('обновление SW не перезагружает страницу при открытой модалке', async p => {
    const got = await p.evaluate(() => {
      _swReloadPending = false;
      openModal('modal-about');
      const safe = _safeToReload();
      _onSwUpdated();                // reload не случился — мы всё ещё тут
      const pending = _swReloadPending;
      closeModal('modal-about');
      const toastEl = document.getElementById('toast');
      const btn = toastEl.querySelector('.toast-undo');
      const out = { safe, pending, btn: btn ? btn.textContent : '', shown: toastEl.classList.contains('show') };
      _swReloadPending = false; toastEl.classList.remove('show', 'action');
      return out;
    });
    eq(got.safe, false, 'при открытой модалке перезагружать нельзя');
    eq(got.pending, true, 'перезагрузка отложена');
    eq(got.shown && got.btn === 'Перезагрузить', true, 'после закрытия модалки — тост с кнопкой');
  });

  check('renderCurrentPage знает страницу инвестиций', async p => {
    const got = await p.evaluate(() => {
      window.showPage('investments');
      DB.investments.push({ id: 'vi1', name: 'Тест', snapshots: { [today()]: 777 }, contributions: [], updatedAt: 1 });
      renderCurrentPage();
      const t = document.getElementById('investments-total-now').textContent;
      DB.investments = DB.investments.filter(v => v.id !== 'vi1');
      return t;
    });
    eq(got.replace(/\s/g, ''), '777₽', 'итог страницы перерисован');
  });

  check('месяц до первых лимитов — нули, а не DEFAULT_LIMITS; копейки округляются', async p => {
    const got = await p.evaluate(() => {
      const keys = Object.keys(DB.limits).sort();
      const [y, m] = keys[0].split('-').map(Number);
      const d = new Date(y, m - 1 - 1, 1);
      return { sum: getLimits(d.getFullYear(), d.getMonth()).reduce((s, v) => s + v, 0), kop: parseMoney('12,345'), calc: fmtCalc(1234) };
    });
    eq(got.sum, 0, 'сумма лимитов за месяц до начала учёта');
    eq(got.kop, 12.35, 'parseMoney округляет до копеек');
    eq(got.calc, (1234).toLocaleString('ru-RU') + '₽', 'калькулятор печатает как остальное приложение');
  });

  check('«Очистить все данные» чистит вклады, шаблоны, инвестиции, бронь, разметку и listsMeta', async p => {
    const got = await p.evaluate(() => {
      DB.templates.push({ id: 't1', name: 'x', cat: 0, catId: DB.catIds[0], amount: 1, updatedAt: 1 });
      DB.deposits.push({ id: 'd1', name: 'x', amount: 1, rate: 1, openDate: '2026-01-01', endDate: '2027-01-01', capitalization: 'end', updatedAt: 1 });
      DB.investments.push({ id: 'v1', name: 'x', snapshots: { '2026-01-01': 1 }, contributions: [], updatedAt: 1 });
      DB.specPlan = { '2026-01': { [DB.catIds[0]]: 5 } };
      DB.oneoffThreshold = 123; touchList('categories'); touchList('oneoffThreshold');
      doClearData();
      return {
        empty: ['expenses','incomes','assets','templates','deposits','investments','credits'].every(k => DB[k].length === 0),
        spec: Object.keys(DB.specPlan).length, oblig: DB.catOblig, thr: DB.oneoffThreshold,
        meta: Object.keys(DB.listsMeta).length, cats: DB.categories.length, ids: DB.catIds.length,
      };
    });
    eq(got.empty, true, 'все массивы записей пусты');
    eq(got.spec, 0, 'бронь особых пуста');
    eq(got.oblig, undefined, 'разметка обязательных снята — миграция пройдёт заново');
    eq(got.thr, undefined, 'порог подсказки сброшен');
    eq(got.meta, 0, 'listsMeta пуст — список с Drive сможет победить дефолтный');
    eq(got.cats + '/' + got.ids, '12/12', 'категории по умолчанию с розданными catIds');
  });
});

// v1.83.0: версия скрипта, копии на Drive, журнал слияний, deep-link, повтор
// траты, XIRR инвестиций, «vs прошлый год» в отчёте, размер базы в «О приложении».
suite(390, 'идеи v1.83.0', () => {
  check('XIRR: год при +10% даёт ≈10% годовых, короткая история — null', async p => {
    const got = await p.evaluate(() => {
      const d = new Date(); const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
      const t = `${y}-${m}-${dd}`, ago = `${y - 1}-${m}-${dd}`;
      const r1 = _xirr([{ date: ago, amount: -100000 }, { date: t, amount: 110000 }]);
      const short = _xirr([{ date: t, amount: -100000 }, { date: t, amount: 110000 }]);
      const oneSign = _xirr([{ date: ago, amount: -1 }, { date: t, amount: -1 }]);
      const inv = { id: 'xi', name: 'x', snapshots: { [t]: 120000 }, contributions: [{ id: 'c', date: ago, amount: 100000 }] };
      return { r1, short, oneSign, port: _invXirr([inv], t), none: _invXirr([{ id: 'z', snapshots: {}, contributions: [] }], t), fmt: _fmtRate(12.34) + '/' + _fmtRate(-3) };
    });
    near(got.r1, 10, 'ставка за год при +10%', 0.2);
    eq(got.short, null, 'история короче 30 дней — не считаем');
    eq(got.oneSign, null, 'потоки одного знака — null');
    near(got.port, 20, 'ставка счёта: вложено 100к год назад, стоит 120к', 0.2);
    eq(got.none, null, 'счёт без потоков — null');
    eq(got.fmt, '+12.3%/−3%', 'формат ставки');
  });

  check('повтор траты: тот же день/категория/сумма за две минуты — тост с «Отменить»', async p => {
    const got = await p.evaluate(() => {
      const now = Date.now();
      const mk = (id, amt, dt) => ({ id, date: today(), cat: 1, catId: 'cat0002', amount: amt, comment: '', updatedAt: now - (dt || 0) });
      const a = mk('dupA', 777), b = mk('dupB', 777), c = mk('dupC', 778), d = mk('dupD', 777, 10 * 60000);
      DB.expenses.push(a, b, c, d);
      const r1 = _offerDup(b);
      const txt = document.getElementById('toast').textContent;
      document.querySelector('#toast .toast-undo').click();
      const deleted = !!DB.expenses.find(x => x.id === 'dupB')._deleted;
      const aAlive = !DB.expenses.find(x => x.id === 'dupA')._deleted;
      const r2 = _offerDup(c);           // другая сумма
      const r3 = _offerDup(d);           // та же сумма, но 10 минут назад: пара dupA тоже 10 минут от неё — нет
      DB.expenses = DB.expenses.filter(x => !/^dup/.test(x.id));
      return { r1, txt, deleted, aAlive, r2, r3 };
    });
    eq(got.r1, true, 'повтор замечен');
    if (!/повтор/.test(got.txt)) throw new Error('текст тоста: ' + got.txt);
    eq(got.deleted, true, '«Отменить» удалил вторую запись');
    eq(got.aAlive, true, 'первая запись жива');
    eq(got.r2, false, 'другая сумма — не повтор');
    eq(got.r3, false, 'старше окна — не повтор');
  });

  check('быстрый ввод дважды — тост о повторе вместо «добавлено»', async p => {
    const got = await p.evaluate(() => {
      showPage('day', document.getElementById('nav-day'));
      document.getElementById('qa-amount').value = '333';
      document.getElementById('qa-cat').value = DB.catIds[2];
      quickAddSave(document.body);
      const first = document.getElementById('toast').textContent;
      document.getElementById('qa-amount').value = '333';
      document.getElementById('qa-cat').value = DB.catIds[2];
      quickAddSave(document.body);
      const second = document.getElementById('toast').textContent;
      const n = DB.expenses.filter(e => !e._deleted && e.amount === 333).length;
      return { first, second, n };
    });
    if (/повтор/.test(got.first)) throw new Error('первый ввод не повтор: ' + got.first);
    if (!/повтор/.test(got.second)) throw new Error('второй ввод должен предупредить: ' + got.second);
    eq(got.n, 2, 'обе записи сохранены — тост только предлагает отменить');
  });

  check('deep-link ?add=&cat=&comment= открывает заполненную модалку и чистит URL', async p => {
    const base = p.url().split('?')[0];
    await p.goto(base + '?add=350&cat=' + encodeURIComponent('Еда вне дома') + '&comment=' + encodeURIComponent('кофе'), { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => document.getElementById('exp-cat').value === '2');
    const got = await p.evaluate(() => ({
      open: document.getElementById('modal-expense').classList.contains('open'),
      amount: document.getElementById('exp-amount').value.replace(/\s/g, ''),
      cat: document.getElementById('exp-cat').value,
      comment: document.getElementById('exp-comment').value,
      search: location.search,
      saved: DB.expenses.filter(e => e.amount === 350).length,
    }));
    eq(got.open, true, 'модалка траты открыта');
    eq(got.amount, '350', 'сумма подставлена');
    eq(got.cat, '2', 'категория по имени');
    eq(got.comment, 'кофе', 'комментарий');
    eq(got.search, '', 'query-строка убрана');
    eq(got.saved, 0, 'без подтверждения ничего не сохранено');
    await p.goto(base + '?tab=assets', { waitUntil: 'domcontentloaded' });
    const tab = await p.evaluate(() => ({ active: document.getElementById('nav-assets').classList.contains('active'), modal: !!document.querySelector('.overlay.open'), search: location.search }));
    eq(tab.active, true, '?tab=assets открывает «Активы»');
    eq(tab.modal, false, 'без add модалки нет');
    eq(tab.search, '', 'query убран и тут');
    const cat = await p.evaluate(() => ({ byId: _deepLinkCat('cat0004'), byIdx: _deepLinkCat('3'), none: _deepLinkCat('нет такой'), lower: _deepLinkCat('ОДЕЖДА') }));
    eq(cat.byId + '/' + cat.byIdx + '/' + cat.none + '/' + cat.lower, '3/3/null/3', 'разбор категории: catId / индекс / неизвестная / регистр');
  });

  check('«О приложении» показывает размер базы и число записей', async p => {
    const got = await p.evaluate(() => {
      openAbout();
      const t = document.getElementById('about-db-size').textContent;
      closeModal('modal-about');
      const s = _dbSizeInfo();
      return { t, s };
    });
    if (!/Данные на устройстве: \d+ КБ/.test(got.t)) throw new Error('размер: ' + got.t);
    // тумбстоуны фикстуры (updatedAt: 1) вычищает 90-дневная чистка loadDB — их тут не ждём
    if (!/10 трат · 2 доходов · 2 снимков счетов/.test(got.t)) throw new Error('счётчики: ' + got.t);
    if (!(got.s.dbBytes > 1000 && got.s.allBytes >= got.s.dbBytes)) throw new Error('байты: ' + JSON.stringify(got.s));
  });

  check('журнал слияний считает новые, изменённые и удалённые с Drive', async p => {
    const got = await p.evaluate(() => {
      const far = Date.now() + 1000;
      mergePullData({ expenses: [
        { id: 'remNew', date: today(), cat: 1, catId: 'cat0002', amount: 10, comment: '', updatedAt: far },
        { id: 'e02', date: today(), cat: 1, catId: 'cat0002', amount: 4211, comment: 'правка', updatedAt: far },
        { id: 'e03', date: today(), cat: 1, catId: 'cat0002', amount: 0, comment: '', _deleted: true, updatedAt: far },
        { id: 'e04', date: today(), cat: 2, catId: 'cat0003', amount: 1, comment: '', updatedAt: 0 }, // старее — проигрывает
      ] });
      const st = { ..._lastMergeStats };
      const log = _mergeLogGet();
      DB.syncUrl = 'http://sync.test/x'; renderSettings();
      const row = document.getElementById('sync-merge-last').textContent;
      const vis = getComputedStyle(document.getElementById('sync-backups-row')).display;
      mergePullData({ expenses: [] }); // пустое слияние журнал не трогает
      const n2 = _mergeLogGet().length;
      DB.syncUrl = ''; renderSettings();
      return { st, n: log.length, ev: log[0], row, vis, n2 };
    });
    eq(got.st.added + '/' + got.st.changed + '/' + got.st.deleted, '1/1/1', 'статистика слияния');
    eq(got.n, 1, 'одно событие в журнале');
    eq(got.ev.added, 1, 'событие: новых');
    if (!/1 нов\. · 1 изм\. · 1 удал\./.test(got.row)) throw new Error('строка в Настройках: ' + got.row);
    eq(got.vis, 'flex', 'строка «Копии на Drive» видна при заданном URL');
    eq(got.n2, 1, 'пустое слияние в журнал не пишется');
  });

  check('версия скрипта: из ответов синка, строка «обновите» при отставании', async p => {
    const got = await p.evaluate(async () => {
      const res = {};
      DB.syncUrl = 'http://sync.test/x'; renderSettings();
      const row = () => document.getElementById('sync-script-version').textContent;
      _noteScriptVersion('10.4'); res.old = row();
      _noteScriptVersion('11.12'); res.cur = row();
      res.less = [_verLess('10.4', '10.5'), _verLess('10.5', '10.5'), _verLess('10.10', '10.9'), _verLess('<10.5', '10.5')].join(',');
      const realFetch = window.fetch;
      window.fetch = async (u, o) => ({ ok: true, text: async () => JSON.stringify({ ok: true }) });
      await syncRequest('ping'); res.legacy = _remoteScriptVersion + '|' + row();
      window.fetch = async (u, o) => ({ ok: true, text: async () => JSON.stringify({ ok: true, version: '11.12' }) });
      await syncRequest('push', {}); res.signed = _remoteScriptVersion;
      // полный pull — файл данных без подписи: версию не трогает
      window.fetch = async () => ({ ok: true, text: async () => JSON.stringify({ expenses: [] }) });
      await syncRequest('pull'); res.afterPull = _remoteScriptVersion;
      window.fetch = realFetch;
      res.stored = uiGet('scriptVersion', '');
      DB.syncUrl = ''; renderSettings();
      return res;
    });
    if (!/v10\.4 · нужен v11\.12, обновите/.test(got.old)) throw new Error('старый скрипт: ' + got.old);
    if (!/v11\.12 ✓/.test(got.cur)) throw new Error('актуальный скрипт: ' + got.cur);
    eq(got.less, 'true,false,false,true', 'сравнение версий');
    if (!/^<10\.5\|старый/.test(got.legacy)) throw new Error('ответ без version → старый: ' + got.legacy);
    eq(got.signed, '11.12', 'версия из подписанного ответа');
    eq(got.afterPull, '11.12', 'файл данных версию не сбивает');
    eq(got.stored, '11.12', 'версия сохранена между запусками');
  });

  check('копии на Drive: список, восстановление, force-push', async p => {
    const got = await p.evaluate(async () => {
      DB.syncUrl = 'http://sync.test/x';
      const calls = [];
      const backup = { categories: ['Только одна'], catIds: ['solo'], catColors: {}, expenses: [{ id: 'bk1', date: today(), cat: 0, catId: 'solo', amount: 42, comment: '', updatedAt: 1 }], incomes: [], assets: [], banks: [], creditBanks: [], limits: {} };
      const realFetch = window.fetch;
      window.fetch = async (u, o) => {
        const b = JSON.parse(o.body); calls.push(b);
        const answer = b.action === 'listBackups' ? { ok: true, version: '10.5', backups: [
            { id: 'f1', name: 'nto_data.bak.2026-10-14.json', date: '2026-10-14', size: 204800 },
            { id: 'f0', name: 'nto_data.bak.json', date: '2026-10-01', size: 1024, legacy: true } ] }
          : b.action === 'readBackup' ? backup
          : { ok: true, version: '10.5' };
        return { ok: true, text: async () => JSON.stringify(answer) };
      };
      window.confirmDialog = async () => true;
      await openDriveBackups();
      const rows = document.querySelectorAll('#backups-list button').length;
      const listTxt = document.getElementById('backups-list').textContent;
      await restoreDriveBackup('f1', '2026-10-14');
      window.fetch = realFetch;
      return { rows, listTxt, actions: calls.map(c => c.action).join(','), force: calls[calls.length - 1].force, cats: DB.categories.join(), n: DB.expenses.length,
        stamped: DB.expenses[0].updatedAt > 1, open: document.getElementById('modal-backups').classList.contains('open'), dirty: DB._dirty, url: DB.syncUrl };
    });
    eq(got.rows, 2, 'две копии в списке');
    if (!/200 КБ/.test(got.listTxt) || !/старая копия/.test(got.listTxt)) throw new Error('подписи списка: ' + got.listTxt);
    eq(got.actions, 'listBackups,readBackup,push', 'порядок запросов: список → копия → push без pull');
    eq(got.force, true, 'push с force — файл на Drive уменьшился осознанно');
    eq(got.cats, 'Только одна', 'данные заменены копией');
    eq(got.n, 1, 'траты из копии');
    eq(got.stamped, true, 'записи перештампованы — другие устройства их примут');
    eq(got.open, false, 'модалка закрыта');
    eq(got.dirty, false, 'после push база чистая');
    eq(got.url, 'http://sync.test/x', 'syncUrl пережил восстановление');
  });

  check('старый скрипт на запрос копий — внятная подсказка, а не «Unknown action»', async p => {
    const got = await p.evaluate(async () => {
      DB.syncUrl = 'http://sync.test/x';
      const realFetch = window.fetch;
      window.fetch = async () => ({ ok: true, text: async () => JSON.stringify({ error: 'Unknown action: listBackups' }) });
      await openDriveBackups();
      window.fetch = realFetch;
      closeModal('modal-backups');
      return document.getElementById('backups-list').textContent;
    });
    if (!/разверните Apps Script v11\.12/.test(got)) throw new Error('подсказка: ' + got);
  });

  check('в отчёте без прошлого года колонки «vs» нет', async p => {
    const got = await p.evaluate(() => {
      showPage('report', document.getElementById('nav-stats'));
      renderReport();
      return { yoy: document.querySelectorAll('.rep-yoy').length, hdr: /vs \d{4}/.test(document.getElementById('report-body').textContent) };
    });
    eq(got.yoy, 0, 'дельт нет — данных за прошлый год в фикстуре нет');
    eq(got.hdr, false, 'заголовок без «vs»');
  });
});

suite(390, 'Telegram server parity — fixture', () => {
  check('месячный прогноз совпадает в браузере и Apps Script', async p => {
    const got = await p.evaluate(source => {
      eval(source);
      const now = new Date(), dayKey = today();
      const client = _monthForecast(now.getFullYear(), now.getMonth());
      const server = _telegramMonthForecast(DB, now.getFullYear(), now.getMonth(), dayKey);
      return { client:client && client.total, server:server && server.total };
    }, TELEGRAM_GS_SOURCE);
    eq(got.server, got.client, 'total fixture');
  });
});

suite(390, 'Telegram server parity — demo', () => {
  check('прогноз и стоимость всех вкладов совпадают с клиентом', async p => {
    const got = await p.evaluate(source => {
      eval(source);
      const now = new Date(), dayKey = today();
      const client = _monthForecast(now.getFullYear(), now.getMonth());
      const server = _telegramMonthForecast(DB, now.getFullYear(), now.getMonth(), dayKey);
      return {
        forecast:[client && client.total, server && server.total],
        deposits:DB.deposits.map(d => [depositValueAt(d, d.endDate), _telegramDepositValueAt(d, d.endDate)]),
      };
    }, TELEGRAM_GS_SOURCE);
    eq(got.forecast[0], got.forecast[1], 'total demo');
    eq(JSON.stringify(got.deposits.map(pair => pair[0])), JSON.stringify(got.deposits.map(pair => pair[1])), 'depositValueAt demo');
  });
}, { demo:true });

suite(390, 'Telegram-уведомления — настройки', () => {
  const labels = ['Планы расходов','Планы доходов','Вклады','Грейс-период','Платежи сплитов','Обновление счетов','Инвестиционные снимки','День без расходов','Дневная сводка','Недельная сводка','Отрицательный прогноз'];
  check('страница открывается из Settings и содержит master + 11 типов', async p => {
    const got = await p.evaluate(expected => {
      showPage('settings', document.getElementById('nav-settings'));
      document.getElementById('telegram-notif-settings-row').click();
      const buttons = [...document.querySelectorAll('#page-telegram-notifs button.sw-track')];
      return {
        page:currentPage,
        active:document.getElementById('page-telegram-notifs').classList.contains('active'),
        labels:[...document.querySelectorAll('.telegram-notif-type-row .setting-label')].map(el => el.textContent),
        count:buttons.length,
        aria:buttons.every(b => b.hasAttribute('aria-pressed') && b.type === 'button'),
        master:document.getElementById('telegram-notifs-master').getAttribute('aria-pressed'),
        hint:document.getElementById('telegram-notif-hint').textContent.toLowerCase(),
        threshold:document.querySelectorAll('#page-telegram-notifs #notif-threshold').length,
      };
    }, labels);
    eq(got.page, 'telegram-notifs', 'page name');
    eq(got.active, true, 'page active');
    eq(JSON.stringify(got.labels), JSON.stringify(labels), 'точные подписи типов');
    eq(got.count, 12, 'master + 11 switches');
    eq(got.aria, true, 'кнопки и aria-pressed');
    eq(got.master, 'false', 'общий opt-in выключен');
    eq(['drive','бот','09:00','21:00'].every(s => got.hint.includes(s)), true, 'подсказка: ' + got.hint);
    eq(got.threshold, 0, 'лимита на Telegram-странице нет');
  });

  check('переключатели сохраняют значения, updatedAt и один syncCycle', async p => {
    const got = await p.evaluate(() => {
      DB.telegramNotifs = _defaultTelegramNotifs();
      DB.syncUrl = 'http://sync.test/x';
      let saves = 0, syncs = 0;
      const realSave = window.saveDB, realSync = window.syncCycle;
      window.saveDB = () => { saves++; };
      window.syncCycle = () => { syncs++; return Promise.resolve(); };
      toggleTelegramNotifs();
      const master = DB.telegramNotifs.enabled && DB.telegramNotifs.updatedAt > 0;
      toggleTelegramNotifType('assets');
      const type = DB.telegramNotifs.types.assets === false && DB.telegramNotifs.types.deposits === true;
      renderTelegramNotifSettings();
      const enabledControls = [...document.querySelectorAll('#telegram-notif-types button')].every(b => !b.disabled);
      toggleTelegramNotifs();
      const disabledControls = [...document.querySelectorAll('#telegram-notif-types button')].every(b => b.disabled);
      const preserved = DB.telegramNotifs.types.assets === false && DB.telegramNotifs.types.deposits === true;
      DB.telegramNotifs.enabled = true;
      DB.syncUrl = '';
      toggleTelegramNotifType('deposits');
      const offline = DB.telegramNotifs.types.deposits === false && syncs === 3;
      window.saveDB = realSave; window.syncCycle = realSync;
      return { master, type, enabledControls, disabledControls, preserved, offline, saves, syncs };
    });
    eq(got.master, true, 'master и timestamp');
    eq(got.type, true, 'меняется только выбранный тип');
    eq(got.enabledControls, true, 'controls доступны при enabled');
    eq(got.disabledControls, true, 'controls disabled при master off');
    eq(got.preserved, true, 'master off не сбрасывает типы');
    eq(got.offline, true, 'без URL нет syncCycle: ' + JSON.stringify(got));
    eq(got.saves, 4, 'saveDB на каждое изменение');
    eq(got.syncs, 3, 'по одному syncCycle при каждом изменении с URL');
  });

  check('наборы меняют типы одним действием и отражают ручные правки', async p => {
    const result = await p.evaluate(() => {
      DB.telegramNotifs = _defaultTelegramNotifs();
      renderTelegramNotifSettings();
      const [dates, summaries] = document.querySelectorAll('#telegram-presets button');
      const disabled = dates.disabled && summaries.disabled;
      toggleTelegramNotifs();
      const activeTypes = () => Object.keys(DB.telegramNotifs.types).filter(k => DB.telegramNotifs.types[k]).sort().join(',');
      dates.click();
      const dated = activeTypes();
      summaries.click();
      const withSummaries = activeTypes();
      const pressed = summaries.getAttribute('aria-pressed');
      document.getElementById('telegram-notif-type-assets').click();
      return { disabled, dated, withSummaries, pressed, custom:summaries.getAttribute('aria-pressed') };
    });
    eq(result.disabled, true, 'выключенный мастер');
    eq(result.dated, 'deposits,grace,plannedExpenses,plannedIncomes,splits', 'только сроки');
    eq(result.withSummaries, 'dailySummary,deposits,grace,plannedExpenses,plannedIncomes,splits,weeklySummary', 'сводки');
    eq(result.pressed, 'true', 'выбранный набор');
    eq(result.custom, 'false', 'свой набор');
  });

  check('возврат в Settings, сохранение render и отсутствие overflow', async p => {
    const got = await p.evaluate(() => {
      showPage('telegram-notifs');
      DB.telegramNotifs.types.weeklySummary = false;
      renderTelegramNotifSettings();
      const before = document.getElementById('telegram-notif-type-weeklySummary').getAttribute('aria-pressed');
      document.getElementById('telegram-notifs-back').click();
      const back = currentPage;
      const threshold = DB.notifThreshold;
      saveNotifThreshold(77);
      return { before, back, threshold, after:DB.notifThreshold, overflow:document.documentElement.scrollWidth > innerWidth };
    });
    eq(got.before, 'false', 'render сохраняет выбор');
    eq(got.back, 'settings', 'назад в настройки');
    eq(got.after, 77, 'старый browser threshold работает');
    eq(got.overflow, false, 'нет horizontal overflow 390');
  });
});

suite(1280, 'Telegram-уведомления — настройки десктоп', () => {
  check('подстраница не переполняет широкий экран', async p => {
    const got = await p.evaluate(() => {
      showPage('telegram-notifs');
      const r = document.getElementById('page-telegram-notifs').getBoundingClientRect();
      return { width:r.width, overflow:document.documentElement.scrollWidth > innerWidth, active:document.getElementById('page-telegram-notifs').classList.contains('active') };
    });
    eq(got.active, true, 'страница активна');
    eq(got.width > 0, true, 'ширина страницы');
    eq(got.overflow, false, 'нет horizontal overflow 1280');
  });
});

suite(390, 'Telegram-уведомления — данные и синхронизация', () => {
  check('клиент ожидает Apps Script 11.12', async p => {
    eq(await p.evaluate(() => APPS_SCRIPT_VERSION), '11.12', 'APPS_SCRIPT_VERSION');
  });
  const keys = ['plannedExpenses','plannedIncomes','deposits','grace','splits','assets','investments','missedExpenses','dailySummary','weeklySummary','negativeForecast'];
  check('defaults независимы, все типы включены до общего opt-in и попадают в payload', async p => {
    const got = await p.evaluate(keys => {
      const a = _defaultTelegramNotifs(), b = _defaultTelegramNotifs();
      a.types.assets = false;
      DB.telegramNotifs = a;
      return { enabled:a.enabled, updatedAt:a.updatedAt, other:b.types.assets, keys:keys.filter(k => k !== 'assets' && a.types[k] !== true), payload:buildPayload().telegramNotifs };
    }, keys);
    eq(got.enabled, false, 'общий выключатель по умолчанию');
    eq(got.updatedAt, 0, 'updatedAt по умолчанию');
    eq(got.other, true, 'types не делят ссылки');
    eq(got.keys.length, 0, 'все 11 типов есть и включены');
    eq(got.payload.enabled, false, 'настройки в payload');
  });

  check('merge Telegram-настроек использует строгий LWW и сохраняет local при отсутствии поля', async p => {
    const got = await p.evaluate(() => {
      DB.telegramNotifs = { enabled:false, updatedAt:100, types:{assets:true} };
      mergePullData({ telegramNotifs:{ enabled:true, updatedAt:200, types:{assets:false} } });
      const newer = DB.telegramNotifs.enabled === true && DB.telegramNotifs.types.assets === false;
      mergePullData({ telegramNotifs:{ enabled:false, updatedAt:100, types:{assets:true} } });
      const older = DB.telegramNotifs.enabled;
      mergePullData({ telegramNotifs:{ enabled:false, updatedAt:200, types:{assets:true} } });
      const equal = DB.telegramNotifs.enabled;
      mergePullData({});
      return { newer, older, equal, missing:DB.telegramNotifs.enabled, changed:_mergeTelegramNotifs({}) };
    });
    eq(got.newer, true, 'более свежий remote выиграл');
    eq(got.older, true, 'старый remote не перезаписал');
    eq(got.equal, true, 'равный updatedAt оставил local');
    eq(got.missing, true, 'отсутствующее поле не затирает local');
    eq(got.changed, false, 'пустой merge не сообщает изменение');
  });

  check('backup восстанавливает Telegram-настройки, старая копия сохраняет текущие, очистка выключает отправку', async p => {
    const got = await p.evaluate(() => {
      const base = { categories:['Копия'], catIds:['solo'], expenses:[], incomes:[], assets:[], banks:[], creditBanks:[], limits:{} };
      DB.telegramNotifs = { enabled:false, updatedAt:100, types:{assets:true} };
      _applyRestoredData({ ...base, telegramNotifs:{ enabled:true, updatedAt:100, types:{assets:false} } }, true);
      const restored = DB.telegramNotifs.enabled === true && DB.telegramNotifs.types.assets === false && DB.telegramNotifs.updatedAt > 100;
      const before = DB.telegramNotifs;
      _applyRestoredData(base, false);
      const preserved = DB.telegramNotifs === before;
      doClearData();
      return { restored, preserved, cleared:DB.telegramNotifs.enabled, types:Object.keys(DB.telegramNotifs.types).length };
    });
    eq(got.restored, true, 'поле восстановлено и перештамповано');
    eq(got.preserved, true, 'старая копия не меняет настройки');
    eq(got.cleared, false, 'очистка выключает отправку');
    eq(got.types, 11, 'очистка восстанавливает все типы');
  });
});

suite(390, 'полное восстановление резервной копии', () => {
  check('старая неполная копия заменяет коллекции, но не настройки устройства', async p => {
    const got = await p.evaluate(() => {
      DB.deposits = [{ id: 'dep-current' }];
      DB.investments = [{ id: 'inv-current' }];
      DB.credits = [{ id: 'credit-current' }];
      DB.templates = [{ id: 'tmpl-current' }];
      DB.notifsEnabled = true; DB.notifThreshold = 77;
      DB.theme = 'dark'; DB.privacyMode = true;
      saveSyncUrlEverywhere('http://sync.test/restore');
      saveSyncTokenEverywhere('review-token');
      _applyRestoredData({
        categories: ['Копия'], catIds: ['solo'], expenses: [], incomes: [], assets: [],
        banks: [], creditBanks: [], limits: {},
      }, true);
      return {
        collections: [DB.deposits.length, DB.investments.length, DB.credits.length, DB.templates.length],
        url: DB.syncUrl, token: DB.syncToken,
        notifs: DB.notifsEnabled, threshold: DB.notifThreshold,
        theme: DB.theme, privacy: DB.privacyMode,
      };
    });
    eq(got.collections.join(','), '0,0,0,0', 'отсутствующие в копии коллекции становятся пустыми');
    eq(got.url, 'http://sync.test/restore', 'URL синка сохранён');
    eq(got.token, 'review-token', 'токен сохранён');
    eq(got.notifs && got.threshold === 77 && got.theme === 'dark' && got.privacy, true, 'device-local настройки сохранены');
  });

  check('авторитетная копия не откатывается старым merge настроек', async p => {
    const got = await p.evaluate(() => {
      const copy = {
        categories: ['Копия'], catIds: ['solo'], expenses: [], incomes: [], assets: [],
        banks: [], creditBanks: [], limits: {},
        specPlan: { '2026-01': { solo: 50 } },
        catOblig: { solo: true }, oneoffThreshold: 1234,
        listsMeta: { catOblig: 500, oneoffThreshold: 500 },
      };
      DB._lastSyncedSpecPlan = JSON.parse(JSON.stringify(copy.specPlan));
      _applyRestoredData(copy, true);
      mergePullData({
        specPlan: { '2026-01': { solo: 999 } },
        catOblig: { remote: true }, oneoffThreshold: 9999,
        listsMeta: { catOblig: 600, oneoffThreshold: 600 },
      });
      return { spec: DB.specPlan, oblig: DB.catOblig, threshold: DB.oneoffThreshold };
    });
    eq(got.spec['2026-01'].solo, 50, 'бронь из копии сохранена');
    eq(got.oblig.solo, true, 'разметка обязательных из копии сохранена');
    eq(got.threshold, 1234, 'порог из копии сохранён');
  });

  check('копия без новых настроек отправляет явные значения по умолчанию', async p => {
    const got = await p.evaluate(() => {
      _applyRestoredData({
        categories: ['Копия'], catIds: ['solo'], expenses: [], incomes: [], assets: [],
        banks: [], creditBanks: [], limits: {},
      }, true);
      const payload = buildPayload();
      return {
        hasOblig: Object.prototype.hasOwnProperty.call(payload, 'catOblig'),
        oblig: payload.catOblig,
        threshold: payload.oneoffThreshold,
      };
    });
    eq(got.hasOblig, true, 'пустая разметка попадает в payload');
    eq(got.oblig && Object.keys(got.oblig).length, 0, 'разметка явно пустая');
    eq(got.threshold, 6000, 'порог по умолчанию попадает в payload');
  });

  check('merge переносит удалённые ключи и бережёт локальные правки', async p => {
    const got = await p.evaluate(() => {
      DB.limits = { '2026-01': { a: 100 }, '2026-02': { a: 200 } };
      DB._lastSyncedLimits = JSON.parse(JSON.stringify(DB.limits));
      mergePullData({ limits: { '2026-01': { a: 100 } } });
      const deleted = !Object.prototype.hasOwnProperty.call(DB.limits, '2026-02');

      DB.specPlan = { '2026-01': { a: 100 }, '2026-02': { a: 300 } };
      DB._lastSyncedSpecPlan = { '2026-01': { a: 100 }, '2026-02': { a: 200 } };
      mergePullData({ specPlan: { '2026-01': { a: 100 } } });
      return { deleted, local: DB.specPlan['2026-02'] };
    });
    eq(got.deleted, true, 'неизменённый локальный ключ удалён вслед за снимком');
    eq(got.local && got.local.a, 300, 'несинхронизированная локальная правка сохранена');
  });

  check('порядок ключей не создаёт ложное изменение при merge', async p => {
    const changed = await p.evaluate(() => {
      DB.limits = { '2026-01': { a: 100, b: 200 } };
      DB._lastSyncedLimits = { '2026-01': { a: 100, b: 200 } };
      return mergePullData({ limits: { '2026-01': { b: 200, a: 100 } } });
    });
    eq(changed, false, 'каноническое сравнение игнорирует порядок ключей');
  });
});

suite(390, 'безопасность динамических аргументов', () => {
  check('ID расхода не становится кодом и открывает именно эту запись', async p => {
    const got = await p.evaluate(() => {
      const id = "x');window.__auditXss=1;//";
      DB.expenses.push({ id, date: today(), cat: 0, catId: DB.catIds[0], amount: 777.25, comment: 'review-xss', updatedAt: Date.now() });
      showPage('day'); toggleDaySearch();
      const inp = document.getElementById('exp-search');
      inp.value = 'review-xss';
      renderExpenseSearch();
      document.querySelector('#exp-search-result .entry-del').click();
      const out = {
        executed: window.__auditXss === 1,
        open: document.getElementById('modal-expense').classList.contains('open'),
        amount: document.getElementById('exp-amount').value,
      };
      closeModal('modal-expense');
      delete window.__auditXss;
      return out;
    });
    eq(got.executed, false, 'ID не выполняется как JavaScript');
    eq(got.open, true, 'модалка редактирования открыта');
    eq(got.amount, '777,25', 'открыта запись с полным исходным ID');
  });

  check('ID Drive-копии доходит до восстановления без выполнения кода', async p => {
    const got = await p.evaluate(() => {
      const id = "x');window.__auditXss=1;//";
      let received = null;
      const real = window.restoreDriveBackup;
      window.restoreDriveBackup = value => { received = value; };
      _renderBackupList([{ id, name: 'nto_data.bak.2026-10-14.json', date: '2026-10-14', size: 100 }]);
      document.querySelector('#backups-list button').click();
      window.restoreDriveBackup = real;
      const out = { received, executed: window.__auditXss === 1 };
      delete window.__auditXss;
      return out;
    });
    eq(got.executed, false, 'ID копии не выполняется');
    eq(got.received, "x');window.__auditXss=1;//", 'восстановление получает полный ID');
  });

  check('jsArg сохраняет сложную строку одним JS-литералом', async p => {
    const got = await p.evaluate(() => {
      const value = "\\'<>&\"";
      const encoded = jsArg(value);
      const decoder = document.createElement('textarea');
      decoder.innerHTML = encoded;
      const decoded = decoder.value;
      return { roundTrip: Function('return ' + decoded)(), value };
    });
    eq(got.roundTrip, got.value, 'JS и HTML-кодирование сохраняют строку');
  });
});

// Копейки (v1.84.0). parseMoney и раньше принимал «12,50», но fmt округлял до
// рубля (трата 12,50 читалась как 13₽), а setMoneyInput — при подстановке в поле,
// так что правка траты после «Сохранить» теряла копейки. Теперь копейки печатаются
// только когда они есть, круглые суммы — как раньше.
suite(390, 'копейки', () => {
  check('fmt печатает копейки только когда они есть', async p => {
    const got = await p.evaluate(() => ({
      kop: fmt(12.5), whole: fmt(1234), tail: fmt(0.1 + 0.2), big: fmt(12345.678), zero: fmt(-0.001),
      neg: fmt(-7.25), negExp: (-7.25).toLocaleString('ru-RU', { minimumFractionDigits: 2 }) + '₽',
      bigExp: (12345.68).toLocaleString('ru-RU', { minimumFractionDigits: 2 }) + '₽',
      h: fmtH(3.3), short: fmtShort(12.5),
    }));
    eq(got.kop, '12,50₽', 'с копейками');
    eq(got.whole, (1234).toLocaleString('ru-RU') + '₽', 'круглая — как раньше');
    eq(got.tail, '0,30₽', 'хвост сложения float погашен');
    eq(got.big, got.bigExp, 'округление до сотых');
    eq(got.zero, '0₽', 'без «-0»');
    eq(got.neg, got.negExp, 'отрицательная с копейками');
    if (got.h.replace(/<[^>]+>/g, '') !== '3,30₽') throw new Error('fmtH: ' + got.h); // ₽ — свой span (v1.86.0)
    eq(got.short, '13', 'fmtShort (оси, чипы) остаётся целым');
  });

  check('правка траты сохраняет копейки, поле режет третий знак', async p => {
    const got = await p.evaluate(() => {
      showPage('day', document.getElementById('nav-day'));
      DB.expenses.push({ id: 'kop1', date: today(), cat: 1, catId: DB.catIds[1], amount: 12.5, comment: 'коп', updatedAt: Date.now() });
      editExpense('kop1');
      const field = document.getElementById('exp-amount').value;
      saveExpense();
      const after = DB.expenses.find(x => x.id === 'kop1').amount;
      const shown = document.getElementById('page-day').textContent;
      const inp = document.getElementById('exp-amount');
      inp.value = '1234,567'; formatMoneyInput(inp);
      const cut = inp.value;
      setMoneyInput('exp-amount', 99.9);
      const nine = inp.value;
      setMoneyInput('exp-amount', 500);
      const whole = inp.value;
      closeModal('modal-expense');
      DB.expenses = DB.expenses.filter(x => x.id !== 'kop1');
      return { field, after, shown: /12,50₽/.test(shown), cut, nine, whole };
    });
    eq(got.field, '12,5', 'поле показывает копейки');
    eq(got.after, 12.5, 'после «Сохранить» копейки на месте');
    eq(got.shown, true, 'в списке дня трата с копейками');
    eq(got.cut.replace(/\s/g, ''), '1234,56', 'третий знак отрезан при наборе');
    eq(got.nine, '99,9', 'подстановка 99.9');
    eq(got.whole, '500', 'круглая подставляется без хвоста');
  });

  check('снимок счёта, сплит, бронь и порог не округляются до рубля', async p => {
    const got = await p.evaluate(() => {
      const t = today();
      DB.assets.push({ id: 'kopA', date: t, bank: 0, bankName: DB.banks[0], amount: 1000.55, updatedAt: Date.now() });
      openEditAssetDate(t, false);
      const field = document.getElementById('asset-edit-inp-0').value;
      closeModal('modal-asset-edit');
      DB.assets = DB.assets.filter(x => x.id !== 'kopA');

      document.getElementById('split-total').value = '1000,01';
      document.getElementById('split-parts').value = '3';
      document.getElementById('split-buy-date').value = t;
      _splitRegen();
      const parts = _splitGenPayments.map(x => x.amount).join('|');
      const sum = Math.round(_splitGenPayments.reduce((s, x) => s + x.amount, 0) * 100) / 100;
      _splitGenPayments = [];

      _specPlanWrite('cat0002', 150.75, '2030-01');
      const spec = DB.specPlan['2030-01']['cat0002'];
      delete DB.specPlan['2030-01'];

      const prevThr = DB.oneoffThreshold;
      setOneoffThreshold('5000,5');
      const thr = _oneoffThreshold();
      DB.oneoffThreshold = prevThr;
      return { field, parts, sum, spec, thr };
    });
    eq(got.field.replace(/\s/g, ''), '1000,55', 'поле снимка счёта с копейками');
    eq(got.parts, '333.33|333.33|333.35', 'части сплита до копейки, остаток — в последнем');
    eq(got.sum, 1000.01, 'сумма частей сходится с итогом');
    eq(got.spec, 150.75, 'бронь особых хранит копейки');
    eq(got.thr, 5000.5, 'порог «разовая?» хранит копейки');
  });
});

suite(390, 'шапка «Доходов»', () => {
  check('три колонки доходов', async p => {
    const got = await p.evaluate(() => {
      const cards = sel => [...document.querySelectorAll(sel + ' .summary-grid > .s-card')];
      showPage('income', document.getElementById('nav-income'));
      const i = cards('#page-income');
      const lbls = [...document.querySelectorAll('#page-income .summary-grid .s-lbl')].map(x => x.textContent).join('|');
      return { n: i.length, lbls };
    });
    eq(got.n, 3, 'три карточки');
    eq(got.lbls, 'Доход|Расходы|Баланс', 'подписи');
  });

  // v1.84.2: с копейками сумма шире трети экрана — колонки minmax(0,1fr) и
  // _fitVals ужимают шрифт, карточка не уезжает за правый край
  check('длинные суммы с копейками не выталкивают карточку за экран', async p => {
    const got = await p.evaluate(() => {
      DB.incomes.push({ id: 'fitI', date: today(), source: 'тест', amount: 1223628.37, updatedAt: Date.now() });
      showPage('income', document.getElementById('nav-income'));
      const vw = document.documentElement.clientWidth;
      const cards = [...document.querySelectorAll('#page-income .summary-grid > .s-card')];
      const vals = [...document.querySelectorAll('#page-income .summary-grid .s-val')];
      const r = { vw, right: Math.max(...cards.map(c => Math.round(c.getBoundingClientRect().right))),
        widths: cards.map(c => Math.round(c.getBoundingClientRect().width)).join('|'),
        fits: vals.every(v => v.scrollWidth <= v.clientWidth + 1),
        shrunk: parseFloat(getComputedStyle(vals[0]).fontSize), text: vals[0].textContent };
      DB.incomes = DB.incomes.filter(x => x.id !== 'fitI');
      showPage('income', document.getElementById('nav-income'));
      r.restored = parseFloat(getComputedStyle(vals[0]).fontSize);
      return r;
    });
    eq(got.right <= got.vw - 16, true, 'правая карточка в пределах отступа 16 px: ' + got.right + ' из ' + got.vw);
    eq(new Set(got.widths.split('|')).size, 1, 'карточки одной ширины: ' + got.widths);
    eq(got.fits, true, 'суммы влезают в карточки: ' + got.text);
    eq(got.shrunk < 16, true, 'шрифт длинной суммы ужат: ' + got.shrunk);
    eq(got.restored, 16, 'после короткой суммы шрифт штатный');
  });
});

suite(390, 'идеи v1.83.0 — демо', () => {
  check('годовой отчёт: дельты к прошлому году у категорий, групп и тегов', async p => {
    const got = await p.evaluate(() => {
      showPage('report', document.getElementById('nav-stats'));
      const sel = document.getElementById('report-year');
      const yr = String(new Date().getFullYear());
      sel.value = yr; renderReport();
      const cells = [...document.querySelectorAll('.rep-yoy')];
      const body = document.getElementById('report-body').textContent;
      const res = { n: cells.length, texts: cells.map(c => c.textContent), hdr: new RegExp('vs ' + (yr - 1)).test(body), sameSpan: new RegExp('vs ' + (yr - 1) + ' · [а-я]{3}').test(body) };
      sel.value = 'all'; renderReport();
      res.nAll = document.querySelectorAll('.rep-yoy').length;
      sel.value = yr; renderReport();
      return res;
    });
    if (got.n < 3) throw new Error('дельт слишком мало: ' + got.n);
    const bad = got.texts.filter(t => !/^([+−]\d+%|±0%|новое)$/.test(t));
    if (bad.length) throw new Error('формат дельты: ' + bad.join(' '));
    eq(got.hdr, true, 'заголовок «vs <прошлый год>»');
    eq(got.sameSpan, true, 'подпись окна сравнения «vs <год> · <мес>–<мес>»');
    eq(got.nAll, 0, 'за «всё время» сравнивать не с чем');
  });

  check('инвестиции: ставка годовых у счёта и по портфелю', async p => {
    const got = await p.evaluate(() => {
      showPage('assets', document.getElementById('nav-assets'));
      renderInvestments();
      const port = document.getElementById('investments-rate');
      return { portShown: port && port.style.display !== 'none', portTxt: port ? port.textContent : '', cards: document.querySelectorAll('#investments-list .inv-rate').length, invs: DB.investments.filter(v => !v._deleted).length };
    });
    eq(got.portShown, true, 'ставка портфеля показана');
    if (!/[+−]\d+(\.\d)?% годовых по портфелю/.test(got.portTxt)) throw new Error('текст портфеля: ' + got.portTxt);
    if (got.cards < 1) throw new Error('у счетов нет ставки, счетов: ' + got.invs);
  });
}, { demo: true });

// Дизайн-правки v1.85.0: пробел в суммах, короткий hex в темах, палитра,
// шапка «Бюджета», плоские списки, строчные заголовки, цвет статей,
// свёрнутая инструкция синка.
suite(390, 'дизайн v1.85.0', () => {
  check('разделитель тысяч в моно-сумме уже половины цифры', async p => {
    const got = await p.evaluate(() => {
      showPage('budget', document.getElementById('nav-budget'));
      const host = document.getElementById('sum-spent');
      const mk = t => { const s = document.createElement('span'); s.className = 's-val'; s.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'; s.textContent = t; host.parentElement.appendChild(s); const w = s.getBoundingClientRect().width; s.remove(); return w; };
      const digit = mk('11') - mk('1');
      const sep = mk('1 1') - mk('11');
      return { digit, sep, ws: getComputedStyle(host).wordSpacing };
    });
    eq(got.sep < got.digit * 0.5, true, `NBSP ${got.sep.toFixed(1)}px при цифре ${got.digit.toFixed(1)}px (word-spacing ${got.ws})`);
  });

  check('короткий hex в CSS-переменной не ломает цвета графиков', async p => {
    const got = await p.evaluate(() => {
      const root = document.documentElement;
      root.style.setProperty('--muted', '#888');
      const short = _chartColors().mutedBar;
      root.style.removeProperty('--muted');
      root.classList.add('dark');
      const dark = { muted: getComputedStyle(root).getPropertyValue('--muted').trim(), bar: _chartColors().mutedBar };
      root.classList.remove('dark');
      return { short, dark };
    });
    eq(got.short, 'rgba(136,136,136,0.35)', 'парсер разворачивает #888');
    eq(got.dark.muted.length, 7, 'в тёмной теме --muted шестизначный: ' + got.dark.muted);
    eq(/NaN/.test(got.dark.bar), false, 'mutedBar тёмной темы: ' + got.dark.bar);
  });

  check('палитра категорий: 11 шестизначных уникальных цветов', async p => {
    const got = await p.evaluate(() => ({
      n: CAT_COLORS.length, uniq: new Set(CAT_COLORS).size,
      hex: CAT_COLORS.every(c => /^#[0-9a-f]{6}$/.test(c)),
      tagsIn: INCOME_TAG_COLORS.every(c => CAT_COLORS.includes(c)),
      defIn: Object.values(DEFAULT_COLORS).every(c => CAT_COLORS.includes(c)),
    }));
    eq(got.n, 11, 'цветов'); eq(got.uniq, 11, 'уникальных'); eq(got.hex, true, 'формат');
    eq(got.tagsIn, true, 'цвета тегов — из той же палитры');
    eq(got.defIn, true, 'цвета по умолчанию — из той же палитры');
  });

  check('единая сводка месяца с прогнозом и резервом', async p => {
    eq(await p.evaluate(()=>{
      showPage('budget');
      const el=id=>document.getElementById(id);
      const {y,m}=currentMonth;
      const left=getLimits(y,m).reduce((a,b)=>a+b,0)-getMonthExpenses(y,m).reduce((a,e)=>a+e.amount,0);
      return el('sum-left').textContent===fmt(Math.abs(left)) &&
        parseFloat(getComputedStyle(el('sum-left')).fontSize)>parseFloat(getComputedStyle(el('sum-spent')).fontSize) &&
        ['sum-left','sum-spent','sum-limit','budget-progress-bar','budget-forecast','budget-obl-row'].every(id=>el('budget-summary').contains(el(id)));
    }),true,'остаток крупнее потраченного');
  });

  check('списки — плоские строки внутри одной карточки', async p => {
    const got = await p.evaluate(() => {
      showPage('day', document.getElementById('nav-day'));
      const list = document.getElementById('entry-list');
      // В фикстуре на один день — не больше одной траты: подсыпаем две на сегодня
      const tmp = [{ id: 'dsgA', cat: 1, amount: 100, comment: 'a' }, { id: 'dsgB', cat: 2, amount: 200, comment: 'b' }]
        .map(e => ({ ...e, date: today(), catId: DB.catIds[e.cat], updatedAt: Date.now() }));
      DB.expenses.push(...tmp); renderDay();
      const rows = [...list.querySelectorAll('.entry-row')];
      const d = { rows: rows.length, listBorder: getComputedStyle(list).borderTopStyle,
        rowRadius: rows.map(r => getComputedStyle(r).borderTopLeftRadius), rowBorder: rows.some(r => r.matches(".entry-row + .entry-row")) && rows.filter(r => r.matches(".entry-row + .entry-row")).every(r => getComputedStyle(r).borderTopWidth !== '0px') };
      DB.expenses = DB.expenses.filter(e => !tmp.some(t => t.id === e.id)); renderDay();
      showPage('settings', document.getElementById('nav-settings'));
      const sl = document.querySelector('#page-settings .settings-list');
      d.setBorder = getComputedStyle(sl).borderTopStyle;
      d.setRadius = getComputedStyle(sl.querySelector('.setting-row')).borderTopLeftRadius;
      showPage('assets', document.getElementById('nav-assets'));
      const ar = document.querySelector('#assets-list > .asset-row');
      d.assetRadius = ar ? getComputedStyle(ar).borderTopLeftRadius : '0px';
      return d;
    });
    eq(got.rows > 1, true, 'на «Дне» есть строки: ' + got.rows);
    eq(got.listBorder, 'solid', 'рамка у контейнера списка');
    eq(got.rowRadius.every(r => r === '0px'), true, 'строки без радиуса: ' + [...new Set(got.rowRadius)].join(','));
    eq(got.rowBorder, true, 'между строками разделитель');
    eq(got.setBorder, 'solid', 'рамка у блока настроек');
    eq(got.setRadius, '0px', 'строка настроек без радиуса');
    eq(got.assetRadius, '0px', 'строка счёта без радиуса');
  });

  check('пустой день — без рамки', async p => {
    const got = await p.evaluate(() => {
      showPage('day', document.getElementById('nav-day'));
      const list = document.getElementById('entry-list');
      for (let i = 0; i < 40 && !list.classList.contains('empty'); i++) changeDay(1);
      return { empty: list.classList.contains('empty'), border: getComputedStyle(list).borderTopStyle };
    });
    eq(got.empty, true, 'нашёлся пустой день');
    eq(got.border, 'none', 'рамки нет');
  });

  check('заголовки секций строчные, цветом текста', async p => {
    const got = await p.evaluate(() => {
      showPage('stats', document.getElementById('nav-stats'));
      document.getElementById('grouped-fold').open=true;
      const text = getComputedStyle(document.body).color;
      const pick = sel => [...document.querySelectorAll(sel)].filter(e => e.offsetParent).slice(0, 3)
        .map(e => ({ tt: getComputedStyle(e).textTransform, col: getComputedStyle(e).color === text }));
      return { sec: pick('.sec-title'), ch: pick('.chart-title'), inl: [...document.querySelectorAll('#page-stats [style*="uppercase"]')].length };
    });
    eq(got.ch.length > 0 && got.ch.every(x => x.tt === 'none' && x.col), true, 'заголовки карточек: ' + JSON.stringify(got.ch));
    eq(got.inl, 0, 'инлайновых uppercase на «Аналитике»');
  });

  // v1.86.2: доход — синим (как ряд «Доходы» на графике), расход — чернилами,
  // зелёный/красный — только у знака («Баланс», «Накоплено»)
  check('доход синим, расход чернилами, цвет знака только у состояния', async p => {
    const got = await p.evaluate(() => {
      showPage('income', document.getElementById('nav-income'));
      const text = getComputedStyle(document.body).color;
      const probe = document.createElement('i'); probe.style.color = 'var(--blue)'; document.body.appendChild(probe);
      const blue = getComputedStyle(probe).color; probe.remove();
      const inc = document.getElementById('income-total'), exp = document.getElementById('income-expenses'), bal = document.getElementById('income-balance');
      showPage('stats', document.getElementById('nav-stats'));
      const sum = document.getElementById('stats-summary');
      const cells = [...sum.querySelectorAll('div[style*="font-weight:700"]')].slice(0, 2).map(c => getComputedStyle(c).color);
      showPage('report', document.getElementById('nav-report') || document.getElementById('nav-stats'));
      const rep = [...document.querySelectorAll('#rep-summary .rep-val')].slice(0, 2).map(c => getComputedStyle(c).color);
      return { blue, incCls: inc.className, incCol: getComputedStyle(inc).color, expCol: getComputedStyle(exp).color, balCls: bal.className,
        statsExp: cells[0], statsInc: cells[1], repInc: rep[0], repExp: rep[1], text };
    });
    eq(/\bok\b/.test(got.incCls), false, 'у «Доход» нет постоянного зелёного: ' + got.incCls);
    eq(got.incCol, got.blue, '«Доход» на вкладке синим');
    eq(got.expCol, got.text, '«Расходы» на вкладке чернилами');
    eq(/\b(ok|over)\b/.test(got.balCls), true, '«Баланс» остаётся состоянием: ' + got.balCls);
    eq(got.statsInc === got.blue && got.statsExp === got.text, true, 'сводка «Аналитики»: доход синий, расход чернилами');
    eq(got.repInc === got.blue && got.repExp === got.text, true, 'отчёт: доход синий, расход чернилами');
  });

  check('инструкция по Apps Script свёрнута после настройки URL', async p => {
    const got = await p.evaluate(() => {
      showPage('settings', document.getElementById('nav-settings'));
      document.querySelector('#st-items [data-group="3"] button').click();
      const help = document.getElementById('sync-help'), tg = document.getElementById('sync-help-toggle');
      const vis = el => !!(el.offsetWidth || el.offsetHeight);
      const saved = DB.syncUrl;
      DB.syncUrl = ''; renderSettings(); help.parentElement.open=false;
      const before = { help: vis(help), tg: vis(tg) };
      DB.syncUrl = 'https://script.google.com/macros/s/test/exec'; renderSettings();
      const after = { help: vis(help), tg: vis(tg), ready: document.body.classList.contains('sync-ready') };
      tg.click();
      const opened = vis(help);
      DB.syncUrl = ''; renderSettings(); help.parentElement.open=false;
      const reset = { help: vis(help), tg: vis(tg) };
      DB.syncUrl = saved; renderSettings();
      return { before, after, opened, reset };
    });
    eq(!got.before.help && got.before.tg, true, 'без URL: доступна раскрываемая инструкция');
    eq(got.after.ready && !got.after.help && got.after.tg, true, 'с URL: инструкция спрятана, строка-переключатель видна');
    eq(got.opened, true, 'тап по строке раскрывает инструкцию');
    eq(!got.reset.help && got.reset.tg, true, 'после сброса URL всё как было');
  });
});

// Дизайн-правки v1.86.0: герой «Дня», счета раньше
// графиков, обязательные в герое, вклады карточкой, знак ₽ отдельным span,
// даты без ISO, оси без единиц, сводка по три строки, настройки без эмодзи,
// очистка отдельно, тап по строке = правка.
suite(390, 'дизайн v1.86.0', () => {
  check('шапка «Дня» — герой из двух ячеек, сумма дня печатается один раз', async p => {
    const got = await p.evaluate(() => {
      showPage('day', document.getElementById('nav-day'));
      currentDay = today(); renderDay();
      const hero = document.getElementById('day-hero');
      const env = document.getElementById('day-envelope');
      const t = s => (s.match(/\d[\d  ]*₽/g) || []).map(x => x.replace(/\D/g, ''));
      return {
        cls: hero.className, cells: hero.querySelectorAll('.bh-cell').length,
        envInHero: env.parentElement === hero,
        special: DB.expenses.some(e => !e._deleted && e.date===today() && _isSpec(e)),
        lbl: document.getElementById('day-total-lbl').textContent,
        total: t(document.getElementById('day-total').textContent)[0],
        envNums: t(env.textContent),
        hasSpent: /потрачено/.test(env.textContent),
      };
    });
    eq(/\bbh\b/.test(got.cls), true, 'класс .bh');
    eq(got.cells, 2, 'ячеек');
    eq(got.envInHero, true, 'конверт — ячейка героя');
    eq(got.lbl, got.special?'Всего за день':'Потрачено', 'подпись суммы дня');
    eq(got.hasSpent, false, 'в конверте нет «потрачено»');
    eq(got.envNums.includes(got.total), false, 'сумма дня в конверте не повторяется');
  });

  check('в «Дне» подсказка пустого дня — про строку ввода', async p => {
    const got = await p.evaluate(() => {
      showPage('day');
      const list = document.getElementById('entry-list');
      for (let i = 0; i < 40 && !list.classList.contains('empty'); i++) changeDay(1);
      const txt = list.textContent;
      currentDay = today(); renderDay();
      return { txt, ph: document.getElementById('qa-amount').placeholder };
    });
    eq(/Нажмите \+/.test(got.txt), false, 'пустой день не зовёт нажать +: ' + got.txt.trim());
    eq(got.ph, 'Сумма', 'плейсхолдер быстрого ввода');
  });

  check('«Активы» на телефоне: графики раньше счетов (v1.86.2, откат порядка v1.86.0)', async p => {
    const got = await p.evaluate(() => {
      showPage('assets', document.getElementById('nav-assets'));
      const l = document.getElementById('assets-lists').getBoundingClientRect();
      const c = document.getElementById('assets-charts').getBoundingClientRect();
      return { listsTop: l.top, chartsTop: c.top, order: !!(document.getElementById('assets-lists').compareDocumentPosition(document.getElementById('assets-charts')) & Node.DOCUMENT_POSITION_FOLLOWING) };
    });
    eq(got.order, false, 'в DOM графики идут первыми');
    eq(got.chartsTop < got.listsTop, true, `графики (${Math.round(got.chartsTop)}) выше счетов (${Math.round(got.listsTop)})`);
  });

  check('обязательные — ячейка героя «Бюджета», тап открывает бронь', async p => {
    const got = await p.evaluate(() => {
      showPage('budget', document.getElementById('nav-budget'));
      const obl = document.getElementById('budget-obl-row');
      if (!obl) return { none: true };
      const inHero = obl.parentElement === document.getElementById('budget-days-row');
      const lbl = obl.querySelector('.bh-lbl')?.textContent;
      obl.querySelector('.bh-val').click();
      const open = !!document.getElementById('modal-spec').offsetParent || getComputedStyle(document.getElementById('modal-spec')).display !== 'none';
      closeModal('modal-spec');
      // v1.86.1: подпись «оплачено · ждём · разовые» своей строкой и целиком,
      // шеврон сразу за суммой, цифры героя по центру ячейки
      const sub = obl.querySelector('.bh-sub'), val = obl.querySelector('.bh-val');
      const sr = sub.getBoundingClientRect(), vr = val.getBoundingClientRect();
      const chev = obl.querySelector('.bh-chev');
      const cell = document.querySelector('#budget-days-row .bh-cell');
      return { inHero, lbl, open, cls: obl.className,
        subBelowVal: sr.top >= vr.bottom - 1, subFits: sub.scrollWidth <= sub.clientWidth + 1,
        subOverflow: getComputedStyle(sub).textOverflow, chevInVal: chev?.parentElement === val,
        align: getComputedStyle(cell).textAlign, card: getComputedStyle(document.querySelector('.summary-grid .s-card')).textAlign };
    });
    if (got.none) throw new Error('строки обязательных нет (фикстура должна её давать)');
    eq(got.inHero, true, 'ячейка внутри #budget-days-row');
    eq(/bh-cell/.test(got.cls) && /bh-obl/.test(got.cls), true, 'классы: ' + got.cls);
    eq(got.lbl, 'Обязательные к оплате', 'подпись');
    eq(got.open, true, 'тап по сумме открывает модалку брони');
    eq(got.subBelowVal, true, 'подпись под суммой, а не в одной строке с ней');
    eq(got.subFits && got.subOverflow !== 'ellipsis', true, 'подпись не обрезана троеточием');
    eq(got.chevInVal, true, 'шеврон стоит сразу за суммой');
    eq(got.align === 'center' && got.card === 'center', true, 'герой и карточки сводки по центру');
  });

  check('знак рубля — отдельный span, текст суммы не меняется', async p => {
    const got = await p.evaluate(() => {
      const h = fmtH(1234.5);
      const el = document.createElement('div'); el.innerHTML = h; document.body.appendChild(el);
      const cur = el.querySelector('.cur');
      const r = { text: el.textContent, expected: fmt(1234.5), hasCur: !!cur, curText: cur && cur.textContent,
        smaller: cur && parseFloat(getComputedStyle(cur).fontSize) < parseFloat(getComputedStyle(el).fontSize),
        prvWraps: el.firstElementChild.className === 'prv' };
      el.remove(); return r;
    });
    eq(got.text, got.expected, 'textContent как у fmt');
    eq(got.hasCur && got.curText === '₽', true, '.cur со знаком');
    eq(got.smaller, true, '₽ мельче цифр');
    eq(got.prvWraps, true, 'внешняя обёртка по-прежнему .prv');
  });

  check('даты без ISO: «17 окт» в текущем году, с годом — в другом', async p => {
    const got = await p.evaluate(() => {
      const y = new Date().getFullYear();
      return {
        cur: fmtDate(y + '-10-05'), prev: fmtDate((y - 1) + '-02-09'), wd: fmtDate(y + '-10-05', { weekday: true }),
        full: fmtDate(y + '-10-05', { year: true }), hdr: (showPage('day', document.getElementById('nav-day')), currentDay = today(), renderDay(), document.getElementById('day-label').textContent),
        inc: (showPage('income', document.getElementById('nav-income')), document.getElementById('income-list').textContent),
        hist: (showPage('assets', document.getElementById('nav-assets')), [...document.querySelectorAll('#assets-history-table td:first-child')].map(td => td.textContent)),
      };
    });
    eq(got.cur, '5 окт', 'текущий год без года');
    eq(got.prev, '9 фев ' + (new Date().getFullYear() - 1), 'прошлый год с годом');
    eq(/^[А-Я][а-я], 5 окт$/.test(got.wd), true, 'с днём недели: ' + got.wd);
    eq(got.full, '5 окт ' + new Date().getFullYear(), 'year: true');
    eq(/^Сегодня, \d{1,2} [а-я]{3}$/.test(got.hdr), true, 'шапка дня строчным месяцем: ' + got.hdr);
    eq(/\d{4}-\d{2}-\d{2}/.test(got.inc), false, 'ISO в списке доходов');
    eq(got.hist.every(t => !/\d{4}-\d{2}/.test(t)), true, 'ISO в истории активов: ' + got.hist.join(','));
  });

  check('оси графиков без единицы на каждом делении', async p => {
    const got = await p.evaluate(() => {
      showPage('stats', document.getElementById('nav-stats'));
      document.getElementById('grouped-fold').open=true;
      const lab = k => charts[k] && charts[k].scales && charts[k].scales.y ? charts[k].scales.y.ticks.map(t => String(t.label)).join(' ') : '';
      return { cushion: lab('cushion'), grouped: lab('grouped'), weekday: lab('weekday') };
    });
    eq(/мес/.test(got.cushion), false, 'подушка: ' + got.cushion);
    eq(/₽/.test(got.grouped + got.weekday), false, 'деньги: ' + got.grouped + ' | ' + got.weekday);
  });

  check('сводка «Аналитики» на телефоне: по три строки и «ещё N», состояние помнится', async p => {
    const got = await p.evaluate(() => {
      showPage('stats', document.getElementById('nav-stats'));
      const col = [...document.querySelectorAll('#stats-summary .ss-col')].find(c => c.querySelector('.ss-toggle'));
      if (!col) return { none: true, rows: [...document.querySelectorAll('#stats-summary .ss-list')].map(l => l.querySelectorAll('.ss-row').length) };
      const vis = r => [...r.children].some(ch => ch.offsetParent);
      const rows = [...col.querySelectorAll('.ss-row')];
      const before = rows.filter(vis).length;
      const tg = col.querySelector('.ss-toggle'); const label = tg.textContent;
      tg.click();
      const after = [...col.querySelectorAll('.ss-row')].filter(vis).length;
      renderStats();
      const col2 = [...document.querySelectorAll('#stats-summary .ss-col')].find(c => c.querySelector('.ss-toggle'));
      const kept = [...col2.querySelectorAll('.ss-row')].filter(vis).length;
      col2.querySelector('.ss-toggle').click();
      return { total: rows.length, before, after, kept, label };
    });
    if (got.none) throw new Error('ни в одном списке сводки нет «ещё»: строк ' + got.rows.join(','));
    eq(got.before, 3, 'видно строк до раскрытия');
    eq(/^ещё \d+$/.test(got.label), true, 'подпись: ' + got.label);
    eq(got.after, got.total, 'после «ещё» видны все');
    eq(got.kept, got.total, 'после перерисовки раскрытие сохранилось');
  });

  check('настройки: без эмодзи в строках, очистка — отдельной карточкой внизу', async p => {
    const got = await p.evaluate(() => {
      showPage('settings', document.getElementById('nav-settings'));
      const labels = [...document.querySelectorAll('#page-settings .setting-label')].map(l => l.textContent.trim());
      const emoji = labels.filter(t => /^[^\wА-Яа-яЁё]/.test(t) && !/^[A-Za-zА-Яа-яЁё]/.test(t));
      const dz = document.getElementById('danger-zone');
      const lists = [...document.querySelectorAll('#page-settings .settings-list')];
      return { emoji, dzLast: lists[lists.length - 1] === dz, dzRows: dz ? dz.querySelectorAll('.setting-row').length : 0 };
    });
    eq(got.emoji.length, 0, 'строки с эмодзи: ' + got.emoji.join(' | '));
    eq(got.dzLast && got.dzRows === 1, true, 'очистка — последний блок из одной строки');
  });

  check('вклады — карточка со строками, действия текстом; тап по строке «Дня» открывает правку', async p => {
    const got = await p.evaluate(() => {
      showPage('deposits');
      const list = document.getElementById('deposits-list');
      const rows = [...list.querySelectorAll('.dep-row')];
      const r = { depCls: list.className, border: getComputedStyle(list).borderTopStyle, rows: rows.length,
        pills: list.querySelectorAll('.btn').length, links: list.querySelectorAll('.dep-actions button').length };
      showPage('day', document.getElementById('nav-day'));
      onDayCalChange(DB.expenses.find(e => !e._deleted).date);
      r.pencils = document.querySelectorAll('#entry-list use[href="#i-edit"]').length;
      const row = [...document.querySelectorAll('#entry-list .entry-row')].find(x => x.onclick);
      row.click();
      r.modal = getComputedStyle(document.getElementById('modal-expense')).display !== 'none';
      r.title = document.getElementById('expense-modal-title').textContent;
      closeModal('modal-expense');
      return r;
    });
    eq(/dep-list/.test(got.depCls), true, 'класс контейнера: ' + got.depCls);
    eq(got.rows === 0 || got.border === 'solid', true, 'рамка у карточки вкладов');
    eq(got.pencils, 0, 'карандашей в списке дня');
    eq(got.modal && got.title === 'Редактировать', true, 'тап по строке открыл правку: ' + got.title);
  });
});

suite(1600, 'дизайн v1.86.0 — десктоп', () => {
  check('высота холста от ширины, сводка с раскрытием, график в полуширине', async p => {
    const got = await p.evaluate(() => {
      showPage('stats', document.getElementById('nav-stats'));
      document.querySelector('#daily-fold').open=true;
      const box = document.querySelector('#cw-daycompare .chart-box').getBoundingClientRect();
      document.getElementById('grouped-fold').open=true;
      document.getElementById('weekday-fold').open=true;
      const wk = document.querySelector('#cw-weekday .chart-box').getBoundingClientRect();
      const grouped = document.getElementById('cw-grouped').getBoundingClientRect();
      const page = document.getElementById('page-stats').getBoundingClientRect();
      renderStats();
      const toggles = [...document.querySelectorAll('#stats-summary .ss-toggle')].filter(t => t.offsetParent).length;
      const hidden = [...document.querySelectorAll('#stats-summary .ss-row.ss-more > *')].filter(e => !e.offsetParent).length;
      return { boxH: box.height, boxW: box.width, wkH: wk.height, wkW: wk.width, groupedW: grouped.width, pageW: page.width, toggles, hidden };
    });
    eq(got.boxH >= 200 && got.boxH <= 360, true, `«День за днём» ${Math.round(got.boxW)}×${Math.round(got.boxH)}`);
    eq(got.wkH===200 || Math.abs(got.wkW / got.wkH - 2.4) < 0.15 || got.wkH === 360, true, `дни недели ${Math.round(got.wkW)}×${Math.round(got.wkH)}`);
    eq(got.groupedW < got.pageW * 0.6, true, `структура ${Math.round(got.groupedW)} из ${Math.round(got.pageW)}`);
    eq(got.toggles>0 && got.hidden>0,true,'на компьютере тоже три строки и ещё');
  });
});

suite(360, 'калькулятор v1.86.3', () => {
  // Задать поля калькулятора и пересчитать; вернуть печатаемые цифры
  const calc = (p, o) => p.evaluate(o => {
    showPage('calc');
    setCalcMode('period');
    setMoneyInput('calc-start', o.start); setMoneyInput('calc-monthly', o.monthly || 0);
    document.getElementById('calc-rate').value = o.rate;
    document.getElementById('calc-infl').value = 0;
    document.getElementById('calc-cap').value = o.cap || 'monthly';
    document.getElementById('calc-duration').value = o.n;
    setCalcUnit(o.unit, document.querySelector(`#calc-unit-btns [data-val=${o.unit}]`));
    const t = id => document.getElementById(id).textContent.replace(/\s/g, '');
    return { eff: t('calc-eff-rate'), profit: t('calc-profit'), yearly: t('calc-yearly') };
  }, o);

  check('чипы срока помещаются в карточку на 360 px', async p => {
    const got = await p.evaluate(() => {
      showPage('calc');
      const c = document.getElementById('calc-duration-card').getBoundingClientRect();
      const b = document.getElementById('calc-unit-btns').getBoundingClientRect();
      return { cR: c.right, bR: b.right, bL: b.left, cL: c.left, order: [...document.querySelectorAll('#calc-unit-btns .cu-btn')].map(x => x.dataset.val).join() };
    });
    eq(got.bR <= got.cR - 8 && got.bL >= got.cL, true, `чипы ${Math.round(got.bL)}–${Math.round(got.bR)}, карточка ${Math.round(got.cL)}–${Math.round(got.cR)}`);
    eq(got.order, 'days,months,years', 'порядок дни → мес → лет');
  });

  check('14% на 14 дней — эффективная 14%, доход в год по фактическим дням', async p => {
    const got = await calc(p, { start: 100000, rate: 14, n: 14, unit: 'days' });
    eq(got.eff, '14.00%', 'короткий срок не наращивается переоткрытием');
    // 100 000 × 14% × 14/365,25 = 536,62 → в год ровно 14 000
    eq(got.yearly, '14000₽', 'доход в год = доход за срок × 365,25/14');
  });

  check('6 мес — простой пересчёт доходности за срок; год — сложная ставка', async p => {
    const half = await calc(p, { start: 100000, rate: 14, n: 6, unit: 'months' });
    eq(half.eff, (((1 + 0.14 / 12) ** 6 - 1) * 2 * 100).toFixed(2) + '%', '6 мес: (1+r/12)^6 − 1, ×2');
    const year = await calc(p, { start: 100000, rate: 14, n: 1, unit: 'years' });
    eq(year.eff, (((1 + 0.14 / 12) ** 12 - 1) * 100).toFixed(2) + '%', '1 год: (1+r/12)^12 − 1');
    const two = await calc(p, { start: 100000, rate: 14, n: 2, unit: 'years' });
    eq(two.eff, year.eff, '2 года без пополнений — та же годовая, не сумма за срок пополам');
  });

  check('калькулятор открывается из «Активов» и со страницы вкладов, «‹» ведёт обратно', async p => {
    const got = await p.evaluate(() => {
      const back = () => { document.getElementById('calc-back').click(); return currentPage; };
      showPage('deposits');
      const depLink = [...document.querySelectorAll('#page-deposits .sec-action')].find(e => e.textContent === 'Калькулятор');
      depLink.click();
      const r1 = currentPage, b1 = back();
      showPage('assets', document.getElementById('nav-assets'));
      const asBtn = [...document.querySelectorAll('#page-assets .btn')].find(e => e.textContent.trim() === 'Калькулятор');
      const history = document.getElementById('assets-history-wrap');
      asBtn.click();
      const r2 = currentPage, b2 = back();
      return { r1, b1, r2, b2, afterHistory: history.nextElementSibling.contains(asBtn) };
    });
    eq(got.r1 + '→' + got.b1, 'calc→deposits', 'со вкладов и обратно');
    eq(got.r2 + '→' + got.b2, 'calc→assets', 'из «Активов» и обратно');
    eq(got.afterHistory, true, 'калькулятор после истории');
  });

  check('переход со вклада ставит срок в днях, даже если до этого стояли годы', async p => {
    const got = await p.evaluate(() => {
      showPage('calc');
      setCalcUnit('years', document.querySelector('#calc-unit-btns [data-val=years]'));
      const end = new Date(); end.setDate(end.getDate() + 45);
      const ds = end.toISOString().slice(0, 10);
      DB.deposits = [{ id: 'dc1', name: 'x', amount: 50000, rate: 14, openDate: today(), endDate: ds, capitalization: 'monthly' }];
      _depToCalc('dc1');
      const r = { unit: document.getElementById('calc-unit').value, n: document.getElementById('calc-duration').value,
        active: document.querySelector('#calc-unit-btns .cu-btn.active').dataset.val };
      DB.deposits = [];
      return r;
    });
    eq(got.unit + '/' + got.active, 'days/days', 'единица и подсветка');
    eq(Math.abs(+got.n - 45) <= 1, true, `срок ${got.n} дн`);
  });
});

// Средний расход — про «обычный месяц»: разовые (ноутбук, оплата связи на два
// года вперёд) не повторятся и не должны тянуть ⌀, подушку и подсказки лимитов.
// Столбцы графиков остаются полными; на «Расходах по группам» — тогл.
suite(390, 'средние без разовых v1.87.0', () => {
  const addOneoff = p => p.evaluate(() => {
    const d = new Date(); let y = d.getFullYear(), m = d.getMonth() - 1; if (m < 0) { m = 11; y--; }
    // Чеки одной сюиты делят страницу — добавляем ровно одну разовую
    DB.expenses = DB.expenses.filter(e => e.id !== 'one1');
    DB.expenses.push({ id: 'one1', date: monthKey(y, m) + '-10', cat: 1, catId: DB.catIds[1], amount: 12000, comment: 'ноутбук', oneoff: true, updatedAt: 1 });
    saveDB();
    return monthKey(y, m);
  });
  const digitsOf = (p, sel) => p.evaluate(s => {
    const el = document.querySelector(s);
    return el ? (el.textContent.match(/\d/g) || []).join('') : null;
  }, sel);

  check('⌀ расход в аналитике без разовых, столбец полный', async p => {
    await addOneoff(p);
    const r = await p.evaluate(() => {
      window.showPage('stats', document.getElementById('nav-stats'));
      setStatsPeriod(6);
      const ds = charts.incVsExp.data.datasets[1].data;
      return {
        bs: [...document.querySelectorAll('#inc-exp-avg b')].map(b => (b.textContent.match(/\d/g) || []).join('')),
        txt: document.getElementById('inc-exp-avg').textContent,
        bar: ds[ds.length - 2],
      };
    });
    eq(r.bs[1], '50000', '⌀ расход без разовой: ' + r.txt);
    eq(/без разовых/.test(r.txt), true, 'подписано «без разовых»');
    eq(r.bar, 62000, 'столбец прошлого месяца — со всеми тратами');
  });

  check('подушка и подсказки лимитов без разовых', async p => {
    // Прошлая проверка уже добавила разовую — убираем, иначе «до» её содержит
    const before = await p.evaluate(() => {
      DB.expenses = DB.expenses.filter(e => e.id !== 'one1'); saveDB();
      window.showPage('budget', document.getElementById('nav-budget'));
      window.openLimitEditor();
      return _limitAvgs[1];
    });
    const mk = await addOneoff(p);
    const r = await p.evaluate(mk => {
      loadLimitEditor();
      return { lim: _limitAvgs[1], exp: _expTotalsByMonth()[mk] };
    }, mk);
    eq(typeof before === 'number' && before > 0, true, 'у категории есть ⌀ до разовой: ' + before);
    eq(r.lim, before, 'подсказка ⌀ категории не выросла от разовой');
    eq(r.exp, 50000, 'расход месяца для подушки без разовой');
  });

  check('«Расходы по группам»: по умолчанию без разовых, тогл возвращает', async p => {
    await p.evaluate(() => window.showPage('stats', document.getElementById('nav-stats')));
    await p.evaluate(()=>{document.getElementById('grouped-fold').open=true});
    await p.evaluate(() => setStatsPeriod(6));
    // В фикстуре уже есть разовая (legacy special в необязательной категории) —
    // но в текущем месяце, а среднее берёт только завершённые.
    await addOneoff(p);
    await p.evaluate(() => renderStats());
    eq(await p.evaluate(() => getComputedStyle(document.getElementById('grouped-oneoff-toggle')).display), 'flex', 'есть разовые — тогл виден');
    eq(await p.evaluate(() => document.getElementById('gom-reg').getAttribute('aria-pressed')), 'true', 'по умолчанию «Без разовых»');
    eq(await digitsOf(p, '#grouped-avg .sa-avg'), '50000', '⌀ без разовой');
    await p.evaluate(() => setGroupedOneoff(true));
    eq(await digitsOf(p, '#grouped-avg .sa-avg'), '62000', '«Все» — ⌀ с разовой');
    eq(await digitsOf(p, '#grouped-avg .sa-sum'),
      await p.evaluate(() => String(Math.round(_stackVisTotals(charts.grouped).reduce((s, v) => s + v, 0)))),
      'сумма = нарисованные столбцы');
    eq(await p.evaluate(() => uiGet('groupedInclOneoff')), '1', 'выбор запомнен');
  });

  check('тогл помещается в карточку на 390', async p => {
    // Ширину документа здесь не мерим: сразу после showPage страница едет
    // анимацией slide-r и временно шире экрана. Сравнение с карточкой от сдвига не зависит.
    const r = await p.evaluate(() => {
      setGroupedViewMode('cats');
      const card = document.querySelector('#cw-grouped .chart-card').getBoundingClientRect();
      const t = document.getElementById('grouped-oneoff-toggle').getBoundingClientRect();
      return { right: t.right, cardRight: card.right, left: t.left, cardLeft: card.left };
    });
    eq(r.right <= r.cardRight + 0.5 && r.left >= r.cardLeft - 0.5, true, `тогл внутри карточки (${r.left}–${r.right} в ${r.cardLeft}–${r.cardRight})`);
  });
});

suite(1600, 'дизайн v1.85.0 — десктоп', () => {
  check('рабочие вкладки — до 1040 px, настройки — 1152 px, аналитика во всю ширину', async p => {
    const got = await p.evaluate(() => {
      const w = id => { showPage(id, document.getElementById('nav-' + id)); return Math.round(document.getElementById('page-' + id).getBoundingClientRect().width); };
      const r = { day: w('day'), budget: w('budget'), income: w('income'), settings: w('settings'), stats: w('stats'), assets: w('assets') };
      showPage('budget', document.getElementById('nav-budget'));
      const summary = document.getElementById('budget-summary').getBoundingClientRect();
      const page = document.getElementById('page-budget').getBoundingClientRect();
      r.summaryRight = Math.round(summary.right); r.pageRight = Math.round(page.right);
      return r;
    });
    for (const k of ['day', 'budget', 'income']) eq(got[k], 1040, `#page-${k}`);
    eq(got.settings, 1152, 'ширина настроек');
    eq(got.stats > 1000 && got.assets > 1000, true, `аналитика ${got.stats}, активы ${got.assets}`);
    eq(got.summaryRight, got.pageRight - 16, `Сводка у края колонки: ${got.summaryRight} при крае ${got.pageRight}`);
  });
});

suite(390, 'Telegram Mini App — среда', () => {
  check('platform unknown не включает Telegram', async p => {
    const got = await p.evaluate(() => ({
      detected: _tgWebApp() !== null,
      init: _telegramInit(),
      vars: document.documentElement.style.getPropertyValue('--tg-content-top'),
    }));
    eq(got.detected, false, 'обычный браузер');
    eq(got.vars, '', 'Telegram inset не установлен');
  });
});

suite(390, 'Telegram Mini App — жизненный цикл', () => {
  check('expand и ready вызываются, init не дублируется', async p => {
    const got = await p.evaluate(() => {
      const calls = [];
      window.Telegram = { WebApp: {
        platform: 'ios',
        expand(){ calls.push('expand'); },
        ready(){ calls.push('ready'); },
      } };
      _telegramInit(); _telegramInit(); _telegramReady();
      return { detected: _tgWebApp() !== null, calls };
    });
    eq(got.detected, true, 'Telegram ios');
    eq(got.calls.join(','), 'expand,ready', 'вызовы SDK');
  });
});

suite(390, 'Telegram Mini App — тема', () => {
  check('auto следует Telegram, явная тема сохраняется, цвета оболочки синхронизируются', async p => {
    await p.evaluate(() => {
      const calls = {}, handlers = {};
      window.Telegram = { WebApp: {
        platform: 'ios', colorScheme: 'dark', isVersionAtLeast: v => true,
        expand(){},
        setHeaderColor(c){ calls.header = c; },
        setBackgroundColor(c){ calls.background = c; },
        setBottomBarColor(c){ calls.bottom = c; },
        onEvent(name, fn){ handlers[name] = fn; calls[name] = (calls[name] || 0) + 1; },
      } };
      window._tgThemeTest = { calls, handlers };
      _telegramInit(); _telegramInit();
      DB.theme = 'auto'; applyTheme();
    });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    let got = await p.evaluate(() => ({
      dark: document.documentElement.classList.contains('dark'),
      calls: window._tgThemeTest.calls,
    }));
    eq(got.dark, true, 'auto + Telegram dark');
    eq(got.calls.header, '#141412', 'header = --bg');
    eq(got.calls.background, '#141412', 'background = --bg');
    eq(got.calls.bottom, '#1e1e1c', 'bottom = --card');
    eq(got.calls.themeChanged, 1, 'одна подписка themeChanged');

    await p.evaluate(() => {
      Telegram.WebApp.colorScheme = 'light';
      window._tgThemeTest.handlers.themeChanged();
    });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    eq(await p.evaluate(() => document.documentElement.classList.contains('light')), true, 'auto + Telegram light');

    await p.evaluate(() => {
      DB.theme = 'sepia'; applyTheme();
      Telegram.WebApp.colorScheme = 'dark';
      window._tgThemeTest.handlers.themeChanged();
    });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    got = await p.evaluate(() => ({
      sepia: document.documentElement.classList.contains('sepia'),
      calls: window._tgThemeTest.calls,
    }));
    eq(got.sepia, true, 'явная sepia не заменяется Telegram dark');
    eq(got.calls.header, '#f0e6d2', 'header sepia');
    eq(got.calls.bottom, '#faf3e0', 'bottom sepia');
  });

  check('цвета нормализуются, старый SDK не вызывает исключение', async p => {
    const got = await p.evaluate(() => {
      const r = { rgb: _telegramHex('rgb(26, 95, 168)'), transparent: _telegramHex('transparent') };
      window.Telegram = { WebApp: {
        platform: 'ios', isVersionAtLeast: v => false,
        setHeaderColor(c){ r.header = c; }, setBackgroundColor(c){ r.background = c; },
      } };
      try { _telegramSyncChrome('rgb(20, 20, 18)'); r.oldSdk = true; }
      catch(e){ r.oldSdk = e.message; }
      return r;
    });
    eq(got.rgb, '#1a5fa8', 'rgb в hex');
    eq(got.transparent, null, 'transparent отклонён');
    eq(got.oldSdk, true, 'старый SDK');
  });
});

suite(390, 'Telegram Mini App — safe area', () => {
  check('contentSafeAreaInset применяется и обновляется по событиям', async p => {
    await p.evaluate(() => {
      const handlers = {}, counts = {};
      window.Telegram = { WebApp: {
        platform: 'ios', contentSafeAreaInset: { top: 44, right: 0, bottom: 34, left: 0 },
        expand(){}, isVersionAtLeast: v => false,
        onEvent(name, fn){ handlers[name] = fn; counts[name] = (counts[name] || 0) + 1; },
      } };
      window._tgInsetTest = { handlers, counts };
      _telegramInit(); _telegramInit();
    });
    const root = await p.evaluate(() => document.documentElement.style.getPropertyValue('--tg-content-top'));
    eq(root, '44px', 'top inset');
    eq(await cssOf(p, 'body', 'paddingTop'), '44px', 'начальный верхний отступ');
    eq(await cssOf(p, '#quick-entry', 'top'), '44px', 'закреплённый ввод');
    eq(await cssOf(p, 'nav.nav', 'paddingBottom'), '34px', 'нижняя навигация');
    eq(await cssOf(p, '.sheet', 'paddingBottom'), '34px', 'sheet');

    await p.evaluate(() => {
      Telegram.WebApp.contentSafeAreaInset = { top: 0, bottom: 0 };
      window._tgInsetTest.handlers.safeAreaChanged();
      window._tgInsetTest.handlers.contentSafeAreaChanged();
    });
    eq(await cssOf(p, 'body', 'paddingTop'), '0px', 'верхний inset сброшен');
    eq(await cssOf(p, 'nav.nav', 'paddingBottom'), '20px', 'прежний минимум навигации');
    eq(await cssOf(p, '#quick-entry', 'top'), '0px', 'шапка возвращается на место');
    const counts = await p.evaluate(() => window._tgInsetTest.counts);
    eq(counts.safeAreaChanged, 1, 'одна подписка safeAreaChanged');
    eq(counts.contentSafeAreaChanged, 1, 'одна подписка contentSafeAreaChanged');
  });
});

suite(390, 'Telegram Mini App — safe area старый SDK', () => {
  check('отсутствующие inset и onEvent безопасны', async p => {
    const got = await p.evaluate(() => {
      window.Telegram = { WebApp: { platform: 'ios', expand(){} } };
      try { _telegramInit(); _telegramInit(); return { ok: true, top: document.documentElement.style.getPropertyValue('--tg-content-top') }; }
      catch(e){ return { ok: e.message }; }
    });
    eq(got.ok, true, 'старый SDK');
    eq(got.top, '0px', 'отсутствующий inset нормализован к нулю');
  });
});

suite(390, 'календарь — даты и данные', () => {
  check('локальные календарные даты не сдвигаются через UTC', async p => {
    const got = await p.evaluate(() => [
      _calDateStr(new Date(2026, 11, 31, 23, 30)),
      _calAddDays('2026-12-31', 1),
      _calAddDays('2026-03-01', -1),
      _calAddDays('2028-02-28', 1),
    ]);
    eq(JSON.stringify(got), JSON.stringify(['2026-12-31', '2027-01-01', '2026-02-28', '2028-02-29']), 'локальные даты и переходы месяца/года');
  });

  check('monthly сохраняет исходный день, yearly прижимает 29 февраля', async p => {
    const got = await p.evaluate(() => {
      const monthly = { id: 'monthly', type: 'expense', title: 'Аренда', amount: 100, startDate: '2026-01-31', repeat: 'monthly', until: null, catId: 'cat0001' };
      const yearly = { id: 'yearly', type: 'income', title: 'Годовой процент', amount: 200, startDate: '2028-02-29', repeat: 'yearly', until: null, tag: 'Проценты' };
      const dates = (y, m, plan) => _calendarOccurrences(y, m, [plan]).map(o => o.date);
      return {
        feb: dates(2026, 1, monthly),
        mar: dates(2026, 2, monthly),
        leap: dates(2028, 1, monthly),
        year: dates(2029, 1, yearly),
        direct: [_calMatchesDate(monthly, '2026-02-28'), _calMatchesDate(monthly, '2026-02-27'), _calMatchesDate(yearly, '2029-02-28')],
      };
    });
    eq(JSON.stringify(got.feb), JSON.stringify(['2026-02-28']), '31-е прижато к концу февраля');
    eq(JSON.stringify(got.mar), JSON.stringify(['2026-03-31']), 'после февраля возврат к 31-му');
    eq(JSON.stringify(got.leap), JSON.stringify(['2028-02-29']), 'високосный февраль');
    eq(JSON.stringify(got.year), JSON.stringify(['2029-02-28']), '29 февраля в невисокосном году');
    eq(JSON.stringify(got.direct), JSON.stringify([true, false, true]), '_calMatchesDate использует те же границы');
  });

  check('weekly идёт каждые семь дней, until включительно, skip исключает дату', async p => {
    const got = await p.evaluate(() => {
      const plan = { id: 'weekly', type: 'expense', title: 'Занятие', amount: 50, startDate: '2026-01-01', repeat: 'weekly', until: '2026-01-15', catId: 'cat0001', exceptions: { '2026-01-08': { skip: true } } };
      return {
        dates: _calendarOccurrences(2026, 0, [plan]).map(o => o.date),
        until: _calMatchesDate(plan, '2026-01-15'),
        after: _calMatchesDate(plan, '2026-01-22'),
        offWeek: _calMatchesDate(plan, '2026-01-14'),
      };
    });
    eq(JSON.stringify(got.dates), JSON.stringify(['2026-01-01', '2026-01-15']), 'точные даты weekly со skip');
    eq(`${got.until}/${got.after}/${got.offWeek}`, 'true/false/false', 'inclusive until и шаг недели');
  });

  check('перенос между месяцами, локальные override и отсутствующие exceptions', async p => {
    const got = await p.evaluate(() => {
      const moved = { id: 'move', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-31', repeat: 'none', until: null, catId: 'cat0001', comment: 'база', exceptions: { '2026-01-31': { date: '2026-02-02', amount: 222.22, title: 'Перенесено', catId: 'missing-cat' } } };
      const local = { id: 'local', type: 'income', title: 'База', amount: 10, startDate: '2026-01-10', repeat: 'none', until: null, tag: '', comment: '', exceptions: { '2026-01-10': { amount: 33.3, title: 'Разово', comment: 'локально', tag: 'Продажи' } } };
      const bare = { id: 'bare', type: 'expense', title: 'Без исключений', amount: 5, startDate: '2026-01-05', repeat: 'none', until: null, catId: 'cat0001' };
      DB.plannedEvents = [moved, local, bare];
      _ensureCatIds();
      const jan = _calendarOccurrences(2026, 0).filter(o => o.planId === 'move');
      const feb = _calendarOccurrences(2026, 1).filter(o => o.planId === 'move');
      const overridden = _calendarOccurrences(2026, 0).find(o => o.planId === 'local');
      return { jan: jan.length, feb, overridden, bare: _calendarOccurrences(2026, 0).find(o => o.planId === 'bare'), catIds: DB.catIds.slice() };
    });
    eq(got.jan, 0, 'moved-out исчез из исходного месяца');
    eq(got.feb.length, 1, 'moved-in появился ровно один раз');
    eq(got.feb[0].key, 'move:2026-01-31', 'ключ сохранил исходную дату');
    eq(got.feb[0].originDate + '/' + got.feb[0].date, '2026-01-31/2026-02-02', 'originDate и эффективная дата');
    eq(got.feb[0].amount + '/' + got.feb[0].title, '222.22/Перенесено', 'override перенесённого occurrence');
    eq(got.feb[0].catId, 'missing-cat', 'неизвестный catId не перезаписан');
    eq(got.catIds.includes('missing-cat'), false, 'сирота не добавлен в справочник категорий');
    eq(got.feb[0].system, false, 'ручной occurrence помечен как несистемный');
    eq(got.overridden.amount + '/' + got.overridden.title + '/' + got.overridden.tag, '33.3/Разово/Продажи', 'локальные поля заменяют поля серии');
    eq(got.bare.date, '2026-01-05', 'отсутствующие exceptions читаются как пустые');
  });

  check('подтверждение использует живой факт и snapshot, удалённый факт снимает статус', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'calendar-fact', date: '2026-01-11', cat: 0, catId: 'cat0001', amount: 400, comment: 'факт', updatedAt: 1 });
      DB.incomes.push({ id: 'calendar-income', date: '2026-01-12', source: 'Процент', amount: 75, tag: 'Проценты', comment: '', updatedAt: 1 });
      const expense = { id: 'confirmed', type: 'expense', title: 'Новая серия', amount: 500, startDate: '2026-01-10', repeat: 'none', until: null, catId: 'cat0001', comment: 'новый', exceptions: { '2026-01-10': { date: '2026-01-11', amount: 450, title: 'До snapshot', comment: 'override', catId: 'cat0002', factId: 'calendar-fact', snapshot: { date: '2026-01-11', amount: 400, title: 'Снимок', comment: 'на момент факта', catId: 'missing-cat', tag: '' } } } };
      const income = { id: 'income-plan', type: 'income', title: 'Процент', amount: 75, startDate: '2026-01-12', repeat: 'none', until: null, tag: 'Проценты', exceptions: { '2026-01-12': { factId: 'calendar-income', snapshot: { date: '2026-01-12', amount: 75, title: 'Процент', comment: '', catId: '', tag: 'Проценты' } } } };
      const occ = _calendarOccurrences(2026, 0, [expense, income]);
      const confirmed = occ.find(o => o.planId === 'confirmed');
      const incomeFact = _calendarFact(occ.find(o => o.planId === 'income-plan'));
      DB.expenses.find(e => e.id === 'calendar-fact')._deleted = true;
      const deleted = _calendarOccurrences(2026, 0, [expense]).find(o => o.planId === 'confirmed');
      return { confirmed, incomeFact: incomeFact && incomeFact.id, deleted };
    });
    eq(got.confirmed.confirmed, true, 'неудалённый расход подтверждает план');
    eq(got.confirmed.date + '/' + got.confirmed.amount + '/' + got.confirmed.title, '2026-01-11/400/Снимок', 'snapshot главнее серии и override');
    eq(got.confirmed.catId, 'missing-cat', 'snapshot сохраняет catId без категории');
    eq(got.incomeFact, 'calendar-income', '_calendarFact ищет доход для income occurrence');
    eq(got.deleted.confirmed, false, 'удалённый факт не подтверждает план');
    eq(got.deleted.amount + '/' + got.deleted.title, '450/До snapshot', 'после удаления факта snapshot не применяется');
  });

  check('loadDB инициализирует коллекцию и очищает старые tombstones', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [
        { id: 'old-plan', _deleted: true, amount: 0, updatedAt: 1 },
        { id: 'fresh-plan', _deleted: true, amount: 0, updatedAt: Date.now() },
      ];
      saveLocal(); loadDB();
      const purged = DB.plannedEvents.map(x => x.id);
      DB.plannedEvents = null; saveLocal(); loadDB();
      return { purged, initialized: Array.isArray(DB.plannedEvents) && DB.plannedEvents.length === 0 };
    });
    eq(JSON.stringify(got.purged), JSON.stringify(['fresh-plan']), 'старый tombstone удалён, свежий сохранён');
    eq(got.initialized, true, 'plannedEvents:null становится []');
  });

  check('полный сброс и восстановление старой копии не оставляют планы', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [{ id: 'before-restore' }];
      _applyRestoredData({ categories: ['Копия'], catIds: ['solo'], expenses: [], incomes: [], assets: [], banks: [], creditBanks: [], limits: {} }, false);
      const restored = DB.plannedEvents.length;
      DB.plannedEvents = [{ id: 'before-clear' }];
      doClearData();
      return { restored, cleared: DB.plannedEvents.length };
    });
    eq(got.restored, 0, 'старая копия без коллекции заменяет её пустой');
    eq(got.cleared, 0, 'сброс данных очищает plannedEvents');
  });

  check('ID-based LWW переносит план и tombstone, payload содержит коллекцию', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [
        { id: 'plan-a', title: 'Старое', amount: 10, updatedAt: 100 },
        { id: 'plan-b', title: 'Удалить', amount: 20, updatedAt: 100 },
        { id: 'plan-c', title: 'Локальное новее', amount: 30, updatedAt: 300 },
      ];
      const changed = mergePullData({ plannedEvents: [
        { id: 'plan-a', title: 'Новое', amount: 11, updatedAt: 200 },
        { id: 'plan-b', title: '', amount: 0, _deleted: true, updatedAt: 200 },
        { id: 'plan-c', title: 'Удалённое старее', amount: 0, _deleted: true, updatedAt: 200 },
      ] });
      const payload = buildPayload();
      return { changed, plans: DB.plannedEvents, payload: payload.plannedEvents };
    });
    eq(got.changed, true, 'merge сообщает об изменении');
    eq(got.plans.find(x => x.id === 'plan-a').title, 'Новое', 'более новый план выиграл');
    eq(got.plans.find(x => x.id === 'plan-b')._deleted, true, 'более новый tombstone выиграл');
    eq(got.plans.find(x => x.id === 'plan-c').title, 'Локальное новее', 'старый удалённый snapshot не откатил локальную запись');
    eq(Array.isArray(got.payload) && got.payload.length, 3, 'buildPayload включает plannedEvents');
  });

  check('планы не меняют прогноз, дневной конверт и фактические суммы', async p => {
    const got = await p.evaluate(() => {
      const now = new Date(), y = now.getFullYear(), m = now.getMonth();
      const futureDate = _calDateStr(new Date(y, m + 1, 0, 12));
      DB.expenses.push({ id: 'existing-future', date: futureDate, cat: 1, catId: 'cat0002', amount: 1234.56, comment: 'существующий будущий расход', updatedAt: 1 });
      const facts = () => ({
        expenses: getMonthExpenses(y, m).reduce((s, e) => s + e.amount, 0),
        incomes: DB.incomes.filter(i => i.date.startsWith(monthKey(y, m)) && !i._deleted).reduce((s, i) => s + i.amount, 0),
      });
      const snapshot = () => {
        const env = _dayEnvelope();
        return { forecast: _monthForecast(y, m).total, left: env && env.left, facts: facts(), future: getMonthExpenses(y, m).some(e => e.id === 'existing-future' && e.amount === 1234.56) };
      };
      const before = snapshot();
      DB.plannedEvents = [
        { id: 'no-effect-expense', type: 'expense', title: 'Будущий платёж', amount: 999999, startDate: _calDateStr(new Date(y, m, 1, 12)), repeat: 'monthly', until: null, catId: 'cat0002' },
        { id: 'no-effect-income', type: 'income', title: 'Будущее поступление', amount: 888888, startDate: futureDate, repeat: 'none', until: null, tag: 'Продажи' },
      ];
      const after = snapshot();
      return { before, after };
    });
    eq(JSON.stringify(got.after), JSON.stringify(got.before), 'планы не участвуют в существующих расчётах; будущий расход сохранил семантику');
  });
});

suite(390, 'календарь — системные события', () => {
  check('адаптеры читают только живые источники и возвращают стабильные ключи', async p => {
    const got = await p.evaluate(() => {
      DB.credits = [
        { id: 'split-live', kind: 'split', name: 'Техника', payments: [
          { date: '2026-06-03', amount: 100.1, paid: true },
          { date: '2026-06-10', amount: 200.2, paid: false },
          { date: '2026-07-01', amount: 300.3, paid: false },
        ], updatedAt: 1 },
        { id: 'grace-live', kind: 'grace', bank: 'Банк', payoffAmount: 400.4, graceEnd: '2026-06-15', updatedAt: 1 },
        { id: 'split-deleted', kind: 'split', name: 'Удалён', payments: [{ date: '2026-06-05', amount: 50, paid: false }], _deleted: true, updatedAt: 1 },
        { id: 'grace-deleted', kind: 'grace', bank: 'Удалён', payoffAmount: 60, graceEnd: '2026-06-06', _deleted: true, updatedAt: 1 },
      ];
      DB.deposits = [
        { id: 'dep-open', name: 'Резерв', amount: 1000, rate: 0, openDate: '2026-01-01', endDate: '2026-06-20', capitalization: 'end', finalAmount: 1234, updatedAt: 1 },
        { id: 'dep-closed', name: 'Закрыт', amount: 2000, rate: 0, openDate: '2026-01-01', endDate: '2026-06-21', capitalization: 'end', _deleted: true, closedAt: '2026-06-21', updatedAt: 1 },
        { id: 'dep-closed-flag', name: 'Закрыт без tombstone', amount: 2500, rate: 0, openDate: '2026-01-01', endDate: '2026-06-21', capitalization: 'end', _deleted: false, closedAt: '2026-06-21', updatedAt: 1 },
        { id: 'dep-deleted', name: 'Удалён', amount: 3000, rate: 0, openDate: '2026-01-01', endDate: '2026-06-22', capitalization: 'end', _deleted: true, updatedAt: 1 },
      ];
      DB.plannedEvents = [];
      const before = JSON.stringify({ credits: DB.credits, deposits: DB.deposits, plans: DB.plannedEvents });
      const first = _calendarSystemEvents(2026, 5);
      const second = _calendarSystemEvents(2026, 5);
      const after = JSON.stringify({ credits: DB.credits, deposits: DB.deposits, plans: DB.plannedEvents });
      return { first, firstKeys: first.map(e => e.key), secondKeys: second.map(e => e.key), unchanged: before === after };
    });
    eq(got.firstKeys.join(','), 'split:split-live:1,grace:grace-live:2026-06-15,deposit:dep-open:2026-06-20', 'только unpaid сплит, активный грейс и открытый вклад текущего месяца');
    eq(JSON.stringify(got.secondKeys), JSON.stringify(got.firstKeys), 'повторный вызов не меняет ключи');
    eq(new Set(got.firstKeys).size, got.firstKeys.length, 'ключи не дублируются');
    const split = got.first.find(e => e.kind === 'split');
    const grace = got.first.find(e => e.kind === 'grace');
    const deposit = got.first.find(e => e.kind === 'deposit');
    eq(split.system === true && split.type === 'expense' && split.paymentIndex === 1 && split.sourceId === 'split-live' && split.amount === 200.2, true, 'событие неоплаченного платежа сплита');
    eq(grace.system === true && grace.type === 'expense' && grace.sourceId === 'grace-live' && grace.amount === 400.4, true, 'событие погашения грейса');
    eq(deposit.system === true && deposit.type === 'event' && deposit.sourceId === 'dep-open' && deposit.amount === 1234 && deposit.title === 'Заканчивается вклад Резерв', true, 'сумма вклада получена через depositValueAt');
    eq(got.unchanged, true, 'адаптеры не меняют источники и не копируют события в plannedEvents');
  });

  check('месяц объединяет и сортирует события, итоги исключают вклад', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [
        { id: 'manual-income', type: 'income', title: 'Б поступление', amount: 1000.1, startDate: '2026-06-02', repeat: 'none', until: null, tag: 'Продажи' },
        { id: 'manual-expense', type: 'expense', title: 'А ручной платёж', amount: 200.2, startDate: '2026-06-02', repeat: 'none', until: null, catId: 'cat0001' },
      ];
      DB.credits = [
        { id: 'month-split', kind: 'split', name: 'В сплит', payments: [{ date: '2026-06-02', amount: 300.3, paid: false }], updatedAt: 1 },
        { id: 'month-grace', kind: 'grace', bank: 'Г грейс', payoffAmount: 400.4, graceEnd: '2026-06-01', updatedAt: 1 },
      ];
      DB.deposits = [{ id: 'month-dep', name: 'Нейтральный', amount: 1000, rate: 0, openDate: '2026-01-01', endDate: '2026-06-03', capitalization: 'end', finalAmount: 5000, updatedAt: 1 }];
      const events = _calendarMonthEvents(2026, 5);
      return { keys: events.map(e => e.key), totals: _calendarMonthTotals(events), plans: DB.plannedEvents.map(e => e.id) };
    });
    eq(got.keys.join(','), 'grace:month-grace:2026-06-01,manual-expense:2026-06-02,manual-income:2026-06-02,split:month-split:0,deposit:month-dep:2026-06-03', 'сортировка по дате, затем по названию');
    eq(got.totals.income, 1000.1, 'ручной income входит в поступления');
    eq(got.totals.payments, 900.9, 'ручной expense, сплит и грейс входят в платежи');
    eq(got.plans.join(','), 'manual-income,manual-expense', 'системные события не добавлены в ручные планы');
  });

  check('итоги округляются до копеек после суммирования', async p => {
    const got = await p.evaluate(() => _calendarMonthTotals([
      { type: 'income', amount: 0.1 }, { type: 'income', amount: 0.2 },
      { type: 'expense', amount: 0.1 }, { type: 'expense', amount: 0.2 },
      { type: 'event', amount: 999 },
    ]));
    eq(got.income, 0.3, 'нет ошибки двоичного сложения доходов');
    eq(got.payments, 0.3, 'нет ошибки двоичного сложения платежей');
  });

  check('оплата сплита и закрытие вклада меняют календарь через источник', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      DB.credits = [{ id: 'reactive-split', kind: 'split', name: 'Сплит', payments: [{ date: '2026-06-10', amount: 100, paid: false }], updatedAt: 1 }];
      DB.deposits = [{ id: 'reactive-dep', name: 'Вклад', amount: 1000, rate: 0, openDate: '2026-01-01', endDate: '2026-06-20', capitalization: 'end', updatedAt: 1 }];
      const before = _calendarSystemEvents(2026, 5).map(e => e.key);
      DB.credits[0].payments[0].paid = true;
      DB.deposits[0]._deleted = true;
      DB.deposits[0].closedAt = '2026-06-20';
      const after = _calendarSystemEvents(2026, 5);
      return { before, after, plans: DB.plannedEvents.length };
    });
    eq(got.before.join(','), 'split:reactive-split:0,deposit:reactive-dep:2026-06-20', 'до изменения источника видны оба события');
    eq(got.after.length, 0, 'исходные paid и closedAt/_deleted сразу убирают события');
    eq(got.plans, 0, 'изменения источников не создают ручных копий');
  });
});

suite(390, 'календарь — обновление системных источников', () => {
  check('оплата сплита сразу обновляет событие, итог и исходные представления', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      DB.deposits = [];
      DB.credits = [{ id: 'live-split-paid', kind: 'split', name: 'Сплит', payments: [{ date: '2026-06-10', amount: 100, paid: false }, { date: '2026-06-11', amount: 200, paid: false }], updatedAt: 1 }];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      openSplitView('live-split-paid');
      toggleSplitPaid('live-split-paid', 0);
      return {
        page: currentPage,
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        split: document.getElementById('split-view-sub').textContent,
        credits: document.getElementById('credits-list').textContent,
        paid: DB.credits[0].payments[0].paid,
      };
    });
    eq(got.page, 'calendar', 'календарь остаётся активным');
    eq(got.list.includes('Нет событий'), true, 'оплаченное событие исчезло из выбранного дня');
    eq(got.total, '200₽', 'итог месяца уменьшен на оплаченный платёж');
    eq(got.paid, true, 'исходный платёж сохранён оплаченным');
    eq(got.split.includes('оплачено 1/2') && got.credits.includes('оплачено 1/2'), true, 'split view и список кредитов обновлены как прежде');
  });

  check('редактирование, закрытие и отмена закрытия сплита обновляют активный календарь', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      DB.deposits = [];
      DB.credits = [{ id: 'live-split-edit', kind: 'split', name: 'Старый сплит', payments: [{ date: '2026-06-10', amount: 100, paid: false }], updatedAt: 1 }];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      openSplitView('live-split-edit');
      editSplit();
      document.getElementById('split-name').value = 'Новый сплит';
      _splitGenPayments[0].amount = 250;
      saveSplit();
      const afterEdit = {
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        credits: document.getElementById('credits-list').textContent,
        closed: !document.getElementById('modal-split').classList.contains('open'),
      };
      openSplitView('live-split-edit');
      closeSplit();
      const afterClose = {
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        closed: !document.getElementById('modal-split-view').classList.contains('open'),
      };
      document.querySelector('#toast .toast-undo').click();
      const afterUndo = {
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        deleted: DB.credits[0]._deleted === true,
      };
      return { afterEdit, afterClose, afterUndo };
    });
    eq(got.afterEdit.list.includes('Новый сплит') && got.afterEdit.list.includes('250'), true, 'название и сумма события обновлены после saveSplit');
    eq(got.afterEdit.total, '250₽', 'итог обновлён после редактирования сплита');
    eq(got.afterEdit.credits.includes('Новый сплит') && got.afterEdit.closed, true, 'список кредитов и закрытие формы сохранены');
    eq(got.afterClose.list.includes('Нет событий') && got.afterClose.total === '0₽' && got.afterClose.closed, true, 'закрытие сплита убрало событие и итог');
    eq(got.afterUndo.list.includes('Новый сплит') && got.afterUndo.total === '250₽' && !got.afterUndo.deleted, true, 'отмена закрытия вернула событие и исходную запись');
  });

  check('сохранение и погашение грейса сразу обновляют событие и платежи', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      DB.deposits = [];
      DB.creditBanks = ['Банк'];
      DB.credits = [{ id: 'live-grace', kind: 'grace', bank: 'Банк', payoffAmount: 100, graceEnd: '2026-06-11', updatedAt: 1 }];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-11');
      openGraceModal('live-grace');
      document.getElementById('grace-amount').value = '250';
      saveGrace();
      const afterSave = {
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        credits: document.getElementById('credits-list').textContent,
        closed: !document.getElementById('modal-grace').classList.contains('open'),
      };
      openGraceModal('live-grace');
      payoffGrace();
      const afterPayoff = {
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        credits: document.getElementById('credits-list').textContent,
        closed: !document.getElementById('modal-grace').classList.contains('open'),
        deleted: DB.credits[0]._deleted === true && DB.credits[0].payoffAmount === 0,
      };
      return { afterSave, afterPayoff };
    });
    eq(got.afterSave.list.includes('250') && got.afterSave.total === '250₽', true, 'saveGrace обновил сумму события и итог');
    eq(got.afterSave.credits.includes('250') && got.afterSave.closed, true, 'список кредитов и закрытие формы сохранены');
    eq(got.afterPayoff.list.includes('Нет событий') && got.afterPayoff.total === '0₽', true, 'погашенный грейс исчез из календаря и итога');
    eq(got.afterPayoff.credits==='' && got.afterPayoff.closed && got.afterPayoff.deleted, true, 'прежние tombstone, список кредитов и модалка сохранены');
  });

  check('сохранение и закрытие вклада обновляют нейтральное событие без изменения итогов', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      DB.credits = [];
      DB.deposits = [{ id: 'live-deposit', name: 'Старый вклад', amount: 1000, rate: 10, openDate: '2026-01-01', endDate: '2026-06-20', capitalization: 'end', updatedAt: 1 }];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-20');
      openDepositModal('live-deposit');
      document.getElementById('deposit-name').value = 'Новый вклад';
      saveDeposit();
      const afterSave = {
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        closed: !document.getElementById('modal-deposit').classList.contains('open'),
      };
      openCloseDeposit('live-deposit');
      _closeDepZero();
      confirmCloseDeposit();
      const afterClose = {
        list: document.getElementById('calendar-day-list').textContent,
        total: document.getElementById('calendar-payments-total').textContent.replace(/\s/g, ''),
        closed: !document.getElementById('modal-close-deposit').classList.contains('open'),
        depositClosed: DB.deposits[0]._deleted === true && DB.deposits[0].closedAt === '2026-06-20',
      };
      return { afterSave, afterClose };
    });
    eq(got.afterSave.list.includes('Заканчивается вклад Новый вклад') && got.afterSave.closed, true, 'saveDeposit обновил название события и закрыл форму');
    eq(got.afterSave.total, '0₽', 'окончание вклада остаётся вне платежей');
    eq(got.afterClose.list.includes('Нет событий') && got.afterClose.total === '0₽' && got.afterClose.closed, true, 'закрытый вклад исчез из активного календаря');
    eq(got.afterClose.depositClosed, true, 'исходный вклад закрыт прежней операцией');
  });
});

suite(390, 'календарь — ручные планы', () => {
  check('DOM создаёт расход и доход с копейками, catId/tag и updatedAt без фактов', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      const factsBefore = DB.expenses.length + DB.incomes.length;
      const started = Date.now();
      openCalendarPlanModal();
      document.getElementById('calendar-plan-title').value = 'Мелкий платёж';
      document.getElementById('calendar-plan-amount').value = '12,50';
      document.getElementById('calendar-plan-date').value = '2026-06-10';
      document.getElementById('calendar-plan-cat').value = 'cat0002';
      document.getElementById('calendar-plan-comment').value = 'копейки';
      saveCalendarPlan();
      const expense = DB.plannedEvents.find(x => x.title === 'Мелкий платёж');
      openCalendarPlanModal();
      document.getElementById('calendar-plan-type-income').click();
      document.getElementById('calendar-plan-title').value = 'Продажа вещи';
      document.getElementById('calendar-plan-amount').value = '25,75';
      document.getElementById('calendar-plan-date').value = '2026-06-11';
      document.getElementById('calendar-plan-tag').value = 'Проценты';
      saveCalendarPlan();
      const income = DB.plannedEvents.find(x => x.title === 'Продажа вещи');
      return { expense, income, factsDelta: DB.expenses.length + DB.incomes.length - factsBefore, started };
    });
    eq(got.expense.amount, 12.5, 'расход хранит 12,50 без округления');
    eq(got.expense.catId, 'cat0002', 'расход хранит постоянный catId');
    eq(got.expense.cat === undefined && got.expense.comment === 'копейки', true, 'позиционный cat не сохраняется, комментарий сохраняется');
    eq(got.expense.updatedAt >= got.started && got.expense._deleted === false, true, 'создание расхода ставит updatedAt и живой статус');
    eq(got.income.amount + '/' + got.income.tag, '25.75/Проценты', 'доход хранит копейки и выбранный тег');
    eq(got.income.updatedAt >= got.started && got.income._deleted === false, true, 'создание дохода ставит updatedAt и живой статус');
    eq(got.factsDelta, 0, 'ручные планы не создают фактические операции');
  });

  check('форма сохраняет weekly, monthly, yearly и необязательный until', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      const create = (title, startDate, repeat, until) => {
        openCalendarPlanModal();
        document.getElementById('calendar-plan-title').value = title;
        document.getElementById('calendar-plan-amount').value = '100,25';
        document.getElementById('calendar-plan-date').value = startDate;
        document.getElementById('calendar-plan-repeat').value = repeat;
        document.getElementById('calendar-plan-until').value = until || '';
        document.getElementById('calendar-plan-cat').value = 'cat0001';
        saveCalendarPlan();
        return DB.plannedEvents.find(x => x.title === title);
      };
      const weekly = create('Еженедельный', '2026-01-01', 'weekly', '2026-01-15');
      const monthly = create('Ежемесячный', '2026-01-31', 'monthly', '');
      const yearly = create('Ежегодный', '2028-02-29', 'yearly', '2029-12-31');
      return {
        weekly, monthly, yearly,
        weeklyDates: _calendarOccurrences(2026, 0, [weekly]).map(o => o.date),
        feb: _calendarOccurrences(2026, 1, [monthly]).map(o => o.date),
        mar: _calendarOccurrences(2026, 2, [monthly]).map(o => o.date),
        leap: _calendarOccurrences(2029, 1, [yearly]).map(o => o.date),
      };
    });
    eq(got.weeklyDates.join(','), '2026-01-01,2026-01-08,2026-01-15', 'weekly и включительный until');
    eq(got.weekly.until + '/' + got.monthly.until + '/' + got.yearly.until, '2026-01-15/null/2029-12-31', 'пустой until сохраняется null');
    eq(got.feb.join(',') + '/' + got.mar.join(','), '2026-02-28/2026-03-31', 'monthly сохраняет исходный день');
    eq(got.leap.join(','), '2029-02-28', 'yearly прижимает 29 февраля');
  });

  check('отмена, пустая сумма и until раньше startDate не меняют данные', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      openCalendarPlanModal();
      document.getElementById('calendar-plan-title').value = 'Отменённый';
      document.getElementById('calendar-plan-amount').value = '10';
      document.getElementById('calendar-plan-date').value = '2026-06-10';
      document.getElementById('calendar-plan-cancel').click();
      const afterCancel = DB.plannedEvents.length;
      const cancelClosed = !document.getElementById('modal-calendar-plan').classList.contains('open');
      saveCalendarPlan();
      const afterClosedSave = DB.plannedEvents.length;
      openCalendarPlanModal();
      document.getElementById('calendar-plan-title').value = 'Без суммы';
      document.getElementById('calendar-plan-date').value = '2026-06-10';
      saveCalendarPlan();
      const emptyRejected = DB.plannedEvents.length === 0 && document.getElementById('modal-calendar-plan').classList.contains('open');
      document.getElementById('calendar-plan-amount').value = '10';
      document.getElementById('calendar-plan-repeat').value = 'weekly';
      document.getElementById('calendar-plan-until').value = '2026-06-09';
      saveCalendarPlan();
      return { afterCancel, cancelClosed, afterClosedSave, emptyRejected, invalidUntilRejected: DB.plannedEvents.length === 0 };
    });
    eq(got.afterCancel + '/' + got.cancelClosed + '/' + got.afterClosedSave, '0/true/0', 'Отмена закрывает форму и не сохраняет даже при повторном вызове');
    eq(got.emptyRejected, true, 'пустая сумма оставляет форму открытой без записи');
    eq(got.invalidUntilRejected, true, 'until раньше startDate отклонён');
  });

  check('редактирование одной даты создаёт исключение по originDate и не меняет серию', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [{ id: 'local-edit', type: 'expense', title: 'Занятие', amount: 100, startDate: '2026-01-05', repeat: 'weekly', until: null, catId: 'cat0001', comment: 'серия', exceptions: {}, updatedAt: 1 }];
      openCalendarPlanModal('local-edit', '2026-01-12', 'occurrence');
      document.getElementById('calendar-plan-title').value = 'Особое занятие';
      document.getElementById('calendar-plan-amount').value = '20,25';
      document.getElementById('calendar-plan-cat').value = 'cat0002';
      document.getElementById('calendar-plan-comment').value = 'только здесь';
      saveCalendarPlan();
      const plan = DB.plannedEvents[0];
      return { plan, occurrence: _calendarOccurrences(2026, 0).find(o => o.originDate === '2026-01-12') };
    });
    eq(got.plan.title + '/' + got.plan.amount + '/' + got.plan.catId + '/' + got.plan.comment, 'Занятие/100/cat0001/серия', 'базовые поля серии не изменены');
    eq(JSON.stringify(got.plan.exceptions['2026-01-12']), JSON.stringify({ amount: 20.25, title: 'Особое занятие', comment: 'только здесь', catId: 'cat0002' }), 'исключение содержит только локальные override');
    eq(got.occurrence.amount + '/' + got.occurrence.title + '/' + got.occurrence.catId, '20.25/Особое занятие/cat0002', 'occurrence читает локальные поля');
    eq(got.plan.updatedAt > 1, true, 'локальная правка обновляет updatedAt плана');
  });

  check('перенос и подтверждённый пропуск меняют occurrence и итоги месяца', async p => {
    const got = await p.evaluate(async () => {
      DB.plannedEvents = [{ id: 'move-skip', type: 'expense', title: 'Занятие', amount: 10, startDate: '2026-01-05', repeat: 'weekly', until: '2026-01-12', catId: 'cat0001', exceptions: {}, updatedAt: 1 }];
      openCalendarPlanModal('move-skip', '2026-01-05', 'occurrence');
      document.getElementById('calendar-plan-date').value = '2026-01-06';
      document.getElementById('calendar-plan-amount').value = '12,50';
      saveCalendarPlan();
      const original = window.confirmDialog;
      let asked = 0;
      window.confirmDialog = async () => { asked++; return true; };
      try { await skipCalendarOccurrence('move-skip', '2026-01-12'); } finally { window.confirmDialog = original; }
      const events = _calendarOccurrences(2026, 0);
      return { plan: DB.plannedEvents[0], dates: events.map(o => o.date), totals: _calendarMonthTotals(events), asked };
    });
    eq(got.plan.exceptions['2026-01-05'].date + '/' + got.plan.exceptions['2026-01-05'].amount, '2026-01-06/12.5', 'перенос хранится по исходной дате');
    eq(got.plan.exceptions['2026-01-12'].skip, true, 'пропуск записан как skip');
    eq(got.dates.join(','), '2026-01-06', 'перенесённая дата осталась, пропущенная исчезла');
    eq(got.totals.payments, 12.5, 'итог использует перенесённую сумму');
    eq(got.asked + '/' + (got.plan.updatedAt > 1), '1/true', 'пропуск спросил подтверждение и обновил запись');
  });

  check('schedule из перенесённого вперёд occurrence использует effective date и сохраняет факт', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'moved-forward-fact', date: '2026-01-20', cat: 0, catId: 'cat0001', amount: 100, comment: 'факт', updatedAt: 1 });
      const snapshot = { date: '2026-01-20', amount: 100, title: 'Перенесено', comment: '', catId: 'cat0001', tag: '' };
      DB.plannedEvents = [{ id: 'moved-forward-schedule', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-05', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-12': { date: '2026-01-20', factId: 'moved-forward-fact', snapshot } }, updatedAt: 1 }];
      openCalendarEvent('moved-forward-schedule', '2026-01-12');
      [...document.querySelectorAll('#calendar-event-actions button')].find(b => b.textContent.includes('Изменить расписание')).click();
      const formDate = document.getElementById('calendar-plan-date').value;
      document.querySelector('#modal-calendar-plan .btn.primary').click();
      const oldPlan = DB.plannedEvents.find(x => x.id === 'moved-forward-schedule');
      const newPlan = DB.plannedEvents.find(x => x.id !== 'moved-forward-schedule');
      const moved = _calendarOccurrences(2026, 0).find(o => o.planId === oldPlan.id && o.originDate === '2026-01-12');
      return { formDate, oldPlan, newPlan, moved, fact: DB.expenses.find(e => e.id === 'moved-forward-fact'), snapshot };
    });
    eq(got.formDate, '2026-01-20', 'форма открывается на отображаемой дате, а не originDate');
    eq(got.oldPlan.until, '2026-01-19', 'старая серия заканчивается накануне effective date');
    eq(got.newPlan.startDate + '/' + Object.keys(got.newPlan.exceptions).length, '2026-01-20/0', 'новая серия начинается с effective date без исключений');
    eq(got.moved.date + '/' + got.moved.confirmed, '2026-01-20/true', 'перенесённое подтверждённое occurrence осталось в старой серии');
    eq(JSON.stringify(got.oldPlan.exceptions['2026-01-12'].snapshot), JSON.stringify(got.snapshot), 'snapshot сохранён под исходным ключом');
    eq(got.fact.amount + '/' + got.fact.comment, '100/факт', 'факт не изменён');
  });

  check('schedule из перенесённого назад occurrence сохраняет исходный ключ адресуемым', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [{ id: 'moved-back-schedule', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-05', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-12': { date: '2026-01-08', amount: 80 } }, updatedAt: 1 }];
      openCalendarEvent('moved-back-schedule', '2026-01-12');
      [...document.querySelectorAll('#calendar-event-actions button')].find(b => b.textContent.includes('Изменить расписание')).click();
      const formDate = document.getElementById('calendar-plan-date').value;
      document.querySelector('#modal-calendar-plan .btn.primary').click();
      const oldPlan = DB.plannedEvents.find(x => x.id === 'moved-back-schedule');
      const newPlan = DB.plannedEvents.find(x => x.id !== 'moved-back-schedule');
      const moved = _calendarOccurrences(2026, 0).find(o => o.planId === oldPlan.id && o.originDate === '2026-01-12');
      return { formDate, oldPlan, newPlan, moved };
    });
    eq(got.formDate, '2026-01-08', 'форма использует effective date обратного переноса');
    eq(got.newPlan.startDate + '/' + Object.keys(got.newPlan.exceptions).length, '2026-01-08/0', 'новое расписание начинается с effective date');
    eq(got.oldPlan.until, '2026-01-12', 'until не обрезает originDate перенесённого исключения');
    eq(got.moved.date + '/' + got.moved.amount, '2026-01-08/80', 'обратный перенос остался видимым со своими override');
    eq(got.oldPlan.exceptions['2026-01-12'].date, '2026-01-08', 'исключение осталось под исходным ключом');
  });

  check('завершение из перенесённого вперёд occurrence использует effective date', async p => {
    const got = await p.evaluate(async () => {
      DB.plannedEvents = [{ id: 'moved-forward-end', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-05', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-12': { date: '2026-01-20' } }, updatedAt: 1 }];
      openCalendarEvent('moved-forward-end', '2026-01-12');
      const original = window.confirmDialog;
      window.confirmDialog = async () => true;
      try {
        [...document.querySelectorAll('#calendar-event-actions button')].find(b => b.textContent.includes('Завершить серию')).click();
        await new Promise(resolve => setTimeout(resolve, 0));
      } finally { window.confirmDialog = original; }
      const plan = DB.plannedEvents[0];
      const moved = _calendarOccurrences(2026, 0).find(o => o.originDate === '2026-01-12');
      return { plan, moved, count: DB.plannedEvents.length };
    });
    eq(got.plan.until, '2026-01-19', 'граница вычислена от effective date');
    eq(got.moved.date, '2026-01-20', 'перенесённое occurrence не исчезло после завершения');
    eq(got.plan.exceptions['2026-01-12'].date + '/' + got.count, '2026-01-20/1', 'исходный ключ сохранён, новая серия не создана');
  });

  check('завершение из перенесённого назад occurrence не обрезает его originDate', async p => {
    const got = await p.evaluate(async () => {
      DB.plannedEvents = [{ id: 'moved-back-end', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-05', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-12': { date: '2026-01-08', title: 'Перенесено назад' } }, updatedAt: 1 }];
      openCalendarEvent('moved-back-end', '2026-01-12');
      const original = window.confirmDialog;
      window.confirmDialog = async () => true;
      try {
        [...document.querySelectorAll('#calendar-event-actions button')].find(b => b.textContent.includes('Завершить серию')).click();
        await new Promise(resolve => setTimeout(resolve, 0));
      } finally { window.confirmDialog = original; }
      const plan = DB.plannedEvents[0];
      const moved = _calendarOccurrences(2026, 0).find(o => o.originDate === '2026-01-12');
      return { plan, moved };
    });
    eq(got.plan.until, '2026-01-12', 'граница оставляет исходный ключ внутри старой серии');
    eq(got.moved.date + '/' + got.moved.title, '2026-01-08/Перенесено назад', 'обратный перенос остался видимым после завершения');
    eq(got.plan.exceptions['2026-01-12'].date, '2026-01-08', 'originDate остался ключом исключения');
  });

  check('подтверждение другой даты, перенесённое назад, не блокирует завершение и остаётся видимым', async p => {
    const got = await p.evaluate(async () => {
      DB.expenses.push({ id: 'boundary-back-fact', date: '2026-01-05', cat: 0, catId: 'cat0001', amount: 100, comment: '', updatedAt: 1 });
      DB.plannedEvents = [{ id: 'boundary-back', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-01', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-22': { date: '2026-01-05', factId: 'boundary-back-fact', snapshot: { date: '2026-01-05', amount: 100, title: 'Перенесено назад', comment: '', catId: 'cat0001', tag: '' } } }, updatedAt: 1 }];
      const original = window.confirmDialog;
      let asked = 0;
      window.confirmDialog = async () => { asked++; return true; };
      let finished;
      try { finished = await endCalendarSeries('boundary-back', '2026-01-15'); }
      finally { window.confirmDialog = original; }
      const moved = _calendarOccurrences(2026, 0).find(o => o.planId === 'boundary-back' && o.originDate === '2026-01-22');
      return { finished, asked, plan: DB.plannedEvents[0], moved: moved ? moved.date + '/' + moved.confirmed + '/' + moved.title : 'missing' };
    });
    eq(got.finished, true, 'effective date 5 января не позже границы 14 января');
    eq(got.asked, 1, 'допустимое завершение дошло до штатного подтверждения');
    eq(got.plan.until, '2026-01-14', 'серия завершена накануне выбранного occurrence 15 января');
    eq(got.moved, '2026-01-05/true/Перенесено назад', 'подтверждение с originDate после until осталось на effective date');
  });

  check('подтверждение другой даты, перенесённое вперёд, блокирует новое расписание', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'boundary-forward-fact', date: '2026-01-20', cat: 0, catId: 'cat0001', amount: 100, comment: '', updatedAt: 1 });
      DB.plannedEvents = [{ id: 'boundary-forward', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-01', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-08': { date: '2026-01-20', factId: 'boundary-forward-fact', snapshot: { date: '2026-01-20', amount: 100, title: 'Перенесено вперёд', comment: '', catId: 'cat0001', tag: '' } } }, updatedAt: 1 }];
      const before = JSON.stringify(DB.plannedEvents);
      openCalendarPlanModal('boundary-forward', '2026-01-15', 'schedule');
      document.getElementById('calendar-plan-repeat').value = 'monthly';
      const saved = saveCalendarPlan();
      return { saved, unchanged: before === JSON.stringify(DB.plannedEvents), count: DB.plannedEvents.length, open: document.getElementById('modal-calendar-plan').classList.contains('open') };
    });
    eq(got.saved, false, 'effective date 20 января позже предлагаемой границы 14 января');
    eq(got.unchanged + '/' + got.count + '/' + got.open, 'true/1/true', 'отказ не меняет старую серию, не создаёт новую и оставляет форму открытой');
  });

  check('разрыв с обычного подтверждённого occurrence по-прежнему отклоняется', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'boundary-selected-fact', date: '2026-01-15', cat: 0, catId: 'cat0001', amount: 100, comment: '', updatedAt: 1 });
      DB.plannedEvents = [{ id: 'boundary-selected', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-01', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-15': { factId: 'boundary-selected-fact', snapshot: { date: '2026-01-15', amount: 100, title: 'Подтверждено', comment: '', catId: 'cat0001', tag: '' } } }, updatedAt: 1 }];
      const before = JSON.stringify(DB.plannedEvents);
      openCalendarPlanModal('boundary-selected', '2026-01-15', 'schedule');
      document.getElementById('calendar-plan-repeat').value = 'monthly';
      const saved = saveCalendarPlan();
      return { saved, unchanged: before === JSON.stringify(DB.plannedEvents), count: DB.plannedEvents.length };
    });
    eq(got.saved, false, 'нет переноса, поэтому прежний запрет разрыва с подтверждённой даты сохранён');
    eq(got.unchanged + '/' + got.count, 'true/1', 'отказ не меняет запись и не создаёт новую серию');
  });

  check('изменение серии сохраняет snapshot подтверждённого occurrence и живой факт', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'series-fact', date: '2026-01-10', cat: 0, catId: 'cat0001', amount: 100, comment: 'факт', updatedAt: 1 });
      const snapshot = { date: '2026-01-10', amount: 100, title: 'Снимок', comment: 'старый', catId: 'cat0001', tag: '' };
      DB.plannedEvents = [{ id: 'series-snapshot', type: 'expense', title: 'Старое', amount: 100, startDate: '2026-01-10', repeat: 'monthly', until: null, catId: 'cat0001', comment: 'старый', exceptions: { '2026-01-10': { factId: 'series-fact', snapshot } }, updatedAt: 1 }];
      openCalendarPlanModal('series-snapshot');
      document.getElementById('calendar-plan-title').value = 'Новое';
      document.getElementById('calendar-plan-amount').value = '999,99';
      document.getElementById('calendar-plan-comment').value = 'новый';
      saveCalendarPlan();
      const occ = _calendarOccurrences(2026, 0).concat(_calendarOccurrences(2026, 1));
      return { plan: DB.plannedEvents[0], snapshot, jan: occ.find(o => o.originDate === '2026-01-10'), feb: occ.find(o => o.originDate === '2026-02-10'), fact: DB.expenses.find(e => e.id === 'series-fact') };
    });
    eq(JSON.stringify(got.plan.exceptions['2026-01-10'].snapshot), JSON.stringify(got.snapshot), 'snapshot не перезаписан общей правкой');
    eq(got.jan.confirmed + '/' + got.jan.title + '/' + got.jan.amount, 'true/Снимок/100', 'подтверждённый occurrence остаётся на snapshot');
    eq(got.feb.title + '/' + got.feb.amount + '/' + got.feb.comment, 'Новое/999.99/новый', 'неподтверждённый occurrence получает общие поля');
    eq(got.fact.amount + '/' + got.fact.comment, '100/факт', 'факт не изменён');
  });

  check('смена расписания с историей делит серию без переноса исключений и factId', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'split-fact', date: '2026-01-10', cat: 0, catId: 'cat0001', amount: 100, comment: 'сохранить', updatedAt: 1 });
      const exceptions = {
        '2026-01-10': { factId: 'split-fact', snapshot: { date: '2026-01-10', amount: 100, title: 'План', comment: '', catId: 'cat0001', tag: '' } },
        '2026-02-10': { amount: 200, title: 'Февраль' },
      };
      DB.plannedEvents = [{ id: 'split-schedule', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-10', repeat: 'monthly', until: null, catId: 'cat0001', comment: '', exceptions, updatedAt: 1 }];
      changeCalendarSchedule('split-schedule', '2026-03-10', 'weekly');
      const oldPlan = DB.plannedEvents.find(x => x.id === 'split-schedule');
      const newPlan = DB.plannedEvents.find(x => x.id !== 'split-schedule');
      return { oldPlan, newPlan, count: DB.plannedEvents.length, march: _calendarOccurrences(2026, 2).map(o => o.planId + ':' + o.date), fact: DB.expenses.find(e => e.id === 'split-fact') };
    });
    eq(got.count, 2, 'создана ровно одна новая серия');
    eq(got.oldPlan.until, '2026-03-09', 'старая серия закончилась предыдущим календарным днём');
    eq(got.oldPlan.exceptions['2026-01-10'].factId + '/' + got.oldPlan.exceptions['2026-02-10'].amount, 'split-fact/200', 'история и factId остались в старой серии');
    eq(got.newPlan.startDate + '/' + got.newPlan.repeat + '/' + Object.keys(got.newPlan.exceptions).length, '2026-03-10/weekly/0', 'новая серия начинается с выбранной даты без исключений');
    eq(got.oldPlan.updatedAt > 1 && got.newPlan.updatedAt > 1, true, 'обе записи получили updatedAt');
    eq(got.march.join(','), 'new-plan:2026-03-10,new-plan:2026-03-17,new-plan:2026-03-24,new-plan:2026-03-31'.replaceAll('new-plan', got.newPlan.id), 'март использует только новое расписание');
    eq(got.fact.amount + '/' + got.fact.comment, '100/сохранить', 'фактическая операция не изменена');
  });

  check('форма при смене расписания применяет поля только к новой серии', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'split-fields-fact', date: '2026-01-10', cat: 0, catId: 'cat0001', amount: 100, comment: 'факт', updatedAt: 1 });
      const exceptions = {
        '2026-01-10': { factId: 'split-fields-fact', snapshot: { date: '2026-01-10', amount: 100, title: 'Старый план', comment: 'старый', catId: 'cat0001', tag: '' } },
        '2026-02-10': { comment: 'только февраль' },
      };
      DB.plannedEvents = [{ id: 'split-fields', type: 'expense', title: 'Старый план', amount: 100, startDate: '2026-01-10', repeat: 'monthly', until: null, catId: 'cat0001', tag: '', comment: 'старый', exceptions, updatedAt: 1 }];
      const exceptionsBefore = JSON.stringify(exceptions);
      openCalendarPlanModal('split-fields', '2026-03-10', 'schedule');
      document.getElementById('calendar-plan-title').value = 'Новый план';
      document.getElementById('calendar-plan-amount').value = '999,99';
      document.getElementById('calendar-plan-cat').value = 'cat0002';
      document.getElementById('calendar-plan-comment').value = 'новый';
      document.getElementById('calendar-plan-repeat').value = 'weekly';
      const saved = saveCalendarPlan();
      const oldPlan = DB.plannedEvents.find(x => x.id === 'split-fields');
      const newPlan = DB.plannedEvents.find(x => x.id !== 'split-fields');
      const february = _calendarOccurrences(2026, 1, [oldPlan]).find(o => o.originDate === '2026-02-10');
      return { saved, oldPlan, newPlan, february, exceptionsBefore, fact: DB.expenses.find(e => e.id === 'split-fields-fact') };
    });
    eq(got.saved, true, 'форма сохранена');
    eq(got.oldPlan.title + '/' + got.oldPlan.amount + '/' + got.oldPlan.catId + '/' + got.oldPlan.comment, 'Старый план/100/cat0001/старый', 'базовые поля старой серии не изменены');
    eq(JSON.stringify(got.oldPlan.exceptions), got.exceptionsBefore, 'подтверждение и date-only exception старой серии сохранены без правок');
    eq(got.february.title + '/' + got.february.amount + '/' + got.february.catId + '/' + got.february.comment, 'Старый план/100/cat0001/только февраль', 'прошлое неподтверждённое occurrence использует прежние поля и локальный exception');
    eq(got.oldPlan.startDate + '/' + got.oldPlan.repeat + '/' + got.oldPlan.until, '2026-01-10/monthly/2026-03-09', 'старая серия завершена накануне нового расписания');
    eq(got.newPlan.title + '/' + got.newPlan.amount + '/' + got.newPlan.catId + '/' + got.newPlan.comment, 'Новый план/999.99/cat0002/новый', 'все редактируемые поля применены к новой серии');
    eq(got.newPlan.startDate + '/' + got.newPlan.repeat + '/' + Object.keys(got.newPlan.exceptions).length, '2026-03-10/weekly/0', 'новое расписание не унаследовало историю');
    eq(got.fact.amount + '/' + got.fact.comment, '100/факт', 'фактическая операция не изменена');
  });

  check('смена расписания без истории обновляет исходную запись', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [{ id: 'plain-schedule', type: 'income', title: 'Поступление', amount: 50, startDate: '2026-01-10', repeat: 'monthly', until: null, tag: 'Продажи', comment: '', exceptions: {}, updatedAt: 1 }];
      changeCalendarSchedule('plain-schedule', '2026-02-11', 'yearly');
      return DB.plannedEvents;
    });
    eq(got.length + '/' + got[0].id, '1/plain-schedule', 'новая запись не нужна без исключений');
    eq(got[0].startDate + '/' + got[0].repeat + '/' + got[0].tag, '2026-02-11/yearly/Продажи', 'расписание обновлено, tag сохранён');
    eq(got[0].updatedAt > 1, true, 'updatedAt обновлён');
  });

  check('отказ в confirmDialog при завершении и удалении ничего не меняет', async p => {
    const got = await p.evaluate(async () => {
      DB.plannedEvents = [{ id: 'confirm-refuse', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-01', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: {}, updatedAt: 1 }];
      const before = JSON.stringify(DB.plannedEvents);
      const original = window.confirmDialog;
      let asked = 0;
      window.confirmDialog = async () => { asked++; return false; };
      try {
        await endCalendarSeries('confirm-refuse', '2026-01-15');
        await deleteCalendarSeries('confirm-refuse');
      } finally { window.confirmDialog = original; }
      return { asked, unchanged: before === JSON.stringify(DB.plannedEvents) };
    });
    eq(got.asked, 2, 'оба разрушительных действия используют confirmDialog');
    eq(got.unchanged, true, 'отказ не меняет ни поля, ни updatedAt');
  });

  check('завершение ставит until накануне и не скрывает подтверждение или всю серию', async p => {
    const got = await p.evaluate(async () => {
      DB.expenses.push({ id: 'end-fact', date: '2026-01-15', cat: 0, catId: 'cat0001', amount: 100, comment: '', updatedAt: 1 });
      DB.plannedEvents = [{ id: 'end-series', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-01', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-15': { factId: 'end-fact', snapshot: { date: '2026-01-15', amount: 100, title: 'План', comment: '', catId: 'cat0001', tag: '' } } }, updatedAt: 1 }];
      await endCalendarSeries('end-series', '2026-01-08');
      const confirmedGuard = DB.plannedEvents[0].until === null;
      await endCalendarSeries('end-series', '2026-01-01');
      const emptyGuard = DB.plannedEvents[0].until === null;
      const original = window.confirmDialog;
      window.confirmDialog = async () => true;
      try { await endCalendarSeries('end-series', '2026-01-22'); } finally { window.confirmDialog = original; }
      return { plan: DB.plannedEvents[0], confirmedGuard, emptyGuard, dates: _calendarOccurrences(2026, 0).map(o => o.originDate) };
    });
    eq(got.confirmedGuard, true, 'нельзя завершить раньше последнего подтверждённого occurrence');
    eq(got.emptyGuard, true, 'нельзя завершить серию до её первого occurrence');
    eq(got.plan.until + '/' + (got.plan.updatedAt > 1), '2026-01-21/true', 'принятое завершение обновило until и updatedAt');
    eq(got.dates.join(','), '2026-01-01,2026-01-08,2026-01-15', 'подтверждённая история осталась видимой');
  });

  check('редактор until не скрывает более позднее подтверждённое occurrence', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'until-form-fact', date: '2026-01-15', cat: 0, catId: 'cat0001', amount: 100, comment: '', updatedAt: 1 });
      DB.plannedEvents = [{ id: 'until-form', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-01', repeat: 'weekly', until: null, catId: 'cat0001', exceptions: { '2026-01-15': { factId: 'until-form-fact', snapshot: { date: '2026-01-15', amount: 100, title: 'План', comment: '', catId: 'cat0001', tag: '' } } }, updatedAt: 1 }];
      openCalendarPlanModal('until-form');
      document.getElementById('calendar-plan-until').value = '2026-01-07';
      saveCalendarPlan();
      const rejected = DB.plannedEvents[0].until === null && DB.plannedEvents[0].updatedAt === 1 && document.getElementById('modal-calendar-plan').classList.contains('open');
      document.getElementById('calendar-plan-until').value = '2026-01-22';
      saveCalendarPlan();
      return { rejected, plan: DB.plannedEvents[0], confirmed: _calendarOccurrences(2026, 0).find(o => o.originDate === '2026-01-15') };
    });
    eq(got.rejected, true, 'слишком ранний until отклонён без мутации и с открытой формой');
    eq(got.plan.until + '/' + (got.plan.updatedAt > 1), '2026-01-22/true', 'допустимый until сохраняется');
    eq(got.confirmed.confirmed, true, 'подтверждённое occurrence остаётся видимым');
  });

  check('удаление серии ставит tombstone и сохраняет фактические операции', async p => {
    const got = await p.evaluate(async () => {
      DB.expenses.push({ id: 'delete-fact', date: '2026-01-10', cat: 0, catId: 'cat0001', amount: 100, comment: 'независимый', updatedAt: 1 });
      DB.plannedEvents = [{ id: 'delete-series', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-10', repeat: 'monthly', until: null, catId: 'cat0001', exceptions: { '2026-01-10': { factId: 'delete-fact' } }, updatedAt: 1 }];
      const original = window.confirmDialog;
      window.confirmDialog = async () => true;
      try { await deleteCalendarSeries('delete-series'); } finally { window.confirmDialog = original; }
      return { plan: DB.plannedEvents[0], fact: DB.expenses.find(e => e.id === 'delete-fact'), occurrences: _calendarOccurrences(2026, 0).length };
    });
    eq(got.plan._deleted + '/' + got.plan.amount + '/' + (got.plan.updatedAt > 1), 'true/0/true', 'тombstone с нулевой суммой и новым updatedAt');
    eq(got.fact._deleted !== true && got.fact.amount === 100 && got.fact.comment === 'независимый', true, 'факт остался живым и неизменным');
    eq(got.occurrences, 0, 'удалённая серия исчезла из календаря');
  });

  check('подтверждённую дату нельзя открыть как план, удалённая категория не подменяется', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'locked-fact', date: '2026-01-10', cat: 0, catId: 'cat0001', amount: 100, comment: '', updatedAt: 1 });
      DB.plannedEvents = [
        { id: 'locked-occ', type: 'expense', title: 'Внесено', amount: 100, startDate: '2026-01-10', repeat: 'none', until: null, catId: 'cat0001', exceptions: { '2026-01-10': { factId: 'locked-fact', snapshot: { date: '2026-01-10', amount: 100, title: 'Внесено', comment: '', catId: 'cat0001', tag: '' } } }, updatedAt: 1 },
        { id: 'orphan-cat', type: 'expense', title: 'Сирота', amount: 50, startDate: '2026-01-11', repeat: 'none', until: null, catId: 'missing-cat', exceptions: {}, updatedAt: 1 },
        { id: 'orphan-tag', type: 'income', title: 'Старый доход', amount: 70, startDate: '2026-01-12', repeat: 'none', until: null, tag: 'Старый тег', exceptions: {}, updatedAt: 1 },
      ];
      openCalendarPlanModal('locked-occ', '2026-01-10', 'occurrence');
      const locked = !document.getElementById('modal-calendar-plan').classList.contains('open');
      openCalendarPlanModal('orphan-cat');
      const missingOption = document.getElementById('calendar-plan-cat').value;
      document.getElementById('calendar-plan-title').value = 'Не должно сохраниться';
      saveCalendarPlan();
      const orphan = DB.plannedEvents.find(x => x.id === 'orphan-cat');
      openCalendarPlanModal('orphan-tag');
      document.getElementById('calendar-plan-title').value = 'Доход обновлён';
      saveCalendarPlan();
      return { locked, missingOption, orphan, tagPlan: DB.plannedEvents.find(x => x.id === 'orphan-tag') };
    });
    eq(got.locked, true, 'подтверждённые плановые поля заблокированы');
    eq(got.missingOption, 'missing-cat', 'удалённая категория видна как исходный catId, а не заменена первой');
    eq(got.orphan.title + '/' + got.orphan.catId + '/' + got.orphan.updatedAt, 'Сирота/missing-cat/1', 'сохранение без существующей категории отклонено без потери catId');
    eq(got.tagPlan.title + '/' + got.tagPlan.tag, 'Доход обновлён/Старый тег', 'неизвестный существующий tag сохраняется при правке');
  });

  check('демо-заливка не перезаписывает набор только с реальными планами', async p => {
    const got = await p.evaluate(() => {
      ['expenses', 'incomes', 'assets', 'deposits', 'investments', 'templates'].forEach(k => { DB[k] = []; });
      DB.plannedEvents = [{ id: 'real-plan', type: 'expense', title: 'Реальный план', amount: 123.45, startDate: '2026-06-10', repeat: 'none', until: null, catId: 'cat0001', comment: '', exceptions: {}, updatedAt: 1 }];
      const before = JSON.stringify(DB.plannedEvents);
      openModal('modal-about');
      fillTestData();
      return {
        unchanged: before === JSON.stringify(DB.plannedEvents),
        plans: DB.plannedEvents,
        demoLoaded: DB.plannedEvents.some(x => x.id === 'demo-plan-rent') || DB.expenses.length > 0,
        warning: document.getElementById('toast').textContent,
        aboutOpen: document.getElementById('modal-about').classList.contains('open'),
      };
    });
    eq(got.unchanged, true, 'реальный plannedEvents сохранён без изменений');
    eq(got.plans.length + '/' + got.plans[0].id, '1/real-plan', 'демо-планы не добавлены');
    eq(got.demoLoaded, false, 'Object.assign с демо-набором не выполнен');
    eq(got.warning, 'Сначала очистите данные', 'прежнее предупреждение показано пользователю');
    eq(got.aboutOpen, true, 'отказ оставляет модалку открытой, как при других реальных данных');
  });

  check('buildDemoDB добавляет арифметически понятные планы без фактических связей', async p => {
    const got = await p.evaluate(() => buildDemoDB(new Date(2026, 5, 15, 12)).plannedEvents);
    eq(got.length, 4, 'четыре ручных демо-плана');
    eq(got.map(x => x.amount).join(','), '42000.5,100000.25,1250.5,799.99', 'фиксированные суммы с копейками');
    eq(got.map(x => x.repeat).join(','), 'monthly,monthly,weekly,yearly', 'месячные, недельный и годовой планы');
    eq(got.every(x => x.updatedAt > 0 && !x._deleted && !Object.values(x.exceptions || {}).some(ex => ex.factId)), true, 'демо-планы живые и не подтверждены автоматически');
  });
});

suite(390, 'календарь — внесение факта', () => {
  check('существующий доход другой даты связывается без дублирования', async p => {
    const got = await p.evaluate(() => {
      const origin = '2026-06-11', actual = '2026-06-10';
      const plan = { id:'salary', type:'income', title:'Зарплата', amount:5000, startDate:origin, repeat:'monthly', exceptions:{}, updatedAt:1 };
      const other = { ...plan, id:'other', startDate:actual, exceptions:{ [actual]:{ factId:'used' } } };
      DB.plannedEvents = [plan, other];
      DB.incomes = [
        { id:'actual', source:'Работа <июнь>', amount:4900.55, date:actual, updatedAt:1 },
        { id:'used', source:'Работа', amount:100, date:actual },
        { id:'deleted', source:'Работа', amount:0, date:actual, _deleted:true },
      ];
      DB.privacyMode = true;
      openCalendarEvent(plan.id, origin);
      const button = text => [...document.querySelectorAll('#calendar-event-actions button')].find(b => b.textContent === text);
      button('Связать с существующей записью').click();
      const date = document.getElementById('calendar-fact-date');
      const records = document.getElementById('calendar-fact-record');
      const initial = date.value + '/' + records.options.length;
      date.value = actual;
      date.dispatchEvent(new Event('change'));
      const options = [...records.options].map(o => [o.value, o.textContent]);
      records.value = 'actual';
      button('Связать').click();
      openCalendarEvent(other.id, '2026-07-10');
      button('Связать с существующей записью').click();
      const otherDate = document.getElementById('calendar-fact-date');
      otherDate.value = actual;
      otherDate.dispatchEvent(new Event('change'));
      return {
        initial, options, facts:DB.incomes, plan,
        confirmed:_calendarOccurrence(plan, origin).confirmed,
        remaining:document.getElementById('calendar-fact-record').options.length,
      };
    });
    eq(got.initial, '2026-06-11/1', 'выбрана дата плана');
    eq(JSON.stringify(got.options[1]), JSON.stringify(['actual', 'Работа <июнь> · •••']), 'название экранировано, сумма скрыта');
    eq(got.options.length, 2, 'удалённый и связанный доходы исключены');
    eq(got.facts.length, 3, 'новый доход не создан');
    eq(got.facts[0].date + '/' + got.facts[0].amount + '/' + got.facts[0].planDate, '2026-06-10/4900.55/2026-06-11', 'факт сохранил дату и сумму');
    eq(got.plan.exceptions['2026-06-11'].factId, 'actual', 'сохранена ссылка на существующий факт');
    eq(got.confirmed && got.plan.updatedAt > 1 && got.facts[0].updatedAt > 1, true, 'связь подтверждена и обе записи отмечены для слияния');
    eq(got.remaining, 1, 'тот же доход больше не предлагается для другого плана');
  });

  check('расход предзаполнен, отмена нейтральна, сохранение связывает один факт и снимок', async p => {
    const got = await p.evaluate(() => {
      DB.expenses = DB.expenses.filter(e => e.planId !== 'fact-expense');
      DB.plannedEvents = [{ id: 'fact-expense', type: 'expense', title: 'Покупка', amount: 123.45, startDate: '2026-06-10', repeat: 'none', until: null, catId: 'cat0002', comment: 'Плановый комментарий', exceptions: {}, updatedAt: 1 }];
      const before = JSON.stringify({ plan: DB.plannedEvents[0], expenses: DB.expenses, incomes: DB.incomes });
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      openCalendarFact('fact-expense', '2026-06-10');
      const prefill = {
        date: document.getElementById('exp-date').value,
        amount: parseMoney(document.getElementById('exp-amount').value),
        comment: document.getElementById('exp-comment').value,
        catId: DB.catIds[+document.getElementById('exp-cat').value],
      };
      [...document.querySelectorAll('#modal-expense .btn')].find(b => b.textContent === 'Отмена').click();
      const cancelUnchanged = before === JSON.stringify({ plan: DB.plannedEvents[0], expenses: DB.expenses, incomes: DB.incomes });
      openCalendarFact('fact-expense', '2026-06-10');
      document.getElementById('exp-amount').value = '234,56';
      document.getElementById('exp-comment').value = 'Факт изменён';
      document.querySelector('#modal-expense .btn.primary').click();
      const facts = DB.expenses.filter(e => e.planId === 'fact-expense');
      return {
        prefill, cancelUnchanged, facts, plan: DB.plannedEvents[0],
        occurrence: _calendarOccurrences(2026, 5).find(o => o.planId === 'fact-expense'),
        page: currentPage, active: document.querySelector('.page.active').id,
        source: document.querySelector('#calendar-day-list .calendar-event-source').textContent,
        closed: !document.getElementById('modal-expense').classList.contains('open'),
      };
    });
    eq(JSON.stringify(got.prefill), JSON.stringify({ date: '2026-06-10', amount: 123.45, comment: 'Плановый комментарий', catId: 'cat0002' }), 'дата, сумма, комментарий и категория по catId');
    eq(got.cancelUnchanged, true, 'отмена не меняет план и операции');
    eq(got.facts.length, 1, 'одно сохранение создало ровно один расход');
    eq(got.facts[0].amount + '/' + got.facts[0].comment + '/' + got.facts[0].planDate, '234.56/Факт изменён/2026-06-10', 'факт независим и связан с исходной датой');
    eq(JSON.stringify(got.plan.exceptions['2026-06-10']), JSON.stringify({ factId: got.facts[0].id, snapshot: { date: '2026-06-10', amount: 123.45, title: 'Покупка', comment: 'Плановый комментарий', catId: 'cat0002', tag: '' } }), 'исключение содержит factId и полный снимок до правок формы');
    eq(got.plan.updatedAt > 1 && got.occurrence.confirmed, true, 'план получил updatedAt, occurrence подтверждено');
    eq(got.page + '/' + got.active + '/' + got.source + '/' + got.closed, 'calendar/page-calendar/Внесено/true', 'активный календарь перерисован, форма закрыта');
  });

  check('доход предзаполнен источником, тегом и комментарием и сохраняется через обычную форму', async p => {
    const got = await p.evaluate(() => {
      DB.incomes = DB.incomes.filter(i => i.planId !== 'fact-income');
      DB.plannedEvents = [{ id: 'fact-income', type: 'income', title: 'Аванс', amount: 5000.25, startDate: '2026-06-11', repeat: 'none', until: null, tag: 'Оплата труда', comment: 'Часть зарплаты', exceptions: {}, updatedAt: 1 }];
      const before = JSON.stringify({ plan: DB.plannedEvents[0], expenses: DB.expenses, incomes: DB.incomes });
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-11');
      openCalendarFact('fact-income', '2026-06-11');
      const prefill = {
        source: document.getElementById('inc-source').value,
        date: document.getElementById('inc-date').value,
        amount: parseMoney(document.getElementById('inc-amount').value),
        comment: document.getElementById('inc-comment').value,
        tag: _selectedIncomeTag,
        invId: document.getElementById('inc-investment').value,
      };
      [...document.querySelectorAll('#modal-income .btn')].find(b => b.textContent === 'Отмена').click();
      const cancelUnchanged = before === JSON.stringify({ plan: DB.plannedEvents[0], expenses: DB.expenses, incomes: DB.incomes });
      openCalendarFact('fact-income', '2026-06-11');
      document.querySelector('#modal-income .btn.primary').click();
      const facts = DB.incomes.filter(i => i.planId === 'fact-income');
      return { prefill, cancelUnchanged, facts, plan: DB.plannedEvents[0], page: currentPage, active: document.querySelector('.page.active').id };
    });
    eq(JSON.stringify(got.prefill), JSON.stringify({ source: 'Аванс', date: '2026-06-11', amount: 5000.25, comment: 'Часть зарплаты', tag: 'Оплата труда', invId: '' }), 'источник, дата, сумма, комментарий, тег и пустой инвестсчёт');
    eq(got.cancelUnchanged, true, 'отмена дохода ничего не меняет');
    eq(got.facts.length, 1, 'создан ровно один доход');
    eq(got.facts[0].source + '/' + got.facts[0].tag + '/' + got.facts[0].planDate, 'Аванс/Оплата труда/2026-06-11', 'обычные поля и planDate сохранены');
    eq(JSON.stringify(got.plan.exceptions['2026-06-11'].snapshot), JSON.stringify({ date: '2026-06-11', amount: 5000.25, title: 'Аванс', comment: 'Часть зарплаты', catId: '', tag: 'Оплата труда' }), 'полный снимок поступления');
    eq(got.plan.exceptions['2026-06-11'].factId, got.facts[0].id, 'occurrence ссылается на доход');
    eq(got.page + '/' + got.active, 'calendar/page-calendar', 'сохранение не переключает страницу');
  });

  check('устаревший контекст расхода не оставляет несвязанный факт и сохраняет черновик формы', async p => {
    const got = await p.evaluate(() => {
      DB.expenses = DB.expenses.filter(e => e.comment !== 'Черновик расхода при sync');
      DB.plannedEvents = [{ id: 'stale-expense', type: 'expense', title: 'Исчезающий план', amount: 100, startDate: '2026-06-14', repeat: 'none', until: null, catId: 'cat0001', comment: '', exceptions: {}, updatedAt: 1 }];
      openCalendarFact('stale-expense', '2026-06-14');
      document.getElementById('exp-amount').value = '333,33';
      document.getElementById('exp-comment').value = 'Черновик расхода при sync';
      DB.plannedEvents = [];
      const before = JSON.stringify(DB.expenses);
      document.querySelector('#modal-expense .btn.primary').click();
      return {
        unchanged: before === JSON.stringify(DB.expenses),
        open: document.getElementById('modal-expense').classList.contains('open'),
        amount: parseMoney(document.getElementById('exp-amount').value),
        comment: document.getElementById('exp-comment').value,
        context: _calendarFactContext,
        toast: document.getElementById('toast').textContent,
        error: document.getElementById('toast').classList.contains('err'),
      };
    });
    eq(got.unchanged, true, 'исчезновение плана не добавляет обычный несвязанный расход');
    eq(got.open, true, 'форма не закрывается при неудачной связи');
    eq(got.amount + '/' + got.comment, '333.33/Черновик расхода при sync', 'введённые сумма и комментарий остаются доступны');
    eq(JSON.stringify(got.context), JSON.stringify({ planId: 'stale-expense', originDate: '2026-06-14' }), 'контекст не очищен закрытием или success-путём');
    eq(got.toast.includes('не сохран') && got.error, true, 'показана ошибка вместо сообщения об успехе');
  });

  check('подтверждённое во время ввода occurrence не создаёт несвязанный доход', async p => {
    const got = await p.evaluate(() => {
      DB.incomes = DB.incomes.filter(i => i.id !== 'stale-income-existing' && i.source !== 'Черновик дохода при sync');
      DB.plannedEvents = [{ id: 'stale-income', type: 'income', title: 'Поступление', amount: 100, startDate: '2026-06-15', repeat: 'none', until: null, tag: 'Оплата труда', comment: '', exceptions: {}, updatedAt: 1 }];
      openCalendarFact('stale-income', '2026-06-15');
      document.getElementById('inc-source').value = 'Черновик дохода при sync';
      document.getElementById('inc-amount').value = '444,55';
      document.getElementById('inc-comment').value = 'Ввод сохранён';
      DB.incomes.push({ id: 'stale-income-existing', source: 'Синхронизировано', amount: 10, date: '2026-06-15', comment: '', tag: '', _deleted: false, updatedAt: 2 });
      DB.plannedEvents[0].exceptions = { '2026-06-15': { factId: 'stale-income-existing', snapshot: { date: '2026-06-15', amount: 10, title: 'Поступление', comment: '', catId: '', tag: 'Оплата труда' } } };
      DB.plannedEvents[0].updatedAt = 2;
      const before = JSON.stringify({ incomes: DB.incomes, plan: DB.plannedEvents[0] });
      document.querySelector('#modal-income .btn.primary').click();
      return {
        unchanged: before === JSON.stringify({ incomes: DB.incomes, plan: DB.plannedEvents[0] }),
        open: document.getElementById('modal-income').classList.contains('open'),
        source: document.getElementById('inc-source').value,
        amount: parseMoney(document.getElementById('inc-amount').value),
        comment: document.getElementById('inc-comment').value,
        context: _calendarFactContext,
        toast: document.getElementById('toast').textContent,
        error: document.getElementById('toast').classList.contains('err'),
      };
    });
    eq(got.unchanged, true, 'подтверждение occurrence во время ввода не добавляет доход и не меняет новый план');
    eq(got.open, true, 'форма дохода остаётся открытой');
    eq(got.source + '/' + got.amount + '/' + got.comment, 'Черновик дохода при sync/444.55/Ввод сохранён', 'все поля черновика остаются доступны');
    eq(JSON.stringify(got.context), JSON.stringify({ planId: 'stale-income', originDate: '2026-06-15' }), 'контекст дохода сохранён для обработки ошибки');
    eq(got.toast.includes('не сохран') && got.error, true, 'показана ошибка вместо сообщения об успехе');
  });

  check('повторный клик открывает факт, его правка и удаление не меняют план и разрешают повторное внесение', async p => {
    const got = await p.evaluate(() => {
      DB.expenses = DB.expenses.filter(e => e.planId !== 'fact-reentry');
      DB.plannedEvents = [{ id: 'fact-reentry', type: 'expense', title: 'Занятие', amount: 100, startDate: '2026-06-12', repeat: 'none', until: null, catId: 'cat0001', comment: 'План', exceptions: {}, updatedAt: 1 }];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-12');
      openCalendarFact('fact-reentry', '2026-06-12');
      document.querySelector('#modal-expense .btn.primary').click();
      const first = DB.expenses.find(e => e.planId === 'fact-reentry' && !e._deleted);
      const linkedPlan = JSON.stringify(DB.plannedEvents[0]);
      const linkedSnapshot = JSON.stringify(DB.plannedEvents[0].exceptions['2026-06-12'].snapshot);
      document.querySelector('#calendar-day-list .calendar-event').click();
      const reopened = {
        count: DB.expenses.filter(e => e.planId === 'fact-reentry').length,
        editing: editingExpenseId,
        open: document.getElementById('modal-expense').classList.contains('open'),
      };
      document.getElementById('exp-amount').value = '777,77';
      document.getElementById('exp-comment').value = 'Факт изменён отдельно';
      document.querySelector('#modal-expense .btn.primary').click();
      const planAfterEdit = JSON.stringify(DB.plannedEvents[0]);
      const snapshotAfterEdit = JSON.stringify(DB.plannedEvents[0].exceptions['2026-06-12'].snapshot);
      const edited = {...DB.expenses.find(e => e.id === first.id)};
      document.querySelector('#calendar-day-list .calendar-event').click();
      document.getElementById('exp-delete-btn').click();
      const afterDelete = {
        confirmed: _calendarOccurrences(2026, 5).find(o => o.planId === 'fact-reentry').confirmed,
        planUnchanged: planAfterEdit === JSON.stringify(DB.plannedEvents[0]),
        page: currentPage,
      };
      openCalendarFact('fact-reentry', '2026-06-12');
      document.querySelector('#modal-expense .btn.primary').click();
      const all = DB.expenses.filter(e => e.planId === 'fact-reentry');
      const live = all.filter(e => !e._deleted);
      return {
        firstId: first.id, reopened, linkedPlan, planAfterEdit, linkedSnapshot, snapshotAfterEdit,
        edited, afterDelete, all, live,
        occurrence: _calendarOccurrences(2026, 5).find(o => o.planId === 'fact-reentry'),
      };
    });
    eq(got.reopened.count + '/' + got.reopened.editing + '/' + got.reopened.open, '1/' + got.firstId + '/true', 'повторный клик открыл существующий расход без дубля');
    eq(got.edited.amount + '/' + got.edited.comment, '777.77/Факт изменён отдельно', 'форма редактирует сам факт');
    eq(got.linkedPlan === got.planAfterEdit && got.linkedSnapshot === got.snapshotAfterEdit, true, 'правка факта не пересчитывает план и snapshot');
    eq(got.afterDelete.confirmed + '/' + got.afterDelete.planUnchanged + '/' + got.afterDelete.page, 'false/true/calendar', 'удаление факта снимает подтверждение без правки плана');
    eq(got.all.length + '/' + got.live.length, '2/1', 'повторное внесение добавило один новый живой факт, tombstone сохранён');
    eq(got.live[0].id === got.firstId, false, 'повторное внесение не воскресило удалённую запись');
    eq(got.occurrence.factId + '/' + got.occurrence.confirmed, got.live[0].id + '/true', 'occurrence связано с новым фактом');
  });

  check('недоступный catId требует явного выбора и не превращается в категорию 0', async p => {
    const got = await p.evaluate(() => {
      DB.expenses = DB.expenses.filter(e => e.planId !== 'fact-orphan');
      DB.plannedEvents = [{ id: 'fact-orphan', type: 'expense', title: 'Старый план', amount: 50, startDate: '2026-06-13', repeat: 'none', until: null, catId: 'missing-cat', comment: '', exceptions: {}, updatedAt: 1 }];
      const before = JSON.stringify(DB.plannedEvents[0]);
      openCalendarFact('fact-orphan', '2026-06-13');
      const selected = document.getElementById('exp-cat').value;
      const selectedLabel = document.getElementById('exp-cat').selectedOptions[0].textContent;
      document.querySelector('#modal-expense .btn.primary').click();
      const rejected = {
        facts: DB.expenses.filter(e => e.planId === 'fact-orphan').length,
        planUnchanged: before === JSON.stringify(DB.plannedEvents[0]),
        open: document.getElementById('modal-expense').classList.contains('open'),
      };
      document.getElementById('exp-cat').value = '1';
      document.querySelector('#modal-expense .btn.primary').click();
      const facts = DB.expenses.filter(e => e.planId === 'fact-orphan');
      return { selected, selectedLabel, rejected, facts };
    });
    eq(got.selected === '' || !/^\d+$/.test(got.selected), true, 'недоступная категория не выбрана как существующий числовой индекс');
    eq(/недоступ/i.test(got.selectedLabel), true, 'форма явно сообщает о недоступной категории');
    eq(JSON.stringify(got.rejected), JSON.stringify({ facts: 0, planUnchanged: true, open: true }), 'сохранение отклонено без факта и изменения плана');
    eq(got.facts.length, 1, 'после явного выбора создан один факт');
    eq(got.facts[0].cat + '/' + got.facts[0].catId, '1/cat0002', 'сохранена именно явно выбранная вторая категория, не индекс 0');
  });

  check('подтверждённый перенос остаётся в целевом месяце с исходным planDate', async p => {
    const got = await p.evaluate(() => {
      DB.expenses = DB.expenses.filter(e => e.planId !== 'fact-moved');
      DB.plannedEvents = [{ id: 'fact-moved', type: 'expense', title: 'План', amount: 100, startDate: '2026-01-31', repeat: 'none', until: null, catId: 'cat0001', comment: 'База', exceptions: { '2026-01-31': { date: '2026-02-02', amount: 20.25, title: 'Перенесено', catId: 'cat0002' } }, updatedAt: 1 }];
      currentMonth = { y: 2026, m: 1 };
      _calendarView = { y: 2026, m: 1 };
      _calendarSelectedDate = '';
      openCalendar();
      selectCalendarDay('2026-02-02');
      openCalendarFact('fact-moved', '2026-01-31');
      const formDate = document.getElementById('exp-date').value;
      document.querySelector('#modal-expense .btn.primary').click();
      return {
        formDate, jan: _calendarOccurrences(2026, 0).filter(o => o.planId === 'fact-moved'),
        feb: _calendarOccurrences(2026, 1).filter(o => o.planId === 'fact-moved'),
        fact: DB.expenses.find(e => e.planId === 'fact-moved'),
        month: document.getElementById('calendar-month-label').textContent,
        source: document.querySelector('#calendar-day-list .calendar-event-source').textContent,
      };
    });
    eq(got.formDate, '2026-02-02', 'форма получила effective date переноса');
    eq(got.jan.length + '/' + got.feb.length, '0/1', 'occurrence отсутствует в исходном месяце и остаётся в целевом');
    eq(got.feb[0].date + '/' + got.feb[0].confirmed + '/' + got.feb[0].amount, '2026-02-02/true/20.25', 'целевой месяц показывает подтверждённый перенос');
    eq(got.fact.planDate + '/' + got.fact.date, '2026-01-31/2026-02-02', 'planDate хранит исходный ключ, факт — effective date');
    eq(got.feb[0].title + '/' + got.feb[0].catId, 'Перенесено/cat0002', 'снимок сохранил локальные override');
    eq(got.month + '/' + got.source, 'Февраль 2026/Внесено', 'перерисован именно целевой месяц');
  });
});

for(const width of [390,1440]) suite(width,'Что если?',()=>{
  check('Скидка на разовую покупку не уменьшает обычные расходы другой категории',async p=>{
    const got=await p.evaluate(()=>{
      const start='2027-01-31', [a,b]=DB.catIds;
      DB.catOblig={};
      const inside=[{type:'expense',catId:a,oneoff:true,amount:50},{type:'expense',catId:b,amount:20.01}];
      const fc={day:start,balance:{cash:60},days:new Map([[start,{date:start,inside,income:0,payments:70.01,regular:20.01,extra:0}]])};
      const rule=target=>({type:'cut',on:true,amount:10,start,target,freq:'once',term:1});
      const {rows}=wiModel([rule(a),rule(b)],1,fc);
      return [rows[0].flexible,wiReverse(rows,20,0,'').cut,wiReverse(rows,20.01,0,'').cut===null];
    });
    eq(got.join(),'10.01,10.01,true','ограничение по категориям');
  });
  check('Минимум, компенсация без выдачи кредита, границы покупок, аренды и зарплаты',async p=>{
    const got=await p.evaluate(()=>{
      const start='2027-01-31', day=n=>_calAddDays(start,n);
      const rows=Array.from({length:29},(_,i)=>({date:day(i),close:i===2?110.01:120.01,
        sources:new Map([['А',i===1?10.02:0]]),flexible:0,income:0,payments:0,gain:0,cost:0}));
      const r=wiReverse(rows,100,10.02,'А');
      const result=[r.max,r.date,r.rent,r.days,r.stop,wiReverse(rows,100,20.02,'Б').date,
        wiReverse(rows,100,10.01,'Б').date,wiReverse(rows,100,0,'Б').days];
      rows[1].sources.set('А',10.01);
      result.push(wiReverse(rows,100,0,'А').days);
      rows[2].flexible=rows[28].flexible=10;
      rows[28].close=100;
      result.push(wiReverse(rows,110.01,0,'').cut,wiReverse(rows,120,0,'').cut);
      const base=rows.map(d=>({...d}));
      Object.assign(rows[0],{cost:20,payments:20,borrow:100});
      Object.assign(rows[1],{close:-1});
      Object.assign(rows[2],{close:-2.01});
      Object.assign(rows[3],{gain:30,income:30});
      const model={rows,base,months:1,fc:{rate:()=>10}};
      const a=wiAnalysis(model);
      result.push(a.first.date,a.days,a.low.date,a.low.close,a.monthly,a.payback);
      rows[28].cost=11;
      result.push(wiAnalysis(model).payback,wiAnalysis({...model,rows:base}).reserve);
      return result;
    });
    eq(got.join(),'10.01,2027-02-03,10,1,2027-02-01,,2027-01-31,,29,5.01,10,2027-02-01,2,2027-02-02,-2.01,10,2027-02-03,false,10','границы');
  });
  check('Обратный расчёт в интерфейсе, источник, нижняя граница и приватность',async p=>{
    const got=await p.evaluate(()=>{
      DB.banks=['А']; DB.assets=[{date:today(),bankName:'А',amount:100.01}]; DB.creditBanks=[];
      DB.incomes=[{id:'a',source:'<img src=x>',date:_calAddDays(today(),1),amount:1}];
      DB.expenses=[]; DB.credits=[]; DB.plannedEvents=[]; DB.investments=[]; DB.deposits=[];
      showPage('whatif');
      const box=document.querySelector('#wi-reverse'), out=box.querySelector('#wi-answer');
      box.open=true;
      function input(key,s){
        const el=box.querySelector('[name='+key+']');
        el.value=s; el.dispatchEvent(new Event('input',{bubbles:true}));
      }
      input('floor','100'); input('price','0,02');
      const ok=[!box.querySelector('img'),box.querySelector('select').value==='<img src=x>',
        out.textContent.includes('0,01'),out.textContent.includes(fmtDate(_calAddDays(today(),1),{year:true})),
        box.scrollWidth<=box.clientWidth+1];
      input('floor','100,02');
      ok.push(out.textContent.includes('Даже полное'));
      input('floor','0');
      setPrivacyMode(true);
      ok.push(!!document.querySelector('#wi-answer .prv'),!!document.querySelector('#wi-reverse input.prv'));
      setPrivacyMode(false);
      return ok;
    });
    eq(got.every(Boolean),true,'обратный расчёт '+got.join());
  });
  check('Календарь, совпадения, восемь условий, копейки и кредит за горизонтом',async p=>{
    const got=await p.evaluate(()=>{
      const start='2027-01-31', date='2027-02-01', catId=DB.catIds[0];
      DB.banks=['А']; DB.creditBanks=[]; DB.assets=[{date:start,bankName:'А',amount:1000}];
      DB.credits=[]; DB.investments=[]; DB.deposits=[];
      DB.expenses=[{id:'e',catId,cat:0,date,amount:200,comment:'Такси'}];
      DB.incomes=[{id:'i',date,source:'Аванс',amount:500},{id:'j',date,source:'Другой',amount:100}];
      DB.plannedEvents=[{id:'t',type:'expense',catId,startDate:date,title:'Такси',amount:200}];
      const before=JSON.stringify(DB), fc=_calForecast(start);
      const rule=(type,amount,opts={})=>({type,start,on:true,amount,term:1,freq:'monthly',...opts});
      const a=wiModel([rule('salary',10,{target:'Аванс',percent:true}),rule('cost',50,{target:catId}),
        rule('cut',30,{target:catId,percent:true}),rule('buy',100.05),rule('extra',10.01),
        rule('custom',1.25),rule('buy',999,{on:false})],1,fc);
      const b=wiModel([rule('loss',0,{target:'Аванс'})],1,fc);
      const c=wiModel([rule('loan',1200,{rate:12,term:12})],1,fc), l=c.loans[0];
      const zero=wiLoan(rule('loan',100,{rate:0,term:3}),c.end);
      return [a.end,a.base.at(-1).close,a.rows.at(-1).close,b.rows.at(-1).close,
        c.rows[0].close,l.schedule[0].date,l.schedule[1].date,l.paidInterest,l.interest>12,l.debt>0,
        l.schedule.at(-1).balance,zero.schedule.at(-1).payment,zero.debt,JSON.stringify(DB)===before,
        wiModel([],12,fc).rows.every(r=>r.close===fc.days.get(r.date).close)];
    });
    // Почти все суммы приходятся на 1 февраля. Скидка действует и на прибавку 31 января.
    eq(got.join(),'2027-02-28,1400,1383.71,900,2200,2027-02-28,2027-03-31,12,true,true,0,33.34,66.67,true,true','сценарии');
  });
  check('Покупка, форма, отключение, месяц, приватность и отсутствие записи',async p=>{
    const got=await p.evaluate(()=>{
      const q=s=>document.querySelector(s), snapshot=()=>JSON.stringify([DB,localStorage.getItem('voidForecastHistory'),localStorage.getItem('budgetDB_v2')]);
      DB.assets=[{date:today(),bankName:'А',amount:200}]; DB.banks=['А']; DB.creditBanks=[];
      DB.expenses=[]; DB.incomes=[]; DB.plannedEvents=[]; DB.deposits=[]; DB.credits=[];
      const before=snapshot();
      q('#pp-amount').value='10,01'; q('#pp-name').value='<img src=x>'; wiPurchase();
      const ok=[currentPage==='whatif',wiRules[0].amount===10.01,!q('#wi-controls img'),!!wiChart];
      wiChart.options.onClick(null,[{index:2}]);
      ok.push(!!wiMonth,!!q('#wi-detail details'));
      q('.wi-rule input').click();
      ok.push(wiChart.data.datasets[1].data[0]===200);
      q('.wi-rule input').click(); q('.wi-rule button').click();
      const f=q('#wi-form'); f.elements.amount.value='50,25'; f.requestSubmit();
      ok.push(wiRules.length===1,wiChart.data.datasets[1].data[0]===149.75);
      q('.wi-rule button:last-child').click();
      ok.push(!wiRules.length,snapshot()===before);
      for(const type of Object.keys(WI_TYPES)){
        wiEditor(-1,type);
        const editor=q('#wi-form');
        ok.push(editor.elements.kind.value===type,editor.scrollWidth<=editor.clientWidth+1);
      }
      setPrivacyMode(true);
      ok.push(!q('#wi-chart'),!!q('#wi-detail .prv'));
      DB.assets=[]; renderWhatIf();
      ok.push(!q('.wi-total'),!!q('#wi-results .cal-warning'),!q('#wi-reverse'));
      return ok;
    });
    eq(got.every(Boolean),true,'экран '+got.join());
  });
});

for(const width of [390,1440]) suite(width,'Сохранённые сценарии',()=>{
  check('копия, пересчёт, сравнение, приватность, резервная копия и LWW',async p=>{
    const got=await p.evaluate(async()=>{
      const q=s=>document.querySelector(s), cells=()=>[...document.querySelectorAll('#wi-comparison section')];
      DB.assets=[{id:'bank',date:today(),bankName:'А',amount:100}]; DB.banks=['А']; DB.creditBanks=[];
      DB.expenses=[]; DB.incomes=[]; DB.plannedEvents=[]; DB.deposits=[]; DB.credits=[]; DB.investments=[];
      showPage('whatif');
      const history=localStorage.getItem('voidForecastHistory');
      wiName='<img src=x>'; wiRules=[{type:'buy',start:today(),amount:100.01,on:true,freq:'once',term:1}];
      wiSave();
      const first=wiSaved;
      wiSave(true);
      wiRules[0].amount=2.02; wiName='Правка'; wiSave();
      const ok=[first.rules[0].amount===100.01,first.id!==wiSaved.id,DB.scenarios.length===2,!q('#wi-controls img')];
      wiRules=[{type:'loan',start:today(),amount:1200,rate:12,term:12,on:true,freq:'once'}];
      wiSave(true); wiSave(true);
      q('#wi-compare').open=true;
      document.querySelectorAll('#wi-compare input').forEach(el=>el.click());
      ok.push(cells().length===4,wiSelected.length===3,!q('#wi-comparison img'),
        cells()[1].textContent.includes(fmt(.01)),cells()[3].textContent.includes(fmt(wiLoan(wiRules[0],wiShift(today(),3)).debt)),
        cells()[3].textContent.includes(fmt(wiLoan(wiRules[0],today()).interest)),
        q('#wi-comparison').scrollWidth<=q('#wi-comparison').clientWidth+1,history===localStorage.getItem('voidForecastHistory'));
      DB.assets[0].amount=200; saveDB(); await Promise.resolve();
      ok.push(cells()[1].textContent.includes(fmt(99.99)));
      await wiOpen(first.id);
      ok.push(wiRules[0].amount===100.01,!!JSON.parse(localStorage.budgetDB_v2).scenarios);
      const backup=JSON.parse(JSON.stringify({...buildPayload(),backupVersion:1}));
      ok.push(_validBackup(backup),!('rows' in backup.scenarios[0]));
      const broken=structuredClone(backup);
      broken.scenarios[0].rules[0].term=-1;
      ok.push(!_validBackup(broken));
      DB.scenarios=[]; _prepareRestoredData(backup,false);
      ok.push(DB.scenarios.length===4);
      delete backup.scenarios; ok.push(_validBackup(backup));
      _prepareRestoredData(backup,false); renderWhatIf();
      ok.push(DB.scenarios.length===4);
      setPrivacyMode(true); ok.push(!!q('#wi-comparison .prv'));
      DB.assets=[]; wiRefresh(); ok.push(!cells()[0].textContent.includes('Дефицит'));
      const deletion=wiDelete(); _confirmAnswer(true); await deletion;
      mergePullData({scenarios:[first]});
      ok.push(DB.scenarios[0]._deleted,wiLibrary().length===3,!DB.scenarios[0].rules);
      mergePullData({scenarios:[{...first,name:'С другого устройства',updatedAt:DB.scenarios[0].updatedAt+1}]});
      ok.push(wiLibrary()[0].name==='С другого устройства');
      return ok;
    });
    eq(got.every(Boolean),true,'сценарии '+got.join());
  });
});

suite(390, 'календарь — прогноз остатка', () => {
  check('сквозной остаток, совпадения, перенос факта, просрочка и риск до дохода', async p=>{
    const got = await p.evaluate(()=>{
      const day='2026-12-31', next='2027-01-01', catId=DB.catIds[0];
      DB.banks=['А']; DB.creditBanks=[]; DB.catOblig={};
      DB.assets=[{bankName:'А',date:'2026-12-30',amount:1000}];
      DB.investments=[{contributions:[{bank:'А',date:day,amount:50}]}];
      DB.expenses=[{id:'e',cat:0,catId,date:day,amount:100,comment:'Еда'},
        {id:'f',cat:0,catId,date:next,amount:80,comment:'Такси'}];
      DB.incomes=[{id:'i',date:next,source:'Аванс',amount:1500}];
      DB.credits=[{kind:'split',payments:[{date:next,amount:600},{date:next,amount:99,paid:true}]},
        {kind:'grace',graceEnd:next,payoffAmount:200}];
      DB.deposits=[];
      DB.plannedEvents=[{id:'p',type:'expense',catId,startDate:day,title:'Еда',amount:100},
        {id:'t',type:'expense',catId,startDate:next,title:'Такси',amount:80},
        {id:'l',type:'expense',catId,startDate:'2026-12-30',title:'Проезд',amount:10},
        {id:'a',type:'income',startDate:day,title:'Аванс',amount:1000,exceptions:{[day]:{factId:'i'}}}];
      const fc=_calForecast(day), r=fc.days.get(next);
      _calLate=true;
      const late=_calForecast(day).days.get(day).close;
      _calLate=false;
      DB.expenses.push({...DB.expenses[1],id:'f2'});
      const dup=_calForecast(day).events.find(e=>e.planId==='t').duplicate;
      return [fc.balance.cash,fc.days.get(day).close,r.open,r.payments,r.income,r.short,r.close,fc.overdue.length,late,dup,fc.days.get('2027-12-31').close,fc.events.filter(e=>e.date===next && e.title==='Такси').length];
    });
    eq(got.join(),'850,850,850,880,1500,true,1470,1,840,true,1470,1','по датам');
  });

  check('повседневные дополняют известные, разовые и обязательные идут сверху', async p=>{
    const got=await p.evaluate(()=>{
      const day='2026-12-31', next='2027-01-01', catId=DB.catIds[0];
      DB.expenses=[{date:day,cat:0,catId,amount:100},{date:'2026-11-01',cat:0,amount:3000},
        {date:'2026-11-02',cat:1,amount:9999}];
      DB.catOblig={[DB.catIds[1]]:true};
      DB.credits=[]; DB.incomes=[];
      DB.plannedEvents=[{id:'a',type:'expense',catId,startDate:day,amount:25},
        {id:'b',type:'expense',catId,startDate:day,amount:30,oneoff:true},
        {id:'c',type:'expense',catId:DB.catIds[1],startDate:day,amount:50},
        {id:'d',type:'expense',catId,startDate:next,amount:250}];
      uiSet('calDaily',1);uiSet('calRate',200);
      const fc=_calForecast(day);
      uiSet('calRate','');
      const auto=_calForecast(day);
      DB.expenses.length=1;
      return [fc.days.get(day).extra,fc.days.get(day).payments,fc.days.get(next).payments,
        auto.rate(day),auto.rate(next),_calForecast(day).rate(next)];
    });
    eq(got.join(),'75,180,250,26.83,100,3.23','темп и медиана');
  });

  check('вклад с копейками, досрочное закрытие, проценты и следующий общий снимок', async p=>{
    const got=await p.evaluate(()=>{
      const day='2026-12-31', end='2027-01-01';
      DB.expenses=[]; DB.plannedEvents=[]; uiSet('calDaily',0);
      const d={id:'d',name:'А',amount:300,openDate:'2026-10-01',endDate:end,rate:10,finalAmount:315.25};
      DB.deposits=[d];
      const before=_calForecast(day).days.get(end).close;
      Object.assign(d,{_deleted:true,closedAt:day,closedInterest:5.25});
      const closed=_calForecast(day).days.get(end).close;
      DB.incomes=[{date:day,amount:5.25,source:'Проценты по вкладу А'}];
      const paired=_calBalance(day).cash;
      uiSet('calFix',JSON.stringify({date:'2026-12-30',delta:10}));
      DB.expenses=[{amount:2.5,date:day}];
      const fixed=_calBalance(day).cash;
      DB.assets.push({bankName:'А',date:day,amount:1300});
      return [before,closed,paired,fixed,_calBalance(day).cash,uiGet('calFix')];
    });
    eq(got.join(),'1265.25,1255.25,1255.25,1262.75,1300,null','нет двойного зачисления');
  });

  check('ручная сверка в день снимка учитывает следующие операции и корректно сбрасывается',async p=>{
    const got=await p.evaluate(()=>{
      DB.assets=[{bankName:'А',date:today(),amount:100}];
      DB.expenses=[{date:today(),amount:40}]; DB.incomes=[]; DB.deposits=[];
      openCalendar(); openCalSettings(true);
      document.getElementById('cal-cash').value='10,25';
      document.getElementById('cal-minus').checked=true;saveCalSettings();
      DB.expenses.push({date:today(),amount:5});
      const cash=_calBalance(today()).cash;
      openCalSettings(true);saveCalSettings(true);
      return [cash,_calBalance(today()).cash];
    });
    eq(got.join(),'-15.25,100','уточнение и сброс');
  });
});

suite(390, 'календарь — переключение вкладок и риски', ()=>{
  check('сегодня, повторный вход, ярлык, ручной ввод и приватность',async p=>{
    const got=await p.evaluate(()=>{
      const el=id=>document.getElementById(id);
      DB.assets=[];DB.deposits=[];DB.credits=[];DB.plannedEvents=[];DB.incomes=[];DB.expenses=[];
      history.replaceState(null,'','?tab=calendar');_handleDeepLink();
      const entry=currentPage==='calendar' && _calendarSelectedDate===today() && _calBalance(today()).cash===null;
      changeCalendarMonth(1);const selected=_calendarSelectedDate;
      showPage('whatif'); el('whatif-back').click();
      const kept=selected===_calendarSelectedDate;
      el('calendar-back').click(); el('budget-calendar').click();
      const reset=_calendarSelectedDate===today();
      document.querySelector('.cal-tiles button').click();
      el('cal-cash').value='120,55';saveCalSettings();
      openCalSettings();el('cal-cushion').value=150;el('cal-rate').value=200;saveCalSettings();
      const low=el('budget-calendar').dataset.risk;
      document.querySelector('.cal-modes button:last-child').click();
      document.querySelector('.cal-tools button:last-child').click();
      const risk=el('budget-calendar').dataset.risk;
      DB.privacyMode=true;document.body.classList.add('privacy-mode');renderCalendar();
      const hidden=getComputedStyle(document.querySelector('.cal-plot svg')).visibility;
      const cell=document.querySelector('.calendar-day.selected.negative .prv');
      return [entry,kept,reset,low,risk,hidden,!!cell,_calForecast().days.get(today()).close,
        ...[450,1300,12500,125000,1300000,-13000].map(_calCompact)];
    });
    eq(got.join('|'),'true|true|true|low|negative|hidden|true|-79.45|450|1,3к|12,5к|125к|1,3м|−13к','навигация и сетка');
  });
  check('разовый план переносит признак в факт',async p=>{
    const got=await p.evaluate(()=>{
      openCalendarPlanModal();
      document.getElementById('calendar-plan-title').value='Стол';
      setMoneyInput('calendar-plan-amount',200);
      document.getElementById('calendar-plan-cat').value=DB.catIds[0];
      document.getElementById('cal-oneoff').checked=true;
      saveCalendarPlan();
      const plan=DB.plannedEvents.at(-1);
      openCalendarFact(plan.id,plan.startDate); saveExpense();
      return [_isOneoff(plan),_isOneoff(DB.expenses.at(-1)),DB.expenses.at(-1).planId===plan.id];
    });
    eq(got.join(),'true,true,true','разовая и связь');
  });
});

suite(320,'Навигация без записей',()=>{
  check('пустой бюджет, календарь и сценарии доступны со статусом синхронизации',async p=>{
    await p.evaluate(()=>{
      uiSet('voidFreshStart','1'); DB.limits={};
      DB.assets=[]; DB.expenses=[]; DB.incomes=[]; DB.plannedEvents=[]; DB.deposits=[]; DB.credits=[];
      DB.syncUrl='http://sync.test/x';
      setSyncStatus('ok', new Date(2025,10,28,23,59).toISOString());
      showPage('budget');
    });
    eq(await isVisible(p,'#budget-summary'),false,'скрыта пустая сводка');
    await p.click('#budget-calendar');
    eq(await isVisible(p,'#calendar-forecast'),false,'скрыт пустой прогноз');
    await p.click('.cal-tools button:first-child');
    eq(await p.evaluate(()=>currentPage),'whatif','сценарии');
    await p.click('#whatif-back');
    await p.click('#calendar-back');
    eq(await p.evaluate(()=>currentPage),'budget','возврат');
  });
});

suite(390, 'календарь — мобильный экран', () => {
  check('старт с Дня и пять вкладок в заданном порядке', async p => {
    eq(await p.evaluate(()=>currentPage),'day','старт');
    eq(await p.evaluate(()=>[...document.querySelectorAll('.nav-btn')].filter(b=>b.offsetWidth)
      .map(b=>b.querySelector('.nav-lbl').textContent).join('|')),'День|Бюджет|Доходы|Аналитика|Активы','подписи');
  });
  check('настройки бюджета доступны при расширенном статусе синхронизации', async p => {
    await p.evaluate(() => {
      showPage('budget');
      DB.syncUrl = 'http://sync.test/x';
      setSyncStatus('ok', new Date(2025,10,28,23,59).toISOString());
    });
    try {
      const hit = await p.evaluate(() => {
        const button = document.querySelector('#page-budget .app-gear');
        const rect = button.getBoundingClientRect();
        const widget = document.getElementById('sync-widget').getBoundingClientRect();
        return widget.width > 0 && widget.right <= rect.left && rect.left-widget.right <= 9 &&
          button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      });
      eq(hit, true, 'шестерёнка доступна справа от статуса');
      await p.click('#page-budget .app-gear');
      eq(await p.evaluate(() => currentPage), 'settings', 'открыты настройки');
      await p.click('#nav-budget');
      await p.click('#budget-calendar');
      eq(await p.evaluate(() => getComputedStyle(document.getElementById('sync-widget')).position), 'fixed', 'на календаре виджет снова закреплён');
    } finally {
      await p.evaluate(() => { DB.syncUrl = ''; setSyncStatus('none'); });
    }
  });

  check('календарь в шапке бюджета и в боковом меню', async p => {
    await p.click('#nav-budget');
    await p.click('#budget-calendar');
    const active=()=>p.evaluate(()=>[currentPage,document.querySelector('.nav-btn.active[aria-current=page]').id].join('/'));
    eq(await active(),'calendar/nav-budget','мобильная вкладка');
    eq(await p.evaluate(()=>[screenCatalog.calendar.name,document.querySelector('#page-calendar h1').textContent,
      document.querySelector('#nav-calendar .nav-lbl').textContent].join('/')),
      'Календарь/Календарь/Календарь','название в настройках, шапке и меню');
    await p.setViewport({width:1280,height:900});
    await p.waitForSelector('#nav-calendar.active',{visible:true});
    eq(await active(),'calendar/nav-calendar','боковое меню');
    await p.click('#nav-day');
    await p.click('#nav-calendar');
    eq(await active(),'calendar/nav-calendar','вход с компьютера');
    await p.setViewport({width:390,height:900});
    await p.waitForSelector('#nav-budget.active',{visible:true});
    await p.click('#calendar-back');
    eq(await active(),'budget/nav-budget','возврат');
  });

  check('вход берёт currentMonth, стрелки и возврат не меняют месяц бюджета', async p => {
    const got = await p.evaluate(() => {
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      const initial = document.getElementById('calendar-month-label').textContent;
      changeCalendarMonth(1);
      const next = document.getElementById('calendar-month-label').textContent;
      const afterArrow = { ...currentMonth };
      document.getElementById('calendar-back').click();
      return { initial, next, afterArrow, page: currentPage, afterBack: { ...currentMonth } };
    });
    eq(got.initial, 'Июнь 2026', 'месяц при входе');
    eq(got.next, 'Июль 2026', 'стрелка меняет видимый месяц календаря');
    eq(JSON.stringify(got.afterArrow), JSON.stringify({ y: 2026, m: 5 }), 'currentMonth после стрелки');
    eq(got.page, 'budget', 'возврат в бюджет');
    eq(JSON.stringify(got.afterBack), JSON.stringify({ y: 2026, m: 5 }), 'currentMonth после возврата');
  });

  check('сетка с понедельника, выбранный день и список его событий', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [
        { id: 'dom-expense', type: 'expense', title: 'Аренда', amount: 1200.5, startDate: '2026-06-10', repeat: 'none', until: null, catId: 'cat0001' },
        { id: 'dom-income', type: 'income', title: 'Аванс', amount: 3000, startDate: '2026-06-10', repeat: 'none', until: null, tag: 'Оплата труда' },
      ];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      const days = [...document.querySelectorAll('#calendar-grid .calendar-day')];
      return {
        weekdays: [...document.querySelectorAll('#calendar-grid .calendar-weekday')].map(el => el.textContent),
        firstDate: days[0] && days[0].dataset.date,
        count: days.length,
        selected: days.filter(el => el.getAttribute('aria-pressed') === 'true').map(el => el.dataset.date),
        selectedLabel: days.find(el => el.dataset.date === '2026-06-10').getAttribute('aria-label'),
        list: document.getElementById('calendar-day-list').textContent,
      };
    });
    eq(got.weekdays.join(','), 'Пн,Вт,Ср,Чт,Пт,Сб,Вс', 'порядок дней недели');
    eq(got.firstDate + '/' + got.count, '2026-06-01/30', 'только дни видимого месяца');
    eq(got.selected.join(','), '2026-06-10', 'единственный выбранный день');
    eq(/10/.test(got.selectedLabel) && /2/.test(got.selectedLabel), true, 'доступное название содержит дату и число событий');
    eq(got.list.includes('Аренда') && got.list.includes('Аванс'), true, 'события выбранного дня');
  });

  check('Enter на дне сохраняет фокус на выбранной кнопке после перерисовки', async p => {
    await p.evaluate(() => {
      DB.plannedEvents = [];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
    });
    await p.focus('#calendar-grid .calendar-day[data-date="2026-06-10"]');
    await p.keyboard.press('Enter');
    const got = await p.evaluate(() => ({
      tag: document.activeElement.tagName,
      date: document.activeElement.dataset.date || '',
      pressed: document.activeElement.getAttribute('aria-pressed'),
    }));
    eq(got.tag + '/' + got.date + '/' + got.pressed, 'BUTTON/2026-06-10/true', 'document.activeElement после клавиатурного выбора');
  });

  check('подтверждённый план показывает один статус «Внесено»', async p => {
    const got = await p.evaluate(() => {
      DB.expenses.push({ id: 'dom-fact', date: '2026-06-10', cat: 0, catId: 'cat0001', amount: 1200.5, comment: '', updatedAt: 1 });
      DB.plannedEvents = [{ id: 'confirmed-dom', type: 'expense', title: 'Аренда', amount: 1200.5, startDate: '2026-06-10', repeat: 'none', until: null, catId: 'cat0001', exceptions: { '2026-06-10': { factId: 'dom-fact' } } }];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      return document.querySelector('#calendar-day-list .calendar-event-source').textContent;
    });
    eq(got, 'Внесено', 'статус подтверждённого плана');
  });

  check('HTML в названии остаётся текстом', async p => {
    const got = await p.evaluate(() => {
      const title = '<img src=x onerror="window.__calendarXss=1">';
      DB.plannedEvents = [{ id: 'xss-plan', type: 'expense', title, amount: 10, startDate: '2026-06-10', repeat: 'none', until: null, catId: 'cat0001' }];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      const list = document.getElementById('calendar-day-list');
      return { text: list.textContent.includes(title), images: list.querySelectorAll('img').length, executed: window.__calendarXss || 0 };
    });
    eq(got.text, true, 'исходное название видно как текст');
    eq(got.images + '/' + got.executed, '0/0', 'HTML не создал элемент и не выполнился');
  });

  check('системные события открывают исходные сплит, грейс и вклад', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      DB.credits = [
        { id: 'source-split', kind: 'split', name: 'Сплит', payments: [{ date: '2026-06-03', amount: 100, paid: false }] },
        { id: 'source-grace', kind: 'grace', bank: 'Банк', payoffAmount: 200, graceEnd: '2026-06-04' },
      ];
      DB.deposits = [{ id: 'source-deposit', name: 'Вклад', amount: 1000, rate: 0, openDate: '2026-01-01', endDate: '2026-06-05', capitalization: 'end' }];
      const calls = [];
      window.openSplitView = id => calls.push('split:' + id);
      window.openGraceModal = id => calls.push('grace:' + id);
      window.openDepositModal = id => calls.push('deposit:' + id);
      window.openCalendarEvent = () => calls.push('manual');
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      for (const [date, kind] of [['2026-06-03', 'split'], ['2026-06-04', 'grace'], ['2026-06-05', 'deposit']]) {
        selectCalendarDay(date);
        document.querySelector('#calendar-day-list .calendar-event[data-kind="' + kind + '"]').click();
      }
      return calls;
    });
    eq(got.join(','), 'split:source-split,grace:source-grace,deposit:source-deposit', 'открыты исходные записи, ручной редактор не вызван');
  });

  check('renderCurrentPage после merge обновляет активный календарь', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      mergePullData({ plannedEvents: [{ id: 'merged-plan', type: 'income', title: 'После merge', amount: 500, startDate: '2026-06-10', repeat: 'none', until: null, updatedAt: 100 }] });
      renderCurrentPage();
      return { page: currentPage, list: document.getElementById('calendar-day-list').textContent };
    });
    eq(got.page, 'calendar', 'календарь остался активным');
    eq(got.list.includes('После merge'), true, 'новое событие появилось в списке');
  });

  check('сводка и суммы событий скрываются существующим privacy CSS', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [
        { id: 'private-income', type: 'income', title: 'Поступление', amount: 1000, startDate: '2026-06-10', repeat: 'none', until: null },
        { id: 'private-expense', type: 'expense', title: 'Платёж', amount: 400, startDate: '2026-06-10', repeat: 'none', until: null, catId: 'cat0001' },
      ];
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      selectCalendarDay('2026-06-10');
      setPrivacyMode(true);
      const amounts = [...document.querySelectorAll('#calendar-income-total .prv, #calendar-payments-total .prv, #calendar-day-list .calendar-event-amount .prv')];
      return { count: amounts.length, hidden: amounts.every(el => getComputedStyle(el).color === 'rgba(0, 0, 0, 0)') };
    });
    eq(got.count >= 4, true, 'обе сводные суммы и обе суммы событий используют .prv');
    eq(got.hidden, true, 'privacy CSS скрывает все суммы');
  });

  check('пустой день, today вне месяца, отсутствие overflow и пересечения с sync-widget', async p => {
    const got = await p.evaluate(() => {
      DB.plannedEvents = [];
      const y = new Date().getFullYear() - 1;
      currentMonth = { y, m: 5 };
      openCalendar();
      selectCalendarDay(y + '-06-11');
      document.getElementById('sync-widget').style.display = 'flex';
      const back = document.getElementById('cal-settings').getBoundingClientRect();
      const sync = document.getElementById('sync-widget').getBoundingClientRect();
      return {
        empty: document.getElementById('calendar-day-list').textContent.includes('Нет событий'),
        today: document.querySelectorAll('#calendar-grid .calendar-day.today').length,
        overflow: document.documentElement.scrollWidth > innerWidth,
        overlap: back.right > sync.left && back.left < sync.right && back.bottom > sync.top && back.top < sync.bottom,
      };
    });
    eq(got.empty, true, 'пустой день имеет понятное состояние');
    eq(got.today, 0, 'сегодня вне видимого месяца не подсвечено');
    eq(got.overflow, false, 'нет горизонтального переполнения');
    eq(got.overlap, false, 'кнопка прогноза не пересекается с sync-widget');
  });
});

suite(1280, 'календарь — широкий экран', () => {
  check('доступ к календарю из бюджета и из сайдбара', async p => {
    await p.evaluate(()=>showPage('budget'));
    eq(await isVisible(p,'#budget-calendar'),true,'кнопка в шапке');
    eq(await isVisible(p,'#nav-calendar'),true,'пункт в сайдбаре');
  });
  check('сетка и список стоят рядом в пределах рабочей области', async p => {
    const got = await p.evaluate(() => {
      currentMonth = { y: 2026, m: 5 };
      openCalendar();
      const page = document.getElementById('page-calendar').getBoundingClientRect();
      const grid = document.querySelector('.calendar-month-card').getBoundingClientRect();
      const list = document.querySelector('.calendar-day-card').getBoundingClientRect();
      return { page: { left: page.left, right: page.right, width: page.width }, grid: { left: grid.left, right: grid.right, top: grid.top }, list: { left: list.left, right: list.right, top: list.top }, overflow: document.documentElement.scrollWidth > innerWidth };
    });
    eq(got.page.left >= 208 && got.page.right <= 1280 && got.page.width <= 1040, true, 'страница в рабочей колонке после сайдбара');
    eq(Math.abs(got.grid.top - got.list.top) < 2 && got.list.left >= got.grid.right, true, 'сетка и список в двух колонках');
    eq(got.grid.left >= got.page.left && got.list.right <= got.page.right && !got.overflow, true, 'колонки не выходят за страницу');
  });
});

suite(390, 'цена покупки — трудовой доход', () => {
  const laborFixture = () => [
    { id:'nov-salary', date:'2026-11-05', source:'Зарплата', amount:100000, tag:'Оплата труда' },
    { id:'nov-advance', date:'2026-11-20', source:'Аванс', amount:20000, tag:'Оплата труда' },
    { id:'oct-interest', date:'2026-10-10', source:'Вклад', amount:60000, tag:'Проценты' },
    { id:'sep-salary', date:'2026-09-05', source:'Зарплата', amount:60000, tag:'Оплата труда' },
    { id:'jun-salary', date:'2026-06-05', source:'Зарплата', amount:30000, tag:'Оплата труда' },
    { id:'dec-salary', date:'2026-12-05', source:'Зарплата', amount:500000, tag:'Оплата труда' },
    { id:'nov-deleted', date:'2026-11-06', source:'Старый доход', amount:900000, tag:'Оплата труда', _deleted:true },
  ];

  check('три завершённых месяца берут только живой трудовой доход без текущего месяца', async p => {
    const got = await p.evaluate(fixture => {
      DB.incomes = fixture;
      const before = _canonJSON(DB.incomes);
      const rate = _purchaseLaborRate(3, 160, new Date('2026-12-15T12:00:00'));
      return {...rate, unchanged:before === _canonJSON(DB.incomes)};
    }, laborFixture());
    eq(got.totalIncome, 180000, 'сумма двух ноябрьских и одной сентябрьской записи');
    eq(got.monthsUsed, 2, 'октябрь без трудового дохода не входит в знаменатель');
    eq(got.averageIncome, 90000, 'средний доход по месяцам с тегом');
    eq(got.hourlyRate, 562.5, 'ставка при 160 часах');
    eq(got.unchanged, true, 'расчёт не меняет доходы');
  });

  check('шесть месяцев расширяют окно, но не достраивают его более ранней историей', async p => {
    const got = await p.evaluate(fixture => {
      DB.incomes = fixture;
      return _purchaseLaborRate(6, 160, new Date('2026-12-15T12:00:00'));
    }, laborFixture());
    eq(got.totalIncome, 210000, 'июнь входит в окно шести завершённых месяцев');
    eq(got.monthsUsed, 3, 'только три месяца окна содержат трудовой доход');
    eq(got.averageIncome, 70000, 'среднее не делится на пустые месяцы');
    eq(got.hourlyRate, 437.5, 'ставка пересчитана по окну');
  });

  check('пустая история и невалидные рабочие часы не дают ставку', async p => {
    const got = await p.evaluate(() => {
      DB.incomes = [{ id:'interest', date:'2026-11-01', source:'Вклад', amount:10000, tag:'Проценты' }];
      const empty = _purchaseLaborRate(6, 160, new Date('2026-12-15T12:00:00'));
      DB.incomes = [{ id:'salary', date:'2026-11-01', source:'Зарплата', amount:10000, tag:'Оплата труда' }];
      return {empty, invalid:[0, -1, 745, NaN].map(h => _purchaseLaborRate(6, h, new Date('2026-12-15T12:00:00')))};
    });
    eq(got.empty, null, 'нет трудового дохода — нет ставки');
    eq(got.invalid.every(v => v === null), true, '0, отрицательные, более 744 и NaN отклонены');
  });
});

suite(390, 'цена покупки — бюджет и прогноз', () => {
  check('дни бюджета делятся на cap, а не на left, с безопасными пустыми состояниями', async p => {
    const got = await p.evaluate(() => ({
      normal:_purchaseEnvelopeDays(9000, {cap:3000,left:-500}),
      missing:_purchaseEnvelopeDays(9000, null),
      zero:_purchaseEnvelopeDays(9000, {cap:0,left:0}),
      negative:_purchaseEnvelopeDays(9000, {cap:-10,left:-100}),
      invalid:_purchaseEnvelopeDays(0, {cap:3000,left:0}),
    }));
    eq(got.normal, 3, '9000 / 3000 = 3 независимо от left');
    eq(got.missing, null, 'нет конверта');
    eq(got.zero, null, 'нулевой cap');
    eq(got.negative, null, 'отрицательный cap');
    eq(got.invalid, null, 'неположительная сумма');
  });

  check('пустой extraExps сохраняет прогноз, разовая покупка не меняет pace и не пишет DB', async p => {
    const got = await p.evaluate(() => {
      const now = new Date(), y = now.getFullYear(), m = now.getMonth();
      const before = _monthForecast(y,m);
      const empty = _monthForecast(y,m,[]);
      const dbBefore = _canonJSON(DB), length = DB.expenses.length;
      const virtual = {id:'virtual-oneoff',cat:1,catId:DB.catIds[1],amount:1000,date:today(),comment:'',oneoff:true};
      const after = _monthForecast(y,m,[virtual]);
      return {
        same:_canonJSON(before) === _canonJSON(empty),
        delta:after.total - before.total,
        factDelta:after.fact - before.fact,
        paceSame:after.pace === before.pace,
        unchanged:dbBefore === _canonJSON(DB) && length === DB.expenses.length,
      };
    });
    eq(got.same, true, '[] не меняет существующий движок');
    eq(got.delta, 1000, 'разовая добавляет ровно свою сумму');
    eq(got.factDelta, 1000, 'разовая попала в факт виртуального вызова');
    eq(got.paceSame, true, 'разовая не меняет темп');
    eq(got.unchanged, true, 'DB и массив расходов не изменены');
  });

  check('обычная покупка меняет pace, обязательная меняет только факт и резерв', async p => {
    const got = await p.evaluate(() => {
      const now = new Date(), y = now.getFullYear(), m = now.getMonth();
      const dbBefore = _canonJSON(DB), length = DB.expenses.length;
      const base = _monthForecast(y,m);
      const ordinary = _monthForecast(y,m,[{id:'virtual-regular',cat:1,catId:DB.catIds[1],amount:1000,date:today(),comment:'',oneoff:null}]);
      const obligatory = _monthForecast(y,m,[{id:'virtual-obligatory',cat:0,catId:DB.catIds[0],amount:1000,date:today(),comment:'',oneoff:null}]);
      const remaining = base.daysInMonth - base.cD;
      return {
        regularFact:ordinary.fact-base.fact,
        regularPace:remaining > 0 ? ordinary.pace > base.pace : ordinary.pace === base.pace,
        regularDelta:ordinary.total-base.total,
        remaining,
        obligatoryFact:obligatory.fact-base.fact,
        obligatoryPace:obligatory.pace === base.pace,
        reserveSafe:obligatory.specRemain <= base.specRemain,
        unchanged:dbBefore === _canonJSON(DB) && length === DB.expenses.length,
      };
    });
    eq(got.regularFact, 1000, 'обычная попала в факт');
    eq(got.regularPace, true, 'обычная меняет pace только при оставшихся днях');
    eq(got.regularDelta > 1000, got.remaining > 0, 'при будущих днях эффект темпа превышает цену');
    eq(got.obligatoryFact, 1000, 'обязательная попала в факт');
    eq(got.obligatoryPace, true, 'обязательная не меняет pace');
    eq(got.reserveSafe, true, 'обязательная не увеличивает резерв');
    eq(got.unchanged, true, 'виртуальные записи не сохранились');
  });

  check('пустой месяц и объединённые метрики сохраняют независимые fallback-состояния', async p => {
    const got = await p.evaluate(() => {
      const now = new Date(), y = now.getFullYear(), m = now.getMonth();
      const originalEnvelope = _dayEnvelope;
      try {
        DB.expenses = [];
        DB.incomes = [];
        const dbBefore = _canonJSON(DB), length = DB.expenses.length;
        const virtual = {id:'virtual-empty',cat:1,catId:DB.catIds[1],amount:500,date:today(),comment:'',oneoff:true};
        const before = _monthForecast(y,m), after = _monthForecast(y,m,[virtual]);
        _dayEnvelope = () => null;
        const fallback = _purchasePriceMetrics({amount:500,cat:1,oneoff:true,workMonths:6,workHours:160});
        const invalidAmount = _purchasePriceMetrics({amount:0,cat:1,oneoff:false});
        const invalidCat = _purchasePriceMetrics({amount:500,cat:999,oneoff:false});
        return {before:before === null,after:after.total,fallback,invalidAmount,invalidCat,unchanged:dbBefore === _canonJSON(DB) && length === DB.expenses.length};
      } finally { _dayEnvelope = originalEnvelope; }
    });
    eq(got.before, true, 'без трат исходного прогноза нет');
    eq(got.after, 500, 'виртуальная разовая формирует прогноз пустого месяца');
    eq(got.fallback.labor, null, 'без дохода часы недоступны');
    eq(got.fallback.envelopeDays, null, 'без конверта дни недоступны');
    eq(got.fallback.forecastAfter, 500, 'прогноз продолжает работать');
    eq(got.fallback.forecastDelta, 500, 'дельта от пустого before');
    eq(got.invalidAmount, null, 'нулевая сумма отклонена');
    eq(got.invalidCat, null, 'неизвестная категория отклонена');
    eq(got.unchanged, true, 'весь DB и длина расходов не изменились, включая вызов метрик');
  });

  check('обязательная покупка в пустом месяце не мутирует DB и остаётся в виртуальном факте', async p => {
    const got = await p.evaluate(() => {
      DB.expenses = []; DB.incomes = [];
      const beforeDb = _canonJSON(DB), length = DB.expenses.length;
      const now = new Date(), y = now.getFullYear(), m = now.getMonth();
      const before = _monthForecast(y,m);
      const after = _monthForecast(y,m,[{id:'virtual-empty-obligatory',cat:0,catId:DB.catIds[0],amount:500,date:today(),comment:'',oneoff:null}]);
      return {before:before === null,fact:after.fact,total:after.total,unchanged:beforeDb === _canonJSON(DB) && length === DB.expenses.length};
    });
    eq(got.before, true, 'исходный пустой месяц не имеет прогноза');
    eq(got.fact, 500, 'обязательная виртуальная сумма попала в факт');
    eq(got.total, 500, 'без истории резерва итог равен виртуальной сумме');
    eq(got.unchanged, true, 'полный DB и массив расходов не изменились');
  });
});

suite(390, 'цена покупки — экран', () => {
  check('быстрый ввод предзаполняет оценку, не очищается и не меняет дату симуляции на прошлый день', async p => {
    const got = await p.evaluate(() => {
      showPage('day');
      currentDay = '2020-01-05'; renderDay();
      document.getElementById('qa-amount').value = '1 234,56';
      document.getElementById('qa-cat').value = DB.catIds[1];
      document.getElementById('qa-comment').value = 'Наушники';
      const originalForecast = _monthForecast, dates = [], count = DB.expenses.length;
      try {
        _monthForecast = function(y,m,extra){ (extra || []).forEach(e => dates.push(e.date)); return originalForecast(y,m,extra); };
        openPurchasePrice();
        return {
          amount:parseMoney(document.getElementById('pp-amount').value),
          cat:document.getElementById('pp-cat').value,
          name:document.getElementById('pp-name').value,
          quickAmount:document.getElementById('qa-amount').value,
          quickComment:document.getElementById('qa-comment').value,
          dates,
          expectedToday:today(),
          noFacts:count === DB.expenses.length,
        };
      } finally { _monthForecast = originalForecast; }
    });
    eq(got.amount, 1234.56, 'сумма быстрого ввода сохранена с копейками');
    eq(got.cat, '1', 'категория перенесена');
    eq(got.name, 'Наушники', 'комментарий стал названием');
    eq(got.quickAmount, '1 234,56', 'быстрая сумма не очищена');
    eq(got.quickComment, 'Наушники', 'быстрый комментарий не очищен');
    eq(got.dates.every(d => d === got.expectedToday), true, 'оценка всегда моделирует сегодня');
    eq(got.noFacts, true, 'фактические расходы не созданы');
  });

  check('вход из бюджета пустой и сохраняет пять пунктов навигации', async p => {
    const got = await p.evaluate(() => {
      showPage('budget'); openPurchasePrice();
      return {amount:document.getElementById('pp-amount').value,name:document.getElementById('pp-name').value,nav:[...document.querySelectorAll('nav.nav .nav-btn')].filter(b => b.offsetParent !== null).length};
    });
    eq(got.amount, '', 'сумма пустая');
    eq(got.name, '', 'название пустое');
    eq(got.nav, 5, 'нижняя навигация не изменилась');
  });

  check('live-результат и настройки 3/6/12 и часов переживают повторное открытие', async p => {
    const got = await p.evaluate(() => {
      const now = new Date();
      const labor = k => {
        const d = new Date(now.getFullYear(), now.getMonth()-k, 1);
        return monthKey(d.getFullYear(),d.getMonth())+'-05';
      };
      DB.incomes = [
        {id:'pp-labor-1',date:labor(1),source:'Зарплата',amount:100000,tag:'Оплата труда'},
        {id:'pp-labor-2',date:labor(2),source:'Зарплата',amount:80000,tag:'Оплата труда'},
      ];
      const highLimits = {}; DB.catIds.forEach(id => { highLimits[id] = 1000000; });
      DB.limits[monthKey(now.getFullYear(),now.getMonth())] = highLimits;
      localStorage.removeItem('purchasePriceIncomePeriod'); localStorage.removeItem('purchasePriceWorkHours');
      showPage('budget'); openPurchasePrice();
      document.getElementById('pp-amount').value = '15 000';
      document.getElementById('pp-cat').value = '1';
      renderPurchasePrice();
      const cap = _dayEnvelope().cap;
      const initial = {
        cards:document.querySelectorAll('#pp-result .pp-metric').length,
        labor:document.getElementById('pp-labor-value').textContent,
        days:document.getElementById('pp-envelope-value').textContent,
        expectedDays:(15000/cap).toLocaleString('ru-RU',{maximumFractionDigits:1}),
        forecast:document.getElementById('pp-forecast-value').textContent,
        period:uiGet('purchasePriceIncomePeriod',''),hours:uiGet('purchasePriceWorkHours',''),
      };
      setPurchasePricePeriod(3);
      const hours = document.getElementById('pp-work-hours'); hours.value = '120'; renderPurchasePrice();
      closeModal('modal-purchase-price'); openPurchasePrice();
      return {...initial,reopenPeriod:document.getElementById('pp-period-3').getAttribute('aria-pressed'),reopenHours:document.getElementById('pp-work-hours').value};
    });
    eq(got.cards, 3, 'три карточки последствий');
    eq(got.labor.includes('26,7'), true, '15000 / (90000/160) = 26,7 часа');
    eq(got.days.includes(got.expectedDays), true, `дни соответствуют cap: ожидалось ${got.expectedDays}, получено ${got.days}`);
    eq(got.forecast.includes('→'), true, 'прогноз показывает было → станет');
    eq(got.period, '6', 'период по умолчанию');
    eq(got.hours, '160', 'часы по умолчанию');
    eq(got.reopenPeriod, 'true', 'выбранные 3 месяца сохранены');
    eq(got.reopenHours, '120', 'рабочие часы сохранены');
  });

  check('fallback-состояния независимы, а вид траты следует обязательности категории', async p => {
    const got = await p.evaluate(() => {
      const originalEnvelope = _dayEnvelope;
      try {
        DB.incomes = []; _dayEnvelope = () => null;
        showPage('budget'); openPurchasePrice();
        document.getElementById('pp-amount').value = '500'; renderPurchasePrice();
        const fallback = {
          labor:document.getElementById('pp-labor-value').textContent,
          days:document.getElementById('pp-envelope-value').textContent,
          forecast:document.getElementById('pp-forecast-value').textContent,
        };
        document.getElementById('pp-cat').value = '0'; setPurchasePriceKind('');
        const obligatory = document.getElementById('pp-kind-normal').textContent;
        document.getElementById('pp-cat').value = '1'; setPurchasePriceKind(''); setPurchasePriceKind('1');
        return {...fallback,obligatory,ordinary:document.getElementById('pp-kind-normal').textContent,oneoff:document.getElementById('pp-kind-oneoff').getAttribute('aria-pressed')};
      } finally { _dayEnvelope = originalEnvelope; }
    });
    eq(got.labor.includes('Нет дохода'), true, 'объяснено отсутствие трудового дохода');
    eq(got.days.includes('недоступ'), true, 'объяснён недоступный конверт');
    eq(got.forecast.includes('→'), true, 'прогноз не заблокирован другими fallback');
    eq(got.obligatory, 'Обязательная', 'подпись обязательной категории');
    eq(got.ordinary, 'Обычная', 'подпись обычной категории');
    eq(got.oneoff, 'true', 'разовость выбрана');
  });

  check('результат экранирует HTML, скрывает деньги в privacy и не создаёт overflow', async p => {
    const got = await p.evaluate(() => {
      showPage('budget'); openPurchasePrice();
      document.getElementById('pp-name').value = '<img src=x onerror=alert(1)>';
      document.getElementById('pp-amount').value = '1000'; renderPurchasePrice();
      document.body.classList.add('privacy-mode');
      const amounts = [...document.querySelectorAll('#pp-result .prv')];
      return {
        images:document.querySelectorAll('#pp-result img').length,
        text:document.getElementById('pp-result').textContent.includes('<img'),
        amounts:amounts.length,
        hidden:amounts.every(el => getComputedStyle(el).color === 'rgba(0, 0, 0, 0)'),
        overflow:document.documentElement.scrollWidth > innerWidth,
      };
    });
    eq(got.images, 0, 'HTML не выполнен');
    eq(got.text, true, 'название выведено текстом');
    eq(got.amounts > 0, true, 'деньги используют .prv');
    eq(got.hidden, true, 'privacy скрывает суммы');
    eq(got.overflow, false, 'нет горизонтального переполнения');
  });
});

suite(1280, 'цена покупки — десктоп', () => {
  check('оценка открывается inspector-панелью и значок покупки доступен', async p => {
    const got = await p.evaluate(() => {
      showPage('budget'); openPurchasePrice();
      const overlay = document.getElementById('modal-purchase-price');
      const sheet = overlay.querySelector('.sheet').getBoundingClientRect();
      return {open:overlay.dataset.dt === 'insp',display:getComputedStyle(overlay).display,right:sheet.right,width:sheet.width,icon:!!document.querySelector('#ico-sprite #i-purchase'),overflow:document.documentElement.scrollWidth > innerWidth};
    });
    eq(got.open, true, 'режим data-dt=insp');
    eq(got.display, 'flex', 'оверлей виден');
    eq(Math.abs(got.right-1280) < 2 && got.width <= 400, true, 'панель у правого края');
    eq(got.icon, true, 'значок покупки в спрайте');
    eq(got.overflow, false, 'нет переполнения');
  });
});

suite(390, 'цена покупки — добавление расхода', () => {
  check('кнопка заполняет обычную форму сегодняшней датой и разовостью, отмена нейтральна', async p => {
    const got = await p.evaluate(() => {
      showPage('day'); currentDay = '2020-01-05'; renderDay();
      document.getElementById('qa-amount').value = '1 234,56'; document.getElementById('qa-cat').value = DB.catIds[1]; document.getElementById('qa-comment').value = 'Наушники';
      openPurchasePrice(); setPurchasePriceKind('1');
      const count = DB.expenses.length, expectedCat = DB.catIds[1];
      document.getElementById('pp-add-btn').click();
      const beforeCancel = {
        purchaseClosed:!document.getElementById('modal-purchase-price').classList.contains('open'),
        expenseOpen:document.getElementById('modal-expense').classList.contains('open'),
        amount:parseMoney(document.getElementById('exp-amount').value),
        catId:DB.catIds[Number(document.getElementById('exp-cat').value)],
        comment:document.getElementById('exp-comment').value,
        date:document.getElementById('exp-date').value,
        expectedToday:today(),
        oneoff:_selectedExpSpecial,
        count:DB.expenses.length,
      };
      [...document.querySelectorAll('#modal-expense .btn-row button')].find(b => b.textContent === 'Отмена').click();
      return {...beforeCancel,expectedCat,afterCancel:DB.expenses.length,quickAmount:document.getElementById('qa-amount').value,quickComment:document.getElementById('qa-comment').value};
    });
    eq(got.purchaseClosed, true, 'оценка закрыта');
    eq(got.expenseOpen, true, 'открыта обычная форма');
    eq(got.amount, 1234.56, 'копейки сохранены');
    eq(got.catId, got.expectedCat, 'catId сохранён');
    eq(got.comment, 'Наушники', 'название стало комментарием');
    eq(got.date, got.expectedToday, 'используется сегодня, не прошлый просматриваемый день');
    eq(got.oneoff, '1', 'разовость перенесена');
    eq(got.count, got.afterCancel, 'отмена не создала факт');
    eq(got.quickAmount, '1 234,56', 'быстрый ввод не изменён');
    eq(got.quickComment, 'Наушники', 'быстрый комментарий не изменён');
  });

  check('сохранение создаёт один независимый расход, повторная оценка не дублирует его', async p => {
    const got = await p.evaluate(() => {
      showPage('budget'); openPurchasePrice();
      document.getElementById('pp-name').value = 'Куртка'; document.getElementById('pp-amount').value = '1 234,56'; document.getElementById('pp-cat').value = '1';
      setPurchasePriceKind('1');
      const count = DB.expenses.length, expectedCat = DB.catIds[1];
      document.getElementById('pp-add-btn').click(); document.querySelector('#modal-expense .btn.primary').click();
      const rec = DB.expenses[DB.expenses.length-1];
      openPurchasePrice(); closeModal('modal-purchase-price');
      return {added:DB.expenses.length-count,rec,expectedCat,afterRepeat:DB.expenses.length-count};
    });
    eq(got.added, 1, 'ровно один расход');
    eq(got.rec.amount, 1234.56, 'сумма с копейками');
    eq(got.rec.catId, got.expectedCat, 'правильный catId');
    eq(got.rec.oneoff, true, 'разовая запись');
    eq(got.rec.planId, undefined, 'нет связи с календарным планом');
    eq(got.afterRepeat, 1, 'повторная оценка не создала дубль');
  });

  check('исчезнувшая категория не подменяется, старые prefill-вызовы сохраняют поведение', async p => {
    const got = await p.evaluate(async () => {
      showPage('budget'); openPurchasePrice();
      document.getElementById('pp-amount').value = '100'; document.getElementById('pp-cat').value = '1'; renderPurchasePrice();
      const orphan = DB.catIds[1];
      DB.categories.splice(1,1); DB.catIds.splice(1,1);
      const count = DB.expenses.length;
      document.getElementById('pp-add-btn').click();
      const select = document.getElementById('exp-cat');
      const missing = {value:select.value,unavailable:[...select.options].some(o => !o.value && o.textContent.includes('недоступна')),orphanKept:!DB.catIds.includes(orphan)};
      document.querySelector('#modal-expense .btn.primary').click();
      missing.noFact = DB.expenses.length === count;
      closeModal('modal-expense');
      openAddExpense(undefined,{catId:DB.catIds[0],amount:10,date:'2026-01-01',comment:'Календарь'});
      const calendarOrdinary = _selectedExpSpecial === '';
      closeModal('modal-expense'); openAddExpense(0); await new Promise(r => setTimeout(r,60));
      return {...missing,calendarOrdinary,categoryOrdinary:_selectedExpSpecial === '',category:document.getElementById('exp-cat').value};
    });
    eq(got.value, '', 'форма требует явный выбор');
    eq(got.unavailable, true, 'показана недоступная категория');
    eq(got.orphanKept, true, 'старый catId не подменён существующим');
    eq(got.noFact, true, 'сохранение с сиротой отклонено');
    eq(got.calendarOrdinary, true, 'календарный prefill остаётся обычным по умолчанию');
    eq(got.categoryOrdinary, true, 'добавление по категории остаётся обычным');
    eq(got.category, '0', 'старый позиционный prefill работает');
  });
});

suite(390, 'календарь — форма плана', () => {
  check('тип плана — ровный широкий переключатель с видимым активным состоянием', async p => {
    const got = await p.evaluate(() => {
      openCalendarPlanModal(); setCalendarPlanType('income');
      const wrap = document.getElementById('calendar-plan-type');
      const expense = document.getElementById('calendar-plan-type-expense');
      const income = document.getElementById('calendar-plan-type-income');
      const a = expense.getBoundingClientRect(), b = income.getBoundingClientRect();
      return {wide:wrap.classList.contains('spec-seg'),expenseOn:expense.classList.contains('on'),incomeOn:income.classList.contains('on'),incomePressed:income.getAttribute('aria-pressed'),widths:Math.abs(a.width-b.width)<2,height:b.height,overflow:document.documentElement.scrollWidth>innerWidth};
    });
    eq(got.wide, true, 'используется широкий spec-seg');
    eq(got.expenseOn, false, 'неактивный расход не подсвечен');
    eq(got.incomeOn, true, 'поступление визуально активно');
    eq(got.incomePressed, 'true', 'aria-pressed совпадает с подсветкой');
    eq(got.widths, true, 'половины переключателя равны');
    eq(got.height >= 36, true, 'удобная высота нажатия');
    eq(got.overflow, false, 'нет переполнения');
  });

  check('повторять до появляется только для серии и объясняет последнее событие', async p => {
    const got = await p.evaluate(() => {
      openCalendarPlanModal();
      const group = document.getElementById('calendar-plan-until-grp');
      const repeat = document.getElementById('calendar-plan-repeat');
      const initialHidden = getComputedStyle(group).display === 'none';
      repeat.value = 'monthly'; repeat.dispatchEvent(new Event('change',{bubbles:true}));
      const label = group.querySelector('label').textContent;
      const hint = group.querySelector('.kind-note').textContent;
      const monthlyVisible = getComputedStyle(group).display !== 'none';
      document.getElementById('calendar-plan-until').value = '2026-12-31';
      repeat.value = 'none'; repeat.dispatchEvent(new Event('change',{bubbles:true}));
      return {initialHidden,label,hint,monthlyVisible,noneHidden:getComputedStyle(group).display === 'none',cleared:document.getElementById('calendar-plan-until').value === ''};
    });
    eq(got.initialHidden, true, 'разовый план не показывает конец серии');
    eq(got.monthlyVisible, true, 'повторяющийся план показывает границу');
    eq(got.label, 'Повторять до', 'понятная подпись');
    eq(got.hint.includes('последним'), true, 'подсказка объясняет включённую последнюю дату');
    eq(got.noneHidden, true, 'возврат к разовому скрывает поле');
    eq(got.cleared, true, 'скрытая граница не сохраняется случайно');
  });
});

// ─── РАННЕР ─────────────────────────────────────────────────────────
const byWidth = new Map();
for (const s of SUITES) {
  current = { checks: [] };
  s.fn();
  byWidth.set(s, current.checks);
}

let failed = 0;
// Гигиена состояния: каждая сюита получает СВОЮ страницу. Раньше сюиты одной
// ширины делили одну и мутировали общее — активную вкладку, currentMonth,
// DB.expenses, теперь ещё и позицию прокрутки. Порядок объявления случайно
// совпадал с рабочим, и перестановка сюит молча покрасила бы проверки.
// Своя страница дешевле дисциплины «не забудь прибраться»: фикстура
// пересеивается через evaluateOnNewDocument, localStorage/sessionStorage,
// scrollY и активная вкладка стартуют с нуля. Внутри одной сюиты порядок
// по-прежнему значим — там чеки обязаны задавать нужную вкладку сами.
// Два прохода: набор данных задаётся при старте браузера, поэтому сюиты на
// FIXTURE и на демо-наборе не могут ехать в одном.
async function runPass(list, opts) {
  if (!list.length) return;
  await withPage(list.map(s => s.width), async (page, { width, index }) => {
    const s = list[index];
    for (const c of byWidth.get(s)) {
      try {
        await c.fn(page);
        results.push(['ok', width, s.title, c.name, '']);
      } catch (e) {
        failed++;
        results.push(['FAIL', width, s.title, c.name, e.message]);
      }
    }
  }, opts);
}
await runPass(SUITES.filter(s => !s.demo), {});
await runPass(SUITES.filter(s => s.demo), { demo: true });

for (const [st, w, t, n, msg] of results) {
  const mark = st === 'ok' ? '  ok  ' : ' FAIL ';
  console.log(`${mark} ${String(w).padStart(4)}  ${t} · ${n}${msg ? '\n        ' + msg : ''}`);
}
console.log(`\n${results.length - failed} из ${results.length} прошло`);
process.exit(failed ? 1 : 0);
