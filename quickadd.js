// 焙子一句話：她打（或用鍵盤麥克風講）一句話，判斷要放到哪裡、哪間公司、哪天幾點。
// 全部是本機規則，不用網路。規則跟電腦版 quick_add.py 一模一樣，改的時候兩邊一起改，
// 改完跑 quick_add_cases.json 的測試（兩邊都要過）：
//   node quickadd.js         （手機版）
//   python quick_add.py      （電腦版，在 OneDrive\Desktop）
// 有「往回看」(?<!…) 的規則都用 new RegExp 建：太舊的瀏覽器不支援時，只有這個功能不能用，不會整頁壞掉。
(function (global) {
  'use strict';

  const WORK_START = 8 * 60 + 30, WORK_END = 17 * 60 + 30;   // 跟待辦時間選單一樣 08:30～17:30
  const WEEKDAY_CHARS = '一二三四五六日';
  const CN_DIGITS = { '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  const NUM = '(?:\\d{1,2}|[零〇一二兩三四五六七八九十廿]{1,3})';

  const NEGATIVE_RE = /不用|不必|不需要|免了|先不|取消|暫緩|不要催/;
  const PAST_RE = new RegExp(
    '(已經?|剛剛?|稍早|昨天|今天早上)\\s*(催|傳|打|聯絡|通知|寄|問|說|回|約|提醒|跟)' +
    '|(催|傳|打|聯絡|通知|問|寄|約|提醒)(過|了)' +
    '|(打給|傳給|寄給|問|聯絡|通知)[^，,。.；;]{1,8}?(了|過)' +
    '|(客戶|老闆|會計|小姐|先生|太太|老闆娘|對方|他|她)(有)?(說|回|講|答應)' +
    '|回覆|答應|說好');
  const DEADLINE_RE = /截止|期限|到期|申報|最晚|最慢/;
  const FUTURE_RE = /要|記得|提醒|催|拿|取件|收件|寄|打電話|打給|問|確認|繳|送|收|約|回電|整理|處理|追|補/;
  const FILLER_RE = /^(幫我|請|提醒我|記得|要記得|焙子)+/;

  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const mk = (y, m, d) => new Date(y, m - 1, d);
  const daysIn = (y, m) => new Date(y, m, 0).getDate();
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const dayDiff = (a, b) => Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
  const pyWeekday = d => (d.getDay() + 6) % 7;   // 星期一＝0（跟 Python 一樣）
  function addMonths(d, n) { const i = d.getFullYear() * 12 + d.getMonth() + n; return [Math.floor(i / 12), i % 12 + 1]; }

  function cnNumber(token) {
    if (/^\d+$/.test(token)) return parseInt(token, 10);
    token = token.replace(/廿/g, '二十');
    if (token.includes('十')) {
      const [tens, ones] = [token.slice(0, token.indexOf('十')), token.slice(token.indexOf('十') + 1)];
      const value = tens ? CN_DIGITS[tens] : 1;
      if (value === undefined) return null;
      const rest = ones ? CN_DIGITS[ones] : 0;
      return rest === undefined ? null : value * 10 + rest;
    }
    return token.length === 1 && token in CN_DIGITS ? CN_DIGITS[token] : null;
  }

  function normalize(text) {
    const from = '０１２３４５６７８９：／　', to = '0123456789:/ ';
    return [...text].map(c => { const i = from.indexOf(c); return i >= 0 ? to[i] : c; }).join('').trim();
  }

  function resolveMonthDay(month, day, today) {
    let year = today.getFullYear();
    let target = mk(year, month, Math.min(day, daysIn(year, month)));
    const gap = dayDiff(today, target);
    if (gap > 60 || gap < -305) {
      year += gap > 0 ? 1 : -1;
      target = mk(year, month, Math.min(day, daysIn(year, month)));
    }
    return target;
  }

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // ───────── 公司 ─────────
  function companyKeys(company) {
    const name = (company['名稱'] || '').trim();
    const keys = new Set([name]);
    const code = (company['編號'] || '').trim();
    if (code) keys.add(code);
    (company['簡稱'] || '').split(/[、,，\s]+/).forEach(a => keys.add(a.trim()));
    keys.add(name.replace(/[A-Za-z0-9]+$/, '').trim());
    if ([...name].length >= 4) keys.add([...name].slice(2).join(''));
    return [...keys].filter(k => [...k].length >= 2);
  }

  function findCompanies(text, companies) {
    const hits = [];
    companies.forEach(company => {
      let best = null;
      companyKeys(company).forEach(key => {
        const re = new RegExp(escapeRe(key), 'g');
        let m;
        while ((m = re.exec(text))) {
          const start = m.index, end = start + key.length;
          if (/^\d+$/.test(key) && ((start && /\d/.test(text[start - 1])) || (end < text.length && /\d/.test(text[end])))) continue;
          if (!best || end - start > best[2] - best[1]) best = [company.id, start, end];
        }
      });
      if (best) hits.push(best);
    });
    hits.sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]));
    const chosen = [];
    hits.forEach(hit => { if (chosen.every(o => hit[2] <= o[1] || hit[1] >= o[2])) chosen.push(hit); });
    return chosen.sort((a, b) => a[1] - b[1]);
  }

  // ───────── 日期 ─────────
  function findDate(text, today) {
    const rules = [];
    const add = (pattern, make) => {
      const re = new RegExp(pattern, 'g');
      let m;
      while ((m = re.exec(text))) {
        let value = null;
        try { value = make(m); } catch (e) { value = null; }
        if (value) rules.push([m.index, m.index + m[0].length, value]);
        if (!m[0].length) re.lastIndex++;
      }
    };
    const monthDay = m => {
      const month = cnNumber(m[1]), day = cnNumber(m[2]);
      if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
      return resolveMonthDay(month, day, today);
    };
    const thisMonthDay = m => {
      const day = cnNumber(m[1]);
      if (!(day >= 1 && day <= 31)) return null;
      const y = today.getFullYear(), mo = today.getMonth() + 1;
      let target = mk(y, mo, Math.min(day, daysIn(y, mo)));
      if (target < today) {
        const [ny, nm] = addMonths(today, 1);
        target = mk(ny, nm, Math.min(day, daysIn(ny, nm)));
      }
      return target;
    };
    const nextMonthDay = m => {
      const [y, mo] = addMonths(today, 1);
      const day = cnNumber(m[1]);
      return day >= 1 && day <= 31 ? mk(y, mo, Math.min(day, daysIn(y, mo))) : null;
    };
    const weekday = m => {
      const prefix = m[1] || '', target = WEEKDAY_CHARS.indexOf(m[3] === '天' ? '日' : m[3]);
      const monday = addDays(today, -pyWeekday(today));
      if (prefix === '這' || prefix === '本') return addDays(monday, target);
      if (prefix === '下') return addDays(monday, 7 + target);
      if (prefix === '下下') return addDays(monday, 14 + target);
      return addDays(today, ((target - pyWeekday(today)) % 7 + 7) % 7);
    };
    const relative = n => () => addDays(today, n);
    const monthEnd = () => mk(today.getFullYear(), today.getMonth() + 1, daysIn(today.getFullYear(), today.getMonth() + 1));
    const nextMonthEnd = () => { const [y, mo] = addMonths(today, 1); return mk(y, mo, daysIn(y, mo)); };
    const nextWeek = () => addDays(today, 7 - pyWeekday(today));

    add('(\\d{1,2})/(\\d{1,2})(?!\\d)', monthDay);
    add(`(${NUM})月(${NUM})[日號]?`, monthDay);
    add(`下個?月(${NUM})[日號]`, nextMonthDay);
    add(`(?<![月\\d/:])(${NUM})[日號](?!碼)`, thisMonthDay);
    add('(下下|下|這|本)?(週|周|禮拜|星期)([一二三四五六日天])', weekday);
    add('大後天', relative(3));
    add('(?<!大)後天', relative(2));
    add('明天|明日', relative(1));
    add('今天|今日', relative(0));
    add('下個?月底', nextMonthEnd);
    add('(?<!下)(?<!下個)月底', monthEnd);
    add('下(週|周|禮拜|星期)(?![一二三四五六日天])', nextWeek);
    if (!rules.length) return null;
    let best = rules[0];
    rules.forEach(r => {
      const len = r[1] - r[0], bestLen = best[1] - best[0];
      if (len > bestLen || (len === bestLen && r[0] < best[0])) best = r;
    });
    const [start, end, value] = best;
    const before = /^\s*(之前|以前|前)/.test(text.slice(end));
    return [value, start, end, before];
  }

  // ───────── 時間 ─────────
  function findTime(text) {
    let m = new RegExp('(?<!\\d)(\\d{1,2}):(\\d{2})(?!\\d)').exec(text);
    if (m) {
      let hour = +m[1];
      const minute = +m[2];
      if (hour < 24 && minute < 60) {
        if (hour >= 1 && hour <= 7) hour += 12;
        return [hour * 60 + minute, m.index, m.index + m[0].length];
      }
    }
    m = new RegExp(`(早上|上午|中午|下午|晚上)?\\s*(${NUM})\\s*點\\s*(半|(${NUM})\\s*分?)?`).exec(text);
    if (!m) return null;
    const period = m[1] || '';
    let hour = cnNumber(m[2]);
    if (hour === null || hour > 23) return null;
    const minute = m[3] === '半' ? 30 : (m[4] ? cnNumber(m[4]) : 0);
    if (minute === null || minute >= 60) return null;
    if ((period === '下午' || period === '晚上') && hour < 12) hour += 12;
    else if (period === '中午' && hour < 6) hour += 12;
    else if (!period && hour >= 1 && hour <= 7) hour += 12;
    return [hour * 60 + minute, m.index, m.index + m[0].length];
  }

  const minutesText = n => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
  function snapTime(minutes) {
    minutes = Math.round(minutes / 15) * 15;
    if (minutes < WORK_START || minutes > WORK_END) return ['', ''];
    return [minutesText(minutes), minutes + 30 <= WORK_END ? minutesText(minutes + 30) : ''];
  }

  // ───────── 整理文字 ─────────
  function tidy(text) {
    text = text.replace(/\s+/g, ' ');
    text = text.replace(/^[\s,，。、:：;；!！~～的]+|[\s,，。、:：;；!！~～]+$/g, '');
    return text.replace(FILLER_RE, '').replace(/^[ ，,]+|[ ，,]+$/g, '');
  }
  function removeSpans(text, spans) {
    [...spans].sort((a, b) => b[0] - a[0]).forEach(([s, e]) => { text = text.slice(0, s) + text.slice(e); });
    return text;
  }

  function parseQuickAdd(text, companies, today, nowMinutes) {
    today = today || new Date();
    today = mk(today.getFullYear(), today.getMonth() + 1, today.getDate());
    const original = normalize(text);
    const hints = [];
    const names = Object.fromEntries(companies.map(c => [c.id, c['名稱'] || '']));

    const hits = findCompanies(original, companies);
    const candidates = [...new Set(hits.map(h => h[0]))];
    const company = candidates.length === 1 ? candidates[0] : null;
    if (candidates.length > 1) hints.push('提到好幾間公司，選一間');

    const foundDate = findDate(original, today);
    const foundTime = findTime(original);
    const negative = NEGATIVE_RE.test(original);
    const spans = hits.map(h => [h[1], h[2]]);
    let date = null, before = false;
    if (foundDate) {
      let ds, de;
      [date, ds, de, before] = foundDate;
      spans.push([ds, de + /^\s*(之前|以前|前)?/.exec(original.slice(de))[0].length]);
    }
    let start = '', end = '';
    if (foundTime) {
      [start, end] = snapTime(foundTime[0]);
      spans.push([foundTime[1], foundTime[2]]);
      if (!start) hints.push('時間不在上班時間（08:30～17:30），先沒填');
    }
    const dateTimeSpans = spans.slice(hits.length);
    const companySaid = hits.some(h => /^\s*(有)?(說|回|講|答應)/.test(original.slice(h[2])));

    let kind;
    if (candidates.length && (PAST_RE.test(original) || companySaid)) kind = 'log';
    else if (candidates.length && (DEADLINE_RE.test(original) || (date && before))) kind = 'deadline';
    else if ((date || foundTime || FUTURE_RE.test(original)) && !negative) kind = 'todo';   // 「不用催了」不是要做的事
    else kind = 'note';

    let follow = null, content;
    const who = company ? names[company] || '' : '';
    if (kind === 'log') {
      content = original;
      if (date && iso(date) > iso(today) && !negative) {
        follow = { date: iso(date), content: who ? `追 ${who}` : `追蹤：${original}` };
      }
      date = today; start = ''; end = '';
    } else if (kind === 'deadline') {
      const rest = tidy(removeSpans(original, spans));
      content = rest.replace(/^(要|得|需要|必須)/, '').trim() || rest;
      if (!date) { date = today; hints.push('沒寫日期，先放今天'); }
    } else if (kind === 'todo') {
      content = tidy(removeSpans(original, dateTimeSpans));
      if (!date) { date = today; hints.push('沒寫日期，先放今天'); }
    } else {
      content = original;
      date = null; start = ''; end = '';
    }
    return {
      type: kind, company, candidates, date: date ? iso(date) : null, start, end,
      content: content || original, follow, hints,
    };
  }

  global.parseQuickAdd = parseQuickAdd;

  // ───────── 測試：node quickadd.js ─────────
  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    const suite = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'quick_add_cases.json'), 'utf8'));
    const [y, m, d] = suite.today.split('-').map(Number);
    let failed = 0;
    suite.cases.forEach(c => {
      const got = parseQuickAdd(c.text, suite.companies, new Date(y, m - 1, d));
      const wrong = Object.entries(c.expect).filter(([k, v]) => JSON.stringify(got[k]) !== JSON.stringify(v));
      if (wrong.length) {
        failed++;
        console.log(`✗ ${c.text}\n    ${wrong.map(([k, v]) => `${k}: 得到 ${JSON.stringify(got[k])}，應該 ${JSON.stringify(v)}`).join('；')}`);
      }
    });
    console.log(`${suite.cases.length - failed}/${suite.cases.length} 通過`);
    process.exit(failed ? 1 : 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
