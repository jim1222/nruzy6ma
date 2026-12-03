// 歷史紀錄＋單數月固定行程的規則。跟電腦版 schedule_tools.py 一模一樣（說明寫在那邊），改的時候兩邊一起改，改完跑：
//   node scheduletools.js        （手機版）
//   python schedule_tools.py     （電腦版，在 OneDrive\Desktop）
// 兩邊都用 schedule_tools_cases.json 比對。
(function (global) {
  'use strict';

  const ODD_TEMPLATE_KEY = '單數月行程';
  const ODD_DONE_KEY = '單數月已放';
  const SEED_MONTH = '2026-11';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monthKeyOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const isOddMonth = key => +key.slice(5, 7) % 2 === 1;

  function addMonths(key, n) {
    const m = +key.slice(5, 7) - 1 + n;
    return `${+key.slice(0, 4) + Math.floor(m / 12)}-${pad(((m % 12) + 12) % 12 + 1)}`;
  }

  function seedTemplate(companies, month = SEED_MONTH) {
    const items = [];
    companies.forEach((c, order) => {
      for (const d of c['截止日期'] || []) {
        const date = d['日期'] || '';
        if (date.slice(0, 7) === month && date.length === 10) {
          items.push([+date.slice(8, 10), order, {
            id: d.id || '', '公司': c.id || '', '標題': d['標題'] || '',
            '日': +date.slice(8, 10), '開始時間': d['開始時間'] || '', '結束時間': d['結束時間'] || '',
          }]);
        }
      }
    });
    items.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return items.map(x => x[2]);
  }

  function targetDate(key, day, isHoliday) {
    const y = +key.slice(0, 4), m = +key.slice(5, 7) - 1;
    const last = new Date(y, m + 1, 0).getDate();
    const base = () => new Date(y, m, Math.max(1, Math.min(+day, last)));
    let d = base();
    while (isHoliday(d) && d.getMonth() === m) d.setDate(d.getDate() - 1);
    if (d.getMonth() === m) return d;
    d = base();
    while (isHoliday(d) && d.getMonth() === m) d.setDate(d.getDate() + 1);
    return d.getMonth() === m ? d : base();
  }

  function monthsToFill(today, done) {
    const now = monthKeyOf(today);
    return [now, addMonths(now, 1)].filter(k => isOddMonth(k) && k > SEED_MONTH && !done.includes(k));
  }

  function fillMonth(companies, template, key, isHoliday) {
    const byId = new Map(companies.map(c => [c.id, c]));
    let added = 0;
    for (const item of template) {
      const company = byId.get(item['公司']);
      if (!company) continue;
      const newId = `odd-${item.id || ''}-${key.replace('-', '')}`;
      const deadlines = company['截止日期'] = company['截止日期'] || [];
      if (deadlines.some(d => d.id === newId)) continue;
      deadlines.push({
        id: newId, '標題': item['標題'] || '', '日期': iso(targetDate(key, item['日'] || 1, isHoliday)),
        '開始時間': item['開始時間'] || '', '結束時間': item['結束時間'] || '', '完成': false,
      });
      added++;
    }
    return added;
  }

  function ensureOddMonths(settings, companies, today, isHoliday) {
    let changed = false;
    if (!(ODD_TEMPLATE_KEY in settings)) {
      settings[ODD_TEMPLATE_KEY] = seedTemplate(companies);
      settings[ODD_DONE_KEY] = [...new Set([...(settings[ODD_DONE_KEY] || []), SEED_MONTH])].sort();
      changed = true;
    }
    const done = [...(settings[ODD_DONE_KEY] || [])];
    const filled = [];
    for (const key of monthsToFill(today, done)) {
      fillMonth(companies, settings[ODD_TEMPLATE_KEY], key, isHoliday);
      done.push(key);
      filled.push(key);
    }
    if (filled.length) {
      settings[ODD_DONE_KEY] = done.sort();
      changed = true;
    }
    return { changed, filled };
  }

  function doneTime(item) {
    if (item['完成時間']) return item['完成時間'];
    const mark = item['修改標記'] || {};
    return mark['動作'] === '完成' ? mark['時間'] || '' : '';
  }

  const KIND_ORDER = { deadline: 0, todo: 1, monthly: 2, log: 3 };

  function historyItems(companies, todos) {
    const items = [];
    for (const t of todos) {
      if (t['完成'] && t['日期']) {
        items.push({ kind: 'todo', date: t['日期'], time: t['開始時間'] || '', company: '', text: t['內容'] || '', done_at: doneTime(t) });
      }
    }
    for (const c of companies) {
      const name = c['名稱'] || '';
      for (const d of c['截止日期'] || []) {
        if (d['完成'] && d['日期']) {
          items.push({ kind: 'deadline', date: d['日期'], time: d['開始時間'] || '', company: name, text: d['標題'] || '', done_at: doneTime(d) });
        }
      }
      for (const log of c['催件紀錄'] || []) {
        const when = log['時間'] || '';
        if (when.length >= 10) {
          items.push({ kind: 'log', date: when.slice(0, 10), time: when.slice(11, 16), company: name, text: log['內容'] || '', done_at: '' });
        }
      }
      for (const [month, progress] of Object.entries(c['月度進度'] || {})) {
        const marks = (c['月度進度標記'] || {})[month] || {};
        for (const [task, value] of Object.entries(progress || {})) {
          if (value) items.push({ kind: 'monthly', date: month, time: '', company: name, text: task, done_at: doneTime({ '修改標記': marks[task] || {} }) });
        }
      }
    }
    // 跟 Python 的 sort(reverse=True) 一樣：(日期, 時間, -種類) 由大到小；一樣的保持原本順序
    const key = x => [x.date.length === 10 ? x.date : x.date + '-99', x.time || '99:99', -KIND_ORDER[x.kind]];
    const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    return items.map((x, i) => [x, key(x), i]).sort((a, b) =>
      cmp(b[1][0], a[1][0]) || cmp(b[1][1], a[1][1]) || (b[1][2] - a[1][2]) || a[2] - b[2]).map(x => x[0]);
  }

  const HISTORY_KINDS = { all: '全部', deadline: '截止日期', todo: '每日待辦', monthly: '月度待辦', log: '催件紀錄' };

  function filterHistory(items, kind = 'all', company = '', text = '') {
    text = text.trim().toLowerCase();
    return items.filter(x => (kind === 'all' || x.kind === kind) && (!company || x.company === company)
      && (!text || (x.text + x.company).toLowerCase().includes(text)));
  }

  const api = { ODD_TEMPLATE_KEY, ODD_DONE_KEY, SEED_MONTH, HISTORY_KINDS, seedTemplate, targetDate, monthsToFill, fillMonth, ensureOddMonths, historyItems, filterHistory, addMonths, isOddMonth };
  global.ScheduleTools = api;

  if (typeof module !== 'undefined' && require.main === module) {
    const cases = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'schedule_tools_cases.json'), 'utf8'));
    let fails = 0;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const fromIso = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    for (const c of cases) {
      const hol = new Set(c.holidays || []);
      const isHoliday = d => hol.has(iso(d)) || ((d.getDay() === 0 || d.getDay() === 6) && !(c.workdays || []).includes(iso(d)));
      let got;
      if (c.type === 'target') got = iso(targetDate(c.month, c.day, isHoliday));
      else if (c.type === 'months') got = monthsToFill(fromIso(c.today), c.done);
      else if (c.type === 'ensure') {
        const settings = JSON.parse(JSON.stringify(c.settings)), companies = JSON.parse(JSON.stringify(c.companies));
        const r = ensureOddMonths(settings, companies, fromIso(c.today), isHoliday);
        got = { changed: r.changed, filled: r.filled, settings, companies };
      } else if (c.type === 'history') got = filterHistory(historyItems(c.companies, c.todos), ...(c.filter || []));
      if (!same(got, c.expect)) {
        fails++;
        console.log('✗', c.name, '\n  得到', JSON.stringify(got), '\n  應該', JSON.stringify(c.expect));
      }
    }
    console.log(`${cases.length - fails}/${cases.length} 通過`);
    process.exit(fails ? 1 : 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
