// ===== TELEGRAM BOT — необязательный модуль Code.gs =====
// Для бота оба файла находятся в одном Apps Script-проекте и глобальном контексте.

function _telegramSafeError(err) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  let text = String(err && err.message || err || '');
  if (token) text = text.split(token).join('[redacted]');
  return text.replace(/(https:\/\/api\.telegram\.org\/bot)[^\/\s]+/g, '$1[redacted]');
}

function _telegramApi(method, payload) {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  let response;
  try {
    response = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
  } catch(err) {
    throw new Error(_telegramSafeError(err));
  }
  const result = JSON.parse(response.getContentText());
  if (!result || result.ok !== true) {
    throw new Error('Telegram API ' + method + ': ' + _telegramSafeError(result && result.description || 'ok:false'));
  }
  return result;
}

function deleteTelegramWebhook() {
  _telegramApi('deleteWebhook', {});
}

function disableTelegram() {
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    const handler = trigger.getHandlerFunction();
    if (handler === 'pollTelegramUpdates' || handler === 'sendTelegramNotifications') ScriptApp.deleteTrigger(trigger);
  });
  deleteTelegramWebhook();
}

function setupTelegramPolling() {
  deleteTelegramWebhook();
  const handlers = ScriptApp.getProjectTriggers().map(function(trigger) { return trigger.getHandlerFunction(); });
  if (handlers.indexOf('pollTelegramUpdates') < 0) ScriptApp.newTrigger('pollTelegramUpdates').timeBased().everyMinutes(1).create();
  if (handlers.indexOf('sendTelegramNotifications') < 0) ScriptApp.newTrigger('sendTelegramNotifications').timeBased().everyHours(1).create();
}

function pollTelegramUpdates() {
  const props = PropertiesService.getScriptProperties();
  const offset = Number(props.getProperty('TELEGRAM_UPDATE_OFFSET') || 0);
  const updates = _telegramApi('getUpdates', {
    offset: offset,
    timeout: 0,
    allowed_updates: ['message', 'callback_query'],
  }).result || [];
  updates.forEach(function(update) {
    if (update.message) {
      if (_telegramAllowed(update.message.from, update.message.chat)) _telegramHandleMessage(update.message);
    } else if (update.callback_query) {
      const query = update.callback_query;
      if (_telegramAllowed(query.from, query.message && query.message.chat)) {
        if (String(query.data || '').startsWith('pick:')) _telegramPick(query);
        else _telegramUndo(query);
      }
    }
    props.setProperty('TELEGRAM_UPDATE_OFFSET', String(update.update_id + 1));
  });
}

function _telegramCalDateStr(date) {
  return date.getUTCFullYear() + '-' + String(date.getUTCMonth() + 1).padStart(2, '0') + '-' + String(date.getUTCDate()).padStart(2, '0');
}

function _telegramCalDate(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return _telegramCalDateStr(date) === dateStr ? date : null;
}

function _telegramCalAddDays(dateStr, days) {
  const date = _telegramCalDate(dateStr);
  if (!date) return '';
  date.setUTCDate(date.getUTCDate() + days);
  return _telegramCalDateStr(date);
}

function _telegramCalDiff(from, to) {
  const start = _telegramCalDate(from), end = _telegramCalDate(to);
  return start && end ? Math.round((end - start) / 86400000) : null;
}

function _telegramCalMatchesDate(series, dateStr) {
  if (!series) return false;
  const start = _telegramCalDate(series.startDate), target = _telegramCalDate(dateStr);
  if (!start || !target || dateStr < series.startDate || (series.until && dateStr > series.until)) return false;
  const repeat = series.repeat || 'none';
  if (repeat === 'none') return dateStr === series.startDate;
  if (repeat === 'weekly') return Math.round((target - start) / 86400000) % 7 === 0;
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate();
  if (repeat === 'monthly') return target.getUTCDate() === Math.min(start.getUTCDate(), lastDay);
  if (repeat === 'yearly') return target.getUTCMonth() === start.getUTCMonth() && target.getUTCDate() === Math.min(start.getUTCDate(), lastDay);
  return false;
}

function _telegramCalendarFact(occurrence, db) {
  if (!occurrence || !occurrence.factId) return null;
  const list = occurrence.type === 'income' ? (db.incomes || []) : (db.expenses || []);
  return list.find(function(item) { return item && item.id === occurrence.factId && !item._deleted; }) || null;
}

function _telegramCalendarOccurrences(db, y, m) {
  const out = [];
  const fields = ['amount', 'title', 'comment', 'catId', 'tag'];
  const apply = function(occ, src, includeDate) {
    if (!src || typeof src !== 'object') return;
    fields.forEach(function(key) { if (Object.prototype.hasOwnProperty.call(src, key)) occ[key] = src[key]; });
    if (includeDate && Object.prototype.hasOwnProperty.call(src, 'date')) occ.date = src.date;
  };
  const make = function(plan, originDate, rawEx) {
    const ex = rawEx && typeof rawEx === 'object' ? rawEx : {};
    const occ = {
      key: plan.id + ':' + originDate,
      planId: plan.id,
      originDate: originDate,
      date: ex.date || originDate,
      type: plan.type,
      title: plan.title || '',
      amount: plan.amount,
      catId: plan.catId || '',
      tag: plan.tag || '',
      comment: plan.comment || '',
      factId: ex.factId || null,
      confirmed: false,
    };
    apply(occ, ex, false);
    occ.confirmed = !!_telegramCalendarFact(occ, db);
    if (occ.confirmed && ex.snapshot && typeof ex.snapshot === 'object' && !Array.isArray(ex.snapshot)) apply(occ, ex.snapshot, true);
    return occ;
  };
  const month = y + '-' + String(m + 1).padStart(2, '0');
  const days = new Date(Date.UTC(y, m + 1, 0, 12)).getUTCDate();
  const plans = Array.isArray(db.plannedEvents) ? db.plannedEvents : [];
  plans.forEach(function(plan) {
    if (!plan || plan._deleted || !_telegramCalDate(plan.startDate)) return;
    const exceptions = plan.exceptions && typeof plan.exceptions === 'object' && !Array.isArray(plan.exceptions) ? plan.exceptions : {};
    for (let day = 1; day <= days; day++) {
      const date = month + '-' + String(day).padStart(2, '0');
      if (!_telegramCalMatchesDate(plan, date)) continue;
      const ex = exceptions[date] || {};
      if (ex.skip || (ex.date && ex.date !== date)) continue;
      out.push(make(plan, date, ex));
    }
    Object.keys(exceptions).forEach(function(originDate) {
      const ex = exceptions[originDate];
      if (!ex || ex.skip || !ex.date || ex.date === originDate || !_telegramCalDate(originDate)) return;
      const moved = _telegramCalDate(ex.date);
      if (!moved || _telegramCalDateStr(moved).slice(0, 7) !== month) return;
      if (!_telegramCalMatchesDate(plan, originDate)) {
        const snapshot = ex.snapshot && typeof ex.snapshot === 'object' && !Array.isArray(ex.snapshot) ? ex.snapshot : null;
        const effectiveDate = snapshot && _telegramCalDate(snapshot.date) ? snapshot.date : ex.date;
        const confirmedBeforeUntil = plan.until && originDate > plan.until && effectiveDate <= plan.until && _telegramCalendarFact({ type:plan.type, factId:ex.factId }, db);
        if (!confirmedBeforeUntil) return;
      }
      out.push(make(plan, originDate, ex));
    });
  });
  return out.sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
}

function _telegramFmtMoney(value) {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  const parts = rounded.toFixed(2).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return parts.join(',') + ' ₽';
}

function _telegramFmtDate(dateStr) {
  const parts = String(dateStr || '').split('-');
  return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : String(dateStr || '');
}

function _telegramDatedCandidate(base, dayKey) {
  if (base.date !== dayKey) return null;
  return {
    key: base.key + ':due',
    type: base.type,
    text: (base.title || 'Событие') + ' — ' + _telegramFmtMoney(base.amount) + '\nСегодня: ' + _telegramFmtDate(base.date),
    cooldownDays: 0,
  };
}

function _telegramPlanMatchKey(name, amount, catId) {
  const label = String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const cents = Math.round(Number(amount) * 100);
  return label && Number.isFinite(cents) && cents > 0 ? JSON.stringify([label, cents, catId]) : null;
}

function _telegramMatchedPlans(db, dayKey, occurrences, type) {
  if (!occurrences.length) return [];
  const isIncome = type === 'income';
  const linked = new Set();
  (db.plannedEvents || []).forEach(function(plan) {
    if (!plan || plan._deleted || plan.type !== type) return;
    Object.values(plan.exceptions || {}).forEach(function(ex) {
      if (ex && ex.factId) linked.add(ex.factId);
    });
  });
  const facts = new Map();
  const records = db[isIncome ? 'incomes' : 'expenses'];
  (Array.isArray(records) ? records : []).forEach(function(fact) {
    if (!fact || !fact.id || fact._deleted || fact.date !== dayKey || linked.has(fact.id)) return;
    const catId = isIncome ? '' : fact.catId || (db.catIds || [])[fact.cat];
    if (!isIncome && !catId) return;
    const key = _telegramPlanMatchKey(isIncome ? fact.source : fact.comment, fact.amount, catId);
    if (key) facts.set(key, (facts.get(key) || 0) + 1);
  });
  const plans = new Map();
  occurrences.forEach(function(occ) {
    if (occ.type !== type || (!isIncome && !occ.catId)) return;
    const key = _telegramPlanMatchKey(occ.title, occ.amount, isIncome ? '' : occ.catId);
    if (key) plans.set(key, [...(plans.get(key) || []), occ.key]);
  });
  const matched = [];
  plans.forEach(function(keys, key) {
    if (keys.length === 1 && facts.get(key) === 1) matched.push(keys[0]);
  });
  return matched;
}

function _telegramDepDays(from, to) {
  const days = _telegramCalDiff(from, to);
  return days === null ? 0 : Math.max(0, days);
}

function _telegramDepAccrualDates(deposit) {
  if (!_telegramCalDate(deposit.openDate) || !_telegramCalDate(deposit.endDate) || deposit.endDate < deposit.openDate) return [];
  const dates = [];
  const parts = deposit.openDate.split('-').map(Number);
  let y = parts[0], m = parts[1];
  const openDay = parts[2];
  for (;;) {
    m++;
    if (m > 12) { m = 1; y++; }
    const last = new Date(Date.UTC(y, m, 0, 12)).getUTCDate();
    const date = y + '-' + String(m).padStart(2, '0') + '-' + String(Math.min(openDay, last)).padStart(2, '0');
    if (date >= deposit.endDate) break;
    dates.push(date);
  }
  dates.push(deposit.endDate);
  return dates;
}

function _telegramDepAccrualRows(deposit, uptoStr, rate) {
  const r = (Number(rate) || 0) / 100;
  const stop = uptoStr < deposit.endDate ? uptoStr : deposit.endDate;
  const contributions = (deposit.contributions || []).filter(function(c) { return c && _telegramCalDate(c.date) && c.date <= stop; });
  const rows = [];
  let body = Number(deposit.amount) || 0, previous = deposit.openDate, index = 0;
  _telegramDepAccrualDates(deposit).forEach(function(accrualDate) {
    if (accrualDate > stop) return;
    let interest = 0, segmentStart = previous, currentBody = body;
    while (index < contributions.length && contributions[index].date <= accrualDate) {
      interest += currentBody * r * _telegramDepDays(segmentStart, contributions[index].date) / 365;
      currentBody += Number(contributions[index].amount) || 0;
      segmentStart = contributions[index].date;
      index++;
    }
    interest += currentBody * r * _telegramDepDays(segmentStart, accrualDate) / 365;
    const override = deposit.accruals ? deposit.accruals[accrualDate] : undefined;
    if (override != null) interest = Number(override) || 0;
    rows.push({ date:accrualDate, interest:interest, override:override != null });
    body = currentBody + interest;
    previous = accrualDate;
  });
  while (index < contributions.length) { body += Number(contributions[index].amount) || 0; index++; }
  return { rows:rows, value:body };
}

function _telegramDepositValueAt(deposit, dateStr) {
  if (!deposit || !_telegramCalDate(dateStr) || !_telegramCalDate(deposit.openDate) || !_telegramCalDate(deposit.endDate)) return 0;
  if (deposit.finalAmount && dateStr >= deposit.endDate) return Math.round(deposit.finalAmount);
  const stop = dateStr < deposit.endDate ? dateStr : deposit.endDate;
  const rate = (Number(deposit.rate) || 0) / 100;
  const contributions = (deposit.contributions || []).filter(function(c) { return c && _telegramCalDate(c.date) && c.date <= stop; });
  if (deposit.capitalization === 'end') {
    if (dateStr < deposit.endDate) return Math.round((Number(deposit.amount) || 0) + contributions.reduce(function(sum, c) { return sum + (Number(c.amount) || 0); }, 0));
    const value = (Number(deposit.amount) || 0) * (1 + rate * _telegramDepDays(deposit.openDate, deposit.endDate) / 365) +
      contributions.reduce(function(sum, c) { return sum + (Number(c.amount) || 0) * (1 + rate * _telegramDepDays(c.date, deposit.endDate) / 365); }, 0);
    return Math.round(value);
  }
  return Math.round(_telegramDepAccrualRows(deposit, dateStr, deposit.rate).value);
}

function _telegramDatedCandidates(db, dayKey) {
  const date = _telegramCalDate(dayKey);
  if (!date) return [];
  const occurrences = _telegramCalendarOccurrences(db, date.getUTCFullYear(), date.getUTCMonth())
    .filter(function(occ) { return !occ.confirmed && occ.date === dayKey; });
  const matched = new Set([
    ..._telegramMatchedPlans(db, dayKey, occurrences, 'income'),
    ..._telegramMatchedPlans(db, dayKey, occurrences, 'expense'),
  ]);
  const seen = new Set();
  const out = [];
  const add = function(base) {
    const candidate = _telegramDatedCandidate(base, dayKey);
    if (candidate) out.push(candidate);
  };
  occurrences.forEach(function(occ) {
    if (matched.has(occ.key) || seen.has(occ.key)) return;
    seen.add(occ.key);
    add({
      key: 'plan:' + occ.planId + ':' + occ.originDate,
      type: occ.type === 'income' ? 'plannedIncomes' : 'plannedExpenses',
      title: occ.title,
      amount: occ.amount,
      date: occ.date,
    });
  });
  (db.deposits || []).forEach(function(deposit) {
    if (!deposit || deposit._deleted || deposit.closedAt || deposit.endDate !== dayKey || !_telegramCalDate(deposit.openDate) || deposit.openDate > deposit.endDate) return;
    add({
      key: 'deposit:' + deposit.id + ':' + deposit.endDate,
      type: 'deposits',
      title: 'Вклад ' + (deposit.name || ''),
      amount: _telegramDepositValueAt(deposit, deposit.endDate),
      date: deposit.endDate,
    });
  });
  (db.credits || []).forEach(function(credit) {
    if (!credit || credit._deleted) return;
    if (credit.kind === 'grace' && _telegramCalDate(credit.graceEnd)) {
      add({ key:'grace:' + credit.id + ':' + credit.graceEnd, type:'grace', title:'Грейс ' + (credit.bank || ''), amount:credit.payoffAmount, date:credit.graceEnd });
    } else if (credit.kind === 'split') {
      (credit.payments || []).forEach(function(payment, index) {
        if (!payment || payment.paid || !_telegramCalDate(payment.date)) return;
        add({ key:'split:' + credit.id + ':' + index + ':' + payment.date, type:'splits', title:'Сплит ' + (credit.name || ''), amount:payment.amount, date:payment.date });
      });
    }
  });
  return out;
}

function _telegramInvValueAt(investment, dateStr) {
  const dates = Object.keys(investment.snapshots || {}).sort();
  const past = dates.filter(function(date) { return date <= dateStr; });
  if (!past.length) return 0;
  const base = past[past.length - 1];
  const included = investment.snapshotContribs && investment.snapshotContribs[base];
  const later = (investment.contributions || []).filter(function(c) {
    return c && !c._deleted && _telegramCalDate(c.date) && c.date <= dateStr &&
      (c.date > base || (c.date === base && Array.isArray(included) && included.indexOf(c.id) < 0));
  }).reduce(function(sum, c) { return sum + (Number(c.amount) || 0); }, 0);
  return Math.round(((Number(investment.snapshots[base]) || 0) + later) * 100) / 100;
}

function _telegramInvIsArchived(investment, dayKey) {
  if (investment._deleted) return false;
  const hasSnapshot = Object.keys(investment.snapshots || {}).some(function(date) { return date <= dayKey; });
  return hasSnapshot && _telegramInvValueAt(investment, dayKey) === 0;
}

function _telegramActivityCandidates(db, dayKey, slot) {
  if (slot !== 'morning' || !_telegramCalDate(dayKey)) return [];
  const out = [];
  const day = Number(dayKey.slice(-2));
  const hasSnapshot = (db.assets || []).some(function(asset) { return asset && !asset._deleted && asset.date === dayKey; });
  if ((day === 1 || day === 16) && !hasSnapshot) {
    out.push({ key:'assets:' + dayKey, type:'assets', text:'Обновите остатки по счетам за ' + _telegramFmtDate(dayKey), cooldownDays:0 });
  }
  (db.investments || []).forEach(function(investment) {
    if (!investment || investment._deleted || !investment.snapshots || typeof investment.snapshots !== 'object') return;
    const dates = Object.keys(investment.snapshots).filter(_telegramCalDate).sort();
    if (!dates.length || _telegramInvIsArchived(investment, dayKey)) return;
    const last = dates[dates.length - 1];
    const age = _telegramCalDiff(last, dayKey);
    if (age <= 30) return;
    out.push({
      key:'investment:' + investment.id + ':' + last,
      type:'investments',
      text:'Обновите стоимость ' + (investment.name || 'инвестсчёта') + '. Последний снимок: ' + _telegramFmtDate(last),
      cooldownDays:7,
    });
  });
  return out;
}

function _telegramFactTotals(db, from, to) {
  const totals = { expenses:0, expenseCount:0, incomes:0, incomeCount:0 };
  (db.expenses || []).forEach(function(expense) {
    if (!expense || expense._deleted || !_telegramCalDate(expense.date) || expense.date < from || expense.date > to) return;
    totals.expenses += Number(expense.amount) || 0;
    totals.expenseCount++;
  });
  (db.incomes || []).forEach(function(income) {
    if (!income || income._deleted || !_telegramCalDate(income.date) || income.date < from || income.date > to) return;
    totals.incomes += Number(income.amount) || 0;
    totals.incomeCount++;
  });
  totals.balance = totals.incomes - totals.expenses;
  return totals;
}

function _telegramFmtSignedMoney(value) {
  return (value > 0 ? '+' : '') + _telegramFmtMoney(value);
}

// Общий расчёт клиента и Telegram.gs. Идентичность проверяет gs-check.
function financialInsights(db, date, oneoff, oblig, limits){
  const cfg=db.insightPrefs||{}, types=cfg.types||{}, ids=db.catIds||[], out=[];
  const factor=cfg.sensitivity==='high'?0.5:cfg.sensitivity==='low'?1.5:1;
  const [y,m,d]=date.split('-').map(Number), month=date.slice(0,7);
  const days=new Date(Date.UTC(y,m,0)).getUTCDate();
  const buckets=new Map();
  for(let i=0;i<=6;i++){
    const end=new Date(Date.UTC(y,m-i,0));
    if(end.getUTCDate()>=d) buckets.set(end.toISOString().slice(0,7),{exp:[],inc:[],all:[]});
  }
  for(const kind of ['expenses','incomes']){
    for(const e of db[kind]||[]){
      if(!e || e._deleted || !(e.amount>0) || !Number.isFinite(+e.amount) || !/^\d{4}-\d\d-\d\d$/.test(e.date) || e.date>date) continue;
      const b=buckets.get(e.date.slice(0,7)), day=+e.date.slice(-2);
      if(!b || !day || day>d) continue;
      const cat=e.catId?ids.indexOf(e.catId):e.cat;
      const row={date:e.date,v:Math.round(e.amount*100),cat,name:String(kind==='expenses'?
        e.comment|| (db.categories||[])[cat] || 'Расход':e.source||'Доход').slice(0,90)};
      if(kind==='incomes'){ b.inc.push(row); continue; }
      const resolved={...e,cat};
      row.once=oneoff(resolved);
      row.fixed=oblig(resolved);
      b.all.push(row);
      if(!row.once) b.exp.push(row);
    }
  }
  const [now,...past]=Array.from(buckets.values());
  const sum=rows=>rows.reduce((s,r)=>s+r.v,0);
  const mean=values=>values.reduce((s,v)=>s+v,0)/values.length;
  const significant=(a,b)=>b>0 && Math.abs(a-b)>=100000*factor && Math.abs(a-b)>=b*0.2*factor;
  const top=rows=>rows.slice().sort((a,b)=>b.v-a.v).slice(0,5).map(r=>[r.date,r.name,r.v]);
  const history=past.filter(b=>b.exp.length);
  const incomeHistory=past.filter(b=>b.inc.length);
  const both=history.filter(b=>b.inc.length);
  // Суммы в копейках, доли и темпы в процентах. Для истории сохраняем только срез.
  function add(type,id,title,a,b,rows,months,impact,opts={}){
    const key=type+'/'+id;
    if(types[type]===false || (cfg.hidden||{})[key]>=date || !Number.isFinite(a+b+impact)) return;
    const important=!!opts.urgent || impact>=500000;
    out.push({type,key,date,title,a,b,months,important,score:impact*(opts.urgent?3:1),
      rows:top(rows),...opts});
  }
  const total=sum(now.exp), inc=sum(now.inc);
  const baseline=history.length>=3?mean(history.map(b=>sum(b.exp))):0;
  const changes=[];
  for(const [cat,id] of ids.entries()){
    if(!id) continue;
    const name=String((db.categories||[])[cat]||'Категория').slice(0,80);
    const select=rows=>rows.filter(r=>r.cat===cat);
    const rows=select(now.exp), a=sum(rows);
    const values=history.map(b=>sum(select(b.exp)));
    if(total && values.filter(Boolean).length>=3){
      const b=mean(values);
      if(significant(a,b)){
        add(a>b?'rise':'fall',id,name+(a>b?' · расходы выросли':' · расходы снизились'),a,b,rows,values.length,Math.abs(a-b),
          {prior:top(history.flatMap(h=>select(h.exp)))});
      }
      if(a>b) changes.push({name,delta:a-b,rows});
    }
    const all=select(now.all), spent=sum(all), limit=Math.round((limits[cat]||0)*100);
    if(limit>0 && spent>0 && (spent>limit || (d<days && spent>=limit*0.8 && spent*days>limit*d))){
      add('limit',id,name+(spent>limit?' · лимит превышен':' · риск превышения лимита'),
        spent,limit,all,0,Math.max(spent-limit,spent*(days-d)/days,1),{urgent:true,
          daily:spent<=limit && d<days?Math.floor((limit-spent)/(days-d+1)):null});
    }
  }
  if(total>baseline && significant(total,baseline) && changes.length){
    const leaders=changes.sort((a,b)=>b.delta-a.delta).slice(0,3);
    add('drivers','','Что увеличило расходы · '+leaders.map(c=>c.name).join(', '),total,baseline,
      leaders.flatMap(c=>c.rows),history.length,total-baseline,{drivers:leaders.map(c=>[c.name,c.delta])});
  }
  function compare(type,label,rows,groups,metric=sum){
    if(!rows.length || groups.length<3) return;
    const vals=groups.map(metric);
    if(vals.filter(v=>v>0).length<3) return;
    const a=metric(rows), b=mean(vals);
    const impact=Math.abs(a-b)*(type==='check'?rows.length:1);
    if(type==='fixed' && a<=b) return;
    if(impact>=100000*factor && Math.abs(a-b)>=b*0.2*factor)
      add(type,'',label+(a>b?' выросли':' снизились'),a,b,rows,groups.length,impact,{prior:top(groups.flat())});
  }
  const fixed=r=>r.fixed, small=r=>r.v<=50000;
  compare('fixed','Обязательные расходы',now.exp.filter(fixed),history.map(h=>h.exp.filter(fixed)));
  compare('small','Траты до 500 ₽',now.exp.filter(small),history.map(h=>h.exp.filter(small)));
  if(now.exp.length>=3) compare('check','Расходы на одну покупку',now.exp,
    history.filter(h=>h.exp.length>=3).map(h=>h.exp),rows=>sum(rows)/rows.length);
  compare('income','Доходы',now.inc,incomeHistory.map(h=>h.inc));
  if(total && inc && both.length>=3){
    const e=mean(both.map(h=>sum(h.exp))), i=mean(both.map(h=>sum(h.inc)));
    const er=100*(total/e-1), ir=100*(inc/i-1);
    const extra=total-inc*e/i;
    const parts={percent:true,incomes:top(now.inc),amounts:[total,e,inc,i]};
    if(er>0 && er-ir>=10*factor && extra>=100000*factor)
      add('pace','','Расходы растут быстрее доходов',er,ir,now.exp,both.length,extra,{...parts,urgent:true});
    const a=100*(1-total/inc), b=100*(1-e/i);
    if(Math.abs(a-b)>=5*factor && Math.abs(extra)>=100000*factor)
      add('share','','Доля сохранённого дохода '+(a>b?'выросла':'снизилась'),a,b,now.exp,both.length,Math.abs(extra),parts);
  }
  // Сопоставляем с крупнейшими обычными покупками категории за прошлые периоды.
  // Иначе регулярная аренда каждую неделю оказывается «нетипичной».
  if(history.length>=3){
    const checks=history.flatMap(h=>h.exp);
    const typical=new Map();
    for(const cat of new Set(checks.map(r=>r.cat))){
      const peaks=history.map(h=>h.exp.filter(r=>r.cat===cat).reduce((a,r)=>!a||a.v<r.v?r:a,null)).filter(Boolean);
      if(peaks.length>=3) typical.set(cat,peaks);
    }
    for(const once of [true,false]){
      for(const r of now.all.filter(r=>r.once===once).sort((a,b)=>b.v-a.v)){
        const samples=typical.get(r.cat);
        if(!samples && (!once || r.fixed)) continue;
        const base=samples||checks, usual=sum(base)/base.length;
        if(!usual || r.v<usual*(1+3*factor) || r.v-usual<100000*factor) continue;
        add('large',once?'once':'regular',once?'Крупная разовая покупка':'Нетипично крупная покупка',
          r.v,usual,[r],samples?samples.length:history.length,r.v-usual,{prior:top(base),peaks:!!samples});
        break;
      }
    }
  }
  if(baseline && d>=14 && total){
    const weekdays=Array.from({length:7},()=>({count:0,rows:[]}));
    for(let n=1;n<=d;n++) weekdays[new Date(Date.UTC(y,m-1,n)).getUTCDay()].count++;
    for(const r of now.exp) weekdays[new Date(r.date+'T00:00:00Z').getUTCDay()].rows.push(r);
    const ranked=weekdays.map(({count,rows},day)=>({day,rows,avg:sum(rows)/count})).sort((a,b)=>b.avg-a.avg);
    const w=ranked[0], base=baseline/d;
    if(new Set(w.rows.map(r=>r.date)).size>=2 && w.avg>ranked[1].avg && w.avg>base && significant(w.avg,base))
      add('weekday','', 'Самый затратный день · '+['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'][w.day],
        w.avg,base,w.rows,history.length,w.avg-base);
  }
  return out.sort((a,b)=>b.score-a.score);
}

function _telegramInsights(db,date){
  const maps=db.limits||{}, key=Object.keys(maps).filter(k=>k<=date.slice(0,7)).sort().pop();
  const map=maps[key]||{};
  const limits=Array.isArray(map)?map:(db.catIds||[]).map(id=>map[id]||0);
  return financialInsights(db,date,e=>_telegramIsOneoff(db,e),e=>_telegramIsOblig(db,e),limits);
}

function _telegramInsightText(db,date){
  const rows=_telegramInsights(db,date).slice(0,3);
  if(!rows.length) return '';
  return '\n\nНаблюдения за месяц\n'+rows.map(r=>{
    const fmt=v=>r.percent?v.toFixed(2).replace('.',',')+'%':_telegramFmtMoney(v/100);
    const comparison=r.type==='pace'?'расходы '+fmt(r.a)+', доходы '+fmt(r.b):
      fmt(r.a)+(r.type==='limit'?' из ':' вместо ')+fmt(r.b);
    return '• '+r.title.replace(/[\r\n]/g,' ')+' — '+comparison;
  }).join('\n');
}

function _telegramSummaryCandidates(db, dayKey, slot) {
  if (slot !== 'evening' || !_telegramCalDate(dayKey)) return [];
  const out = [];
  const daily = _telegramFactTotals(db, dayKey, dayKey);
  if (!daily.expenseCount) {
    out.push({ key:'missed:' + dayKey, type:'missedExpenses', text:'Сегодня нет расходов. Если они были — не забудьте внести.', cooldownDays:0 });
  }
  out.push({
    key:'daily:' + dayKey,
    type:'dailySummary',
    text:'Сводка за ' + _telegramFmtDate(dayKey) +
      '\nРасходы: ' + daily.expenseCount + ' · ' + _telegramFmtMoney(daily.expenses) +
      '\nДоходы: ' + daily.incomeCount + ' · ' + _telegramFmtMoney(daily.incomes) +
      '\nБаланс: ' + _telegramFmtSignedMoney(daily.balance),
    cooldownDays:0,
  });
  const date = _telegramCalDate(dayKey);
  if (date.getUTCDay() === 0) {
    const from = _telegramCalAddDays(dayKey, -6);
    const weekly = _telegramFactTotals(db, from, dayKey);
    const categories = Object.create(null);
    (db.expenses || []).forEach(function(expense) {
      if (!expense || expense._deleted || !_telegramCalDate(expense.date) || expense.date < from || expense.date > dayKey) return;
      const index = expense.catId ? (db.catIds || []).indexOf(expense.catId) : Number(expense.cat);
      const name = (db.categories || [])[index] || 'Без категории';
      if (!categories[name]) categories[name] = 0;
      categories[name] += Number(expense.amount) || 0;
    });
    const top = Object.keys(categories).map(function(name) { return { name:name, amount:categories[name] }; })
      .sort(function(a, b) { return b.amount - a.amount || a.name.localeCompare(b.name, 'ru'); }).slice(0, 3);
    out.push({
      key:'weekly:' + dayKey,
      type:'weeklySummary',
      text:'Сводка недели ' + _telegramFmtDate(from) + ' — ' + _telegramFmtDate(dayKey) +
        '\nРасходы: ' + weekly.expenseCount + ' · ' + _telegramFmtMoney(weekly.expenses) +
        '\nДоходы: ' + weekly.incomeCount + ' · ' + _telegramFmtMoney(weekly.incomes) +
        '\nБаланс: ' + _telegramFmtSignedMoney(weekly.balance) +
        (top.length ? '\n' + top.map(function(item) { return item.name + ': ' + _telegramFmtMoney(item.amount); }).join('\n') : '') +
        _telegramInsightText(db,dayKey),
      cooldownDays:0,
    });
  }
  return out;
}

function _telegramNotificationCandidates(db, dayKey, slot) {
  const out = slot === 'morning' ? _telegramDatedCandidates(db, dayKey) : [];
  return out.concat(_telegramActivityCandidates(db, dayKey, slot), _telegramSummaryCandidates(db, dayKey, slot));
}

function _telegramMonthExpenses(db, y, m) {
  const key = y + '-' + String(m + 1).padStart(2, '0');
  return (db.expenses || []).filter(function(e) { return e && !e._deleted && _telegramCalDate(e.date) && e.date.slice(0, 7) === key; });
}

function _telegramIsObligCat(db, ci) {
  const id = (db.catIds || [])[ci];
  return !!(id && db.catOblig && db.catOblig[id]);
}

function _telegramIsOneoff(db, e) {
  return !!e.oneoff || (!!e.special && !_telegramIsObligCat(db, e.cat));
}

function _telegramIsOblig(db, e) {
  return _telegramIsObligCat(db, e.cat) && !_telegramIsOneoff(db, e);
}

function _telegramIsSpec(db, e) {
  return _telegramIsOneoff(db, e) || _telegramIsObligCat(db, e.cat);
}

function _telegramSpecialCatStats(db, exps) {
  const map = {};
  exps.forEach(function(e) {
    if (!_telegramIsOblig(db, e)) return;
    if (!map[e.cat]) map[e.cat] = { sum:0, topDay:0, topAmt:-1 };
    map[e.cat].sum += Number(e.amount) || 0;
    if ((Number(e.amount) || 0) > map[e.cat].topAmt) {
      map[e.cat].topAmt = Number(e.amount) || 0;
      map[e.cat].topDay = Number(e.date.slice(-2));
    }
  });
  return map;
}

function _telegramGuessSpecialDay(days) {
  if (!days.length) return null;
  if (days.length === 1) return days[0];
  const sorted = days.slice().sort(function(a, b) { return a - b; });
  if (sorted[sorted.length - 1] - sorted[0] > 3) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

function _telegramSpecialForecastByCat(db, curExps, histMonthsExps) {
  const curMap = _telegramSpecialCatStats(db, curExps);
  const monthsWithData = Math.max(1, histMonthsExps.filter(function(h) { return h.exps.length; }).length);
  const histByCat = {};
  histMonthsExps.forEach(function(h) {
    const map = _telegramSpecialCatStats(db, h.exps);
    Object.keys(map).forEach(function(ci) {
      if (!histByCat[ci]) histByCat[ci] = [];
      histByCat[ci].push(map[ci]);
    });
  });
  const result = [];
  Object.keys(histByCat).forEach(function(ciStr) {
    const ci = Number(ciStr), hist = histByCat[ciStr];
    if (hist.length < 2) return;
    const avgSum = hist.reduce(function(sum, h) { return sum + h.sum; }, 0) / hist.length;
    const plan = avgSum * (Math.min(hist.length, monthsWithData) / monthsWithData);
    const spent = (curMap[ci] && curMap[ci].sum) || 0;
    const unpaid = Math.max(0, plan - spent);
    if (unpaid <= 0) return;
    result.push({ cat:ci, unpaid:unpaid, guessDay:_telegramGuessSpecialDay(hist.map(function(h) { return h.topDay; })) });
  });
  return result;
}

function _telegramApplySpecPlan(db, y, m, forecast) {
  const overrides = (db.specPlan || {})[y + '-' + String(m + 1).padStart(2, '0')] || {};
  const ids = Object.keys(overrides).filter(function(id) { return _telegramIsObligCat(db, (db.catIds || []).indexOf(id)); });
  if (!ids.length) return forecast;
  const out = forecast.map(function(item) {
    const id = (db.catIds || [])[item.cat];
    return id && overrides[id] != null ? { ...item, unpaid:Math.max(0, overrides[id]), manual:true, autoUnpaid:item.unpaid } : item;
  });
  ids.forEach(function(id) {
    const ci = (db.catIds || []).indexOf(id);
    if (ci < 0 || out.some(function(item) { return item.cat === ci; })) return;
    out.push({ cat:ci, unpaid:Math.max(0, overrides[id]), guessDay:null, manual:true, autoUnpaid:0 });
  });
  return out;
}

function _telegramSpecialForecastCumLine(forecast, currentDay, daysInMonth) {
  const extra = Array.from({ length:daysInMonth }, function() { return 0; });
  forecast.forEach(function(item) {
    const unpaid = item.unpaid, guessDay = item.guessDay;
    if (guessDay != null && guessDay >= currentDay + 1) {
      const index = Math.min(guessDay, daysInMonth) - 1;
      if (index >= 0) extra[index] += unpaid;
    } else if (guessDay != null) {
      const index = Math.min(currentDay + 1, daysInMonth) - 1;
      if (index >= 0) extra[index] += unpaid;
    } else {
      const remainDays = daysInMonth - currentDay;
      if (remainDays > 0) {
        const per = unpaid / remainDays;
        for (let day = currentDay + 1; day <= daysInMonth; day++) extra[day - 1] += per;
      }
    }
  });
  let acc = 0;
  return extra.map(function(value) { acc += value; return acc; });
}

function _telegramMonthForecast(db, y, m, dayKey) {
  const todayDate = _telegramCalDate(dayKey);
  if (!todayDate || todayDate.getUTCFullYear() !== y || todayDate.getUTCMonth() !== m) return null;
  const currentDay = Number(dayKey.slice(-2));
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0, 12)).getUTCDate();
  const exps = _telegramMonthExpenses(db, y, m);
  let fact = 0, regular = 0, futPlanned = 0;
  exps.forEach(function(e) {
    const amount = Number(e.amount) || 0;
    if (e.date > dayKey) {
      const day = Number(e.date.slice(-2));
      if (day < 1 || day > daysInMonth) return;
      futPlanned += amount;
      return;
    }
    fact += amount;
    if (!_telegramIsSpec(db, e)) regular += amount;
  });
  if (fact + futPlanned <= 0) return null;
  const histMonths = [];
  for (let k = 1; k <= 6; k++) {
    let hm = m - k, hy = y;
    if (hm < 0) { hm += 12; hy--; }
    histMonths.push({ y:hy, m:hm, exps:_telegramMonthExpenses(db, hy, hm) });
  }
  const histPaces = histMonths.filter(function(h) { return h.exps.length; }).map(function(h) {
    let sum = 0;
    h.exps.forEach(function(e) { if (!_telegramIsSpec(db, e)) sum += Number(e.amount) || 0; });
    return sum / new Date(Date.UTC(h.y, h.m + 1, 0, 12)).getUTCDate();
  }).sort(function(a, b) { return a - b; });
  let pace = regular / currentDay;
  if (histPaces.length) {
    const n = histPaces.length, mid = Math.floor(n / 2);
    const prior = n % 2 ? histPaces[mid] : (histPaces[mid - 1] + histPaces[mid]) / 2;
    pace = (regular + prior * 10) / (currentDay + 10);
  }
  const forecast = _telegramApplySpecPlan(db, y, m, _telegramSpecialForecastByCat(db, exps, histMonths));
  const specLine = _telegramSpecialForecastCumLine(forecast, currentDay, daysInMonth);
  const specRemain = specLine[daysInMonth - 1] || 0;
  return {
    cD:currentDay,
    daysInMonth:daysInMonth,
    fact:fact,
    pace:pace,
    futPlanned:futPlanned,
    specRemain:specRemain,
    forecast:forecast,
    total:Math.round(fact + futPlanned + pace * (daysInMonth - currentDay) + specRemain),
  };
}

function _telegramNegativeForecast(db, dayKey) {
  const date = _telegramCalDate(dayKey);
  if (!date) return null;
  const y = date.getUTCFullYear(), m = date.getUTCMonth();
  const forecast = _telegramMonthForecast(db, y, m, dayKey);
  if (!forecast) return null;
  const month = dayKey.slice(0, 7);
  const income = (db.incomes || []).reduce(function(sum, item) {
    return item && !item._deleted && _telegramCalDate(item.date) && item.date.slice(0, 7) === month
      ? sum + (Number(item.amount) || 0) : sum;
  }, 0);
  if (forecast.total <= income) return null;
  return { income:income, expenses:forecast.total, deficit:forecast.total - income };
}

function _telegramNotifConfig(db) {
  const saved = db && db.telegramNotifs && typeof db.telegramNotifs === 'object' ? db.telegramNotifs : {};
  const defaults = {
    plannedExpenses: true,
    plannedIncomes: true,
    deposits: true,
    grace: true,
    splits: true,
    assets: true,
    investments: true,
    missedExpenses: true,
    dailySummary: true,
    weeklySummary: true,
    negativeForecast: true,
  };
  const types = {};
  Object.keys(defaults).forEach(function(key) {
    types[key] = saved.types && typeof saved.types[key] === 'boolean' ? saved.types[key] : defaults[key];
  });
  return { enabled: saved.enabled === true, types: types };
}

function _telegramNotificationSlot(dayKey, hour) {
  if (hour >= 9 && hour < 12) return 'morning';
  if (hour >= 21 && hour < 23) return 'evening';
  return null;
}

function _telegramCleanupNotificationMarkers(props, now) {
  const all = props.getProperties();
  Object.keys(all).forEach(function(key) {
    if (key.indexOf('telegram-notif:') !== 0) return;
    const timestamp = Number(all[key]);
    if (!timestamp || now.getTime() - timestamp >= 120 * 86400000) props.deleteProperty(key);
  });
}

function _telegramSendNegativeForecast(db, dayKey, slot, config, props, chatId, now) {
  if (slot !== 'morning' || config.types.negativeForecast !== true) return;
  const key = 'telegram-notif-forecast-state';
  const month = dayKey.slice(0, 7);
  let state = { month:month, negative:false, lastSent:0 };
  try {
    const saved = JSON.parse(props.getProperty(key) || 'null');
    if (saved && saved.month === month) state = saved;
  } catch(_) {}
  const negative = _telegramNegativeForecast(db, dayKey);
  if (!negative) {
    if (state.negative || props.getProperty(key)) props.setProperty(key, JSON.stringify({ month:month, negative:false, lastSent:0 }));
    return;
  }
  if (state.negative && state.lastSent && now.getTime() - Number(state.lastSent) < 7 * 86400000) return;
  try {
    _telegramApi('sendMessage', {
      chat_id:chatId,
      text:'Прогноз месяца: расходы превысят доходы' +
        '\nДоходы: ' + _telegramFmtMoney(negative.income) +
        '\nПрогноз расходов: ' + _telegramFmtMoney(negative.expenses) +
        '\nДефицит: ' + _telegramFmtMoney(negative.deficit),
    });
    props.setProperty(key, JSON.stringify({ month:month, negative:true, lastSent:now.getTime() }));
  } catch(err) {
    Logger.log('Telegram notification negativeForecast: ' + _telegramSafeError(err));
  }
}

function sendTelegramNotifications() {
  const props = PropertiesService.getScriptProperties();
  const chatId = props.getProperty('TELEGRAM_ALLOWED_USER_ID');
  if (!props.getProperty('TELEGRAM_BOT_TOKEN') || !chatId) return;
  const now = new Date();
  const dayKey = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const hour = Number(Utilities.formatDate(now, Session.getScriptTimeZone(), 'H'));
  const slot = _telegramNotificationSlot(dayKey, hour);
  if (!slot) return;
  // Триггер и ручной запуск владельца не должны одновременно отправить один marker.
  // Отдельный user lock не задерживает запись данных под script lock.
  const lock = LockService.getUserLock();
  if (!lock.tryLock(0)) return;
  try {
    _telegramDispatchNotifications(props, chatId, now, dayKey, slot);
  } finally {
    lock.releaseLock();
  }
}

function _telegramDispatchNotifications(props, chatId, now, dayKey, slot) {
  const file = getDataFile();
  if (!file) return;
  let db;
  try {
    db = JSON.parse(file.getBlob().getDataAsString());
  } catch(err) {
    Logger.log('Telegram notifications: не удалось прочитать данные: ' + err.message);
    return;
  }
  const config = _telegramNotifConfig(db);
  if (!config.enabled) return;
  const candidates = _telegramNotificationCandidates(db, dayKey, slot) || [];
  candidates.forEach(function(candidate) {
    if (!candidate || !candidate.key || config.types[candidate.type] !== true) return;
    const marker = 'telegram-notif:' + candidate.key;
    const lastSent = Number(props.getProperty(marker) || 0);
    const cooldown = Math.max(0, Number(candidate.cooldownDays) || 0);
    if (lastSent && (!cooldown || now.getTime() - lastSent < cooldown * 86400000)) return;
    try {
      _telegramApi('sendMessage', {
        chat_id: chatId,
        text: String(candidate.text || '').slice(0, 4000),
      });
      props.setProperty(marker, String(now.getTime()));
    } catch(err) {
      Logger.log('Telegram notification ' + candidate.key + ': ' + _telegramSafeError(err));
    }
  });
  _telegramSendNegativeForecast(db, dayKey, slot, config, props, chatId, now);
  _telegramCleanupNotificationMarkers(props, now);
}

function _telegramTemplateLabel(template) {
  const value = Number(template.amount) || 0;
  const amount = Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',');
  return template.name + ' — ' + amount + ' ₽';
}

function _telegramKeyboard(db, page) {
  const templates = (db.templates || []).filter(function(t) { return !t._deleted; });
  const pageCount = Math.max(1, Math.ceil(templates.length / 10));
  page = Math.min(Math.max(Math.floor(Number(page) || 0), 0), pageCount - 1);
  const rows = [];
  const visible = templates.slice(page * 10, page * 10 + 10);
  for (let i = 0; i < visible.length; i += 2) {
    const row = [{ text: _telegramTemplateLabel(visible[i]) }];
    if (visible[i + 1]) row.push({ text: _telegramTemplateLabel(visible[i + 1]) });
    rows.push(row);
  }
  const navigation = [];
  if (page > 0) navigation.push({ text: 'Назад ' + page + '/' + pageCount });
  if (page < pageCount - 1) navigation.push({ text: 'Ещё ' + (page + 2) + '/' + pageCount });
  if (navigation.length) rows.push(navigation);
  return { keyboard: rows, resize_keyboard: true, is_persistent: true, one_time_keyboard: false };
}

function _telegramKeyboardSignature(db) {
  return JSON.stringify((db.templates || []).filter(function(t) { return !t._deleted; }).map(function(t) {
    return { id: t.id, name: t.name, cat: t.cat, catId: t.catId, amount: t.amount, comment: t.comment, oneoff: t.oneoff, special: t.special };
  }));
}

function _telegramRememberKeyboard(db) {
  PropertiesService.getScriptProperties().setProperty('TELEGRAM_KEYBOARD_SIGNATURE', _telegramKeyboardSignature(db));
}

function _telegramAllowed(from, chat) {
  if (!from || !chat || chat.type !== 'private') return false;
  const allowed = PropertiesService.getScriptProperties().getProperty('TELEGRAM_ALLOWED_USER_ID');
  return String(from.id) === String(allowed);
}

function _telegramExpenseFromTemplate(template, db, now) {
  const catId = (db.catIds || [])[template.cat];
  const obligatory = !!(catId && db.catOblig && db.catOblig[catId]);
  const oneoff = !!template.oneoff || (!!template.special && !obligatory);
  return {
    id: Utilities.getUuid(),
    cat: template.cat,
    catId: template.catId || catId,
    amount: template.amount,
    date: Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd'),
    comment: template.comment ? template.name + ': ' + template.comment : template.name,
    oneoff: oneoff ? true : null,
    updatedAt: now.getTime(),
    source: 'telegram',
  };
}

function _telegramCleanupMarkers(props, now) {
  const all = props.getProperties();
  Object.keys(all).forEach(function(name) {
    const operation = name.indexOf('operation:message:') === 0;
    if (!operation && name.indexOf('message:') !== 0 && name.indexOf('callback:') !== 0) return;
    let timestamp = Number(all[name]);
    if (operation) {
      try { timestamp = Number(JSON.parse(all[name]).createdAt); } catch(_) { return; }
    }
    if (now.getTime() - timestamp >= 24 * 3600 * 1000) props.deleteProperty(name);
  });
}

function _telegramTextExpense(text) {
  if (text.length > 300 || /[\r\n]/.test(text)) return null;
  const input = text.trim();
  const first = input.match(/^(\d{1,12})(?:[.,](\d{1,2}))?\s*₽?(?:\s+(.+))?$/);
  const last = !first && input.match(/^(.+?)\s+(\d{1,12})(?:[.,](\d{1,2}))?\s*₽?$/);
  if (!first && !last) return null;
  const comment = first ? (first[3] || '') : last[1].trim();
  if (first ? /^\d+(?:[.,]\d+)?(?:\s|$)/.test(comment) :
      /^\/|[—–+\-₽]$|(?:^|\s)\d+$/.test(comment)) return null;
  const cents = Number(first ? first[1] : last[2]) * 100 +
    Number((((first ? first[2] : last[3]) || '') + '00').slice(0, 2));
  return cents ? { name: comment, amount: cents / 100 } : null;
}

function _telegramCategoryButtons(messageId, operation, db, page) {
  const prefix = 'pick:' + messageId + ':' + operation.id + ':';
  const ids = operation.draft.ids;
  const rows = [];
  const start = page * 20;
  ids.slice(start, start + 20).forEach(function(id, i) {
    const name = (db.categories || [])[(db.catIds || []).indexOf(id)];
    if (!name) return;
    if (!rows.length || rows[rows.length - 1].length === 2) rows.push([]);
    rows[rows.length - 1].push({ text: name, callback_data: prefix + (start + i) });
  });
  const nav = [];
  if (page > 0) nav.push({ text: 'Назад', callback_data: prefix + 'p' + (page - 1) });
  if (start + 20 < ids.length) nav.push({ text: 'Ещё', callback_data: prefix + 'p' + (page + 1) });
  if (nav.length) rows.push(nav);
  rows.push([{ text: 'Отменить ввод', callback_data: prefix + 'x' }]);
  return { inline_keyboard: rows };
}

function _telegramPrompt(message, db) {
  const draft = _telegramTextExpense(message.text);
  if (!draft) return _telegramHelp(message, db, 0, true);
  draft.ids = (db.catIds || []).filter(function(id, i) { return id && (db.categories || [])[i]; });
  if (!draft.ids.length) return _telegramApi('sendMessage', {
    chat_id: message.chat.id, text: 'Синхронизируйте категории приложения с Drive и отправьте сумму ещё раз.',
  });

  const key = 'message:' + message.chat.id + ':' + message.message_id;
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const now = new Date();
    _telegramCleanupMarkers(props, now);
    if (props.getProperty(key) || props.getProperty('operation:' + key)) return;
    draft.date = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    const operation = { id: Utilities.getUuid(), createdAt: now.getTime(), draft: draft };
    props.setProperty('operation:' + key, JSON.stringify(operation));
    try {
      _telegramApi('sendMessage', {
        chat_id: message.chat.id,
        text: _telegramFmtMoney(draft.amount) + (draft.name ? ' · ' + draft.name : '') + '\nВыберите категорию',
        reply_markup: _telegramCategoryButtons(message.message_id, operation, db, 0),
      });
    } catch(err) {
      props.deleteProperty('operation:' + key);
      throw err;
    }
  } finally {
    lock.releaseLock();
  }
}

function _telegramPick(query) {
  const msg = query.message;
  if (!_telegramAllowed(query.from, msg && msg.chat)) return;
  // Минутный polling может получить уже просроченный идентификатор callback.
  try { _telegramApi('answerCallbackQuery', { callback_query_id: query.id }); } catch(_) {}
  const match = String(query.data).match(/^pick:(\d+):([\w-]+):(x|p?\d+)$/);
  if (!match) return;
  const result = _telegramAddExpense({ chat: msg.chat, message_id: match[1] },
    { id: match[2], index: match[3] });
  if (!result) return;
  try {
    if (result.inline_keyboard) return _telegramApi('editMessageReplyMarkup', {
      chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: result,
    });
    _telegramApi('editMessageText', {
      chat_id: msg.chat.id, message_id: msg.message_id,
      text: typeof result === 'string' ? result : 'Категория выбрана · ' + String(msg.text || '').split('\n')[0],
      reply_markup: { inline_keyboard: [] },
    });
  } catch(_) {} // Повторное нажатие может прийти после изменения сообщения.
}

function _telegramAddExpense(message, choice) {
  const key = 'message:' + message.chat.id + ':' + message.message_id;
  const operationKey = 'operation:' + key;
  const lock = LockService.getScriptLock();
  const cache = CacheService.getScriptCache();
  const props = PropertiesService.getScriptProperties();
  let db;
  let rec;
  let operation;
  let outcome = 'error';
  try {
    lock.waitLock(10000);
    const now = new Date();
    _telegramCleanupMarkers(props, now);
    const savedOperation = props.getProperty(operationKey);
    operation = savedOperation ? JSON.parse(savedOperation) : null;
    if (choice && (!operation || operation.id !== choice.id))
      return 'Ввод устарел. Отправьте сумму ещё раз.';
    if (!choice && operation && operation.draft) return null;
    const notified = operation && operation.committed && operation.notifications &&
      operation.notifications.keyboard && operation.notifications.confirmation;
    if (notified || (!operation && (cache.get(key) || props.getProperty(key)))) return null;

    const file = getDataFile();
    db = file ? JSON.parse(file.getBlob().getDataAsString()) : { templates: [], expenses: [] };
    if (!db.expenses) db.expenses = [];
    rec = operation ? db.expenses.find(function(e) { return e.id === operation.id; }) : null;
    if (rec) {
      operation.committed = true;
    } else if (!operation || !operation.committed) {
      const draft = operation && operation.draft;
      if (choice && !draft) return null;
      if (choice && choice.index.startsWith('p')) {
        const page = Number(choice.index.slice(1));
        if (page * 20 >= draft.ids.length) return null;
        return _telegramCategoryButtons(message.message_id, operation, db, page);
      }
      if (choice && choice.index === 'x') {
        props.setProperty(key, String(now.getTime()));
        props.deleteProperty(operationKey);
        return 'Ввод отменён.';
      }
      const text = String(message.text || '');
      const matches = (db.templates || []).filter(function(t) {
        return !t._deleted && _telegramTemplateLabel(t) === text;
      });
      let entry = matches[0];
      if (draft) {
        const catId = draft.ids[choice.index];
        const cat = (db.catIds || []).indexOf(catId);
        if (!catId || cat < 0 || !(db.categories || [])[cat]) {
          _telegramApi('sendMessage', { chat_id: message.chat.id,
            text: 'Категория недоступна. Выберите другую или отправьте сумму ещё раз.' });
          return null;
        }
        entry = { name: draft.name, amount: draft.amount, cat: cat, catId: catId };
      }
      if (!draft && matches.length !== 1) {
        outcome = matches.length ? 'ambiguous' : 'changed';
      } else {
        rec = _telegramExpenseFromTemplate(entry, db, now);
        if (operation) {
          rec.id = operation.id;
        }
        if (draft) rec.date = draft.date;
        if (!operation || draft) {
          operation = {
            id: rec.id,
            label: draft ? _telegramFmtMoney(entry.amount) + ' · ' + db.categories[entry.cat] +
              (entry.name ? ' · ' + entry.name : '') : _telegramTemplateLabel(entry),
            draft: draft,
            committed: false,
            notifications: { keyboard: false, confirmation: false },
            createdAt: draft ? operation.createdAt : now.getTime(),
          };
          props.setProperty(operationKey, JSON.stringify(operation));
        }
        db.expenses.push(rec);
        const content = JSON.stringify(db);
        if (file) {
          backupIfDue(file);
          file.setContent(content);
        } else {
          const created = DriveApp.createFile(FILE_DATA, content, MimeType.PLAIN_TEXT);
          props.setProperty('dataFileId', created.getId());
        }
        operation.committed = true;
      }
    }
    if (operation && operation.committed) {
      delete operation.draft;
      props.setProperty(operationKey, JSON.stringify(operation));
      try {
        cache.put(key, '1', 600);
        props.setProperty(key, String(now.getTime()));
      } catch(err) {
        try { cache.remove(key); } catch(_) {}
        try { props.deleteProperty(key); } catch(_) {}
        throw err;
      }
      outcome = 'committed';
    }
  } catch(err) {
    _telegramApi('sendMessage', {
      chat_id: message.chat.id,
      text: 'Не удалось сохранить расход. Попробуйте повторить позже.',
    });
    return null;
  } finally {
    try { lock.releaseLock(); } catch(_) {}
  }
  if (outcome === 'changed' || outcome === 'ambiguous') {
    _telegramApi('sendMessage', {
      chat_id: message.chat.id,
      text: outcome === 'ambiguous'
        ? 'Несколько шаблонов имеют одинаковые название и сумму. Измените их в приложении.'
        : 'Шаблон изменился. Выберите актуальный шаблон:',
      reply_markup: _telegramKeyboard(db, 0),
    });
    _telegramRememberKeyboard(db);
    return null;
  }
  const keyboardSignature = _telegramKeyboardSignature(db);
  const previousSignature = props.getProperty('TELEGRAM_KEYBOARD_SIGNATURE') || '[]';
  if (previousSignature !== keyboardSignature) {
    _telegramApi('sendMessage', {
      chat_id: message.chat.id,
      text: keyboardSignature === '[]' ? 'Активных шаблонов больше нет.' : 'Шаблоны обновлены:',
      reply_markup: keyboardSignature === '[]' ? { remove_keyboard: true } : _telegramKeyboard(db, 0),
    });
    props.setProperty('TELEGRAM_KEYBOARD_SIGNATURE', keyboardSignature);
  }
  operation.notifications.keyboard = true;
  if (!operation.notifications.confirmation) {
    _telegramApi('sendMessage', {
      chat_id: message.chat.id,
      text: 'Добавлен расход: ' + operation.label,
      reply_markup: { inline_keyboard: [[{ text: 'Отменить', callback_data: 'undo:' + operation.id }]] },
    });
    operation.notifications.confirmation = true;
    props.setProperty(operationKey, JSON.stringify(operation));
  }
  return rec;
}

function _telegramUndo(callbackQuery) {
  const message = callbackQuery.message || {};
  if (!_telegramAllowed(callbackQuery.from, message.chat)) return;
  const key = 'callback:' + callbackQuery.id;
  const lock = LockService.getScriptLock();
  const cache = CacheService.getScriptCache();
  const props = PropertiesService.getScriptProperties();
  let outcome = 'duplicate';
  try {
    lock.waitLock(10000);
    const now = new Date();
    _telegramCleanupMarkers(props, now);
    if (cache.get(key) || props.getProperty(key)) return;
    const data = String(callbackQuery.data || '');
    let file;
    let db;
    let rec;
    if (data.indexOf('undo:') !== 0 || !data.slice(5)) {
      outcome = 'malformed';
    } else {
      const id = data.slice(5);
      file = getDataFile();
      db = file ? JSON.parse(file.getBlob().getDataAsString()) : { expenses: [] };
      rec = (db.expenses || []).find(function(e) { return e.id === id; });
      if (!rec || rec.source !== 'telegram') outcome = 'invalid';
      else if (rec._deleted) outcome = 'deleted';
      else outcome = 'ok';
    }
    cache.put(key, '1', 600);
    props.setProperty(key, String(now.getTime()));
    if (outcome === 'ok') {
      rec._trash = {amount:rec.amount, comment:rec.comment || '', deletedAt:now.getTime()};
      rec._deleted = true;
      rec.amount = 0;
      rec.updatedAt = Math.max(now.getTime(), (Number(rec.updatedAt) || 0) + 1);
      backupIfDue(file);
      file.setContent(JSON.stringify(db));
    }
  } catch(err) {
    try { cache.remove(key); } catch(_) {}
    try { props.deleteProperty(key); } catch(_) {}
    outcome = 'error';
  } finally {
    try { lock.releaseLock(); } catch(_) {}
  }
  if (outcome === 'ok') {
    _telegramApi('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: 'Расход отменён.',
    });
    _telegramApi('editMessageText', {
      chat_id: message.chat.id,
      message_id: message.message_id,
      text: 'Отменено: ' + String(message.text || 'Расход'),
      reply_markup: { inline_keyboard: [] },
    });
  } else if (outcome !== 'duplicate') {
    _telegramApi('answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: outcome === 'error' ? 'Не удалось отменить расход. Попробуйте повторить позже.' :
        outcome === 'deleted' ? 'Этот расход уже отменён.' :
        outcome === 'malformed' ? 'Некорректная отмена расхода.' : 'Можно отменить только расход, добавленный ботом.',
    });
  }
}

function _telegramHandleMessage(message) {
  let db;
  try {
    const file = getDataFile();
    db = file ? JSON.parse(file.getBlob().getDataAsString()) : { templates: [], expenses: [] };
  } catch(err) {
    _telegramApi('sendMessage', {
      chat_id: message.chat.id,
      text: 'Не удалось прочитать данные. Попробуйте повторить позже.',
    });
    return;
  }
  const text = String(message.text || '');
  const navigation = text.match(/^(Ещё|Назад) (\d+)\/(\d+)$/);
  const templates = (db.templates || []).filter(function(t) {
    return !t._deleted && _telegramTemplateLabel(t) === text;
  });
  if (templates.length > 1) {
    _telegramApi('sendMessage', {
      chat_id: message.chat.id,
      text: 'Несколько шаблонов имеют одинаковые название и сумму. Измените их в приложении.',
      reply_markup: _telegramKeyboard(db, 0),
    });
    _telegramRememberKeyboard(db);
    return;
  }
  if (templates.length === 1 || (!navigation && /\d/.test(text) && !text.startsWith('/'))) {
    if (templates.length) _telegramAddExpense(message);
    else _telegramPrompt(message, db);
    return;
  }
  _telegramHelp(message, db, navigation ? Number(navigation[2]) - 1 : 0, false);
}

function _telegramHelp(message, db, page, rejected) {
  const keyboard = _telegramKeyboard(db, page);
  let reply = rejected ? 'Расход не записан. Проверьте сумму.\n' : '';
  reply += 'Отправьте сумму с комментарием или без него («450», «450 такси», «такси 450»), затем выберите категорию.';
  if (rejected || message.text === '/start') {
    reply += (db.categories || []).length ? '\nКатегории: ' + db.categories.join(', ').slice(0, 3000)
      : '\nСинхронизируйте категории приложения с Drive.';
  }
  reply += keyboard.keyboard.length ? '\nИли выберите шаблон кнопкой ниже.' : '\nДля кнопок создайте шаблоны в приложении.';
  _telegramApi('sendMessage', {
    chat_id: message.chat.id,
    text: reply,
    reply_markup: keyboard.keyboard.length ? keyboard : { remove_keyboard: true },
  });
  _telegramRememberKeyboard(db);
}

function _mergeTelegramExpenses(currentDb, incomingDb) {
  const merged = Object.assign({}, incomingDb);
  const expenses = (incomingDb.expenses || []).slice();
  const byId = Object.create(null);
  expenses.forEach(function(e, index) {
    if (e.id !== undefined && e.id !== null) byId[e.id] = index;
  });
  ((currentDb && currentDb.expenses) || []).forEach(function(current) {
    if (current.source !== 'telegram' || current.id === undefined || current.id === null) return;
    const index = byId[current.id];
    if (index === undefined) {
      byId[current.id] = expenses.length;
      expenses.push(current);
    } else if ((Number(current.updatedAt) || 0) >= (Number(expenses[index].updatedAt) || 0)) {
      expenses[index] = current;
    }
  });
  merged.expenses = expenses;
  return merged;
}
