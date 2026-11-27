// 焙子月報（成績單）：從現有資料算出某個月的成績，不另外存資料。
// 規則跟電腦版 month_report.py 一樣，改的時候兩邊一起改，改完跑：
//   node monthreport.js       （手機版）
//   python month_report.py    （電腦版，在 OneDrive\Desktop）
// 兩邊都用 month_report_cases.json 比對。各欄位的意思見 month_report.py 開頭的說明。
(function (global) {
  'use strict';

  // (完成率至少, 做完至少幾件, key, 名稱, 圖示)
  const REPORT_TITLES = [
    [95, 10, 'master', '葵花籽大師', '🌻'],
    [80, 5, 'star', '認真小倉鼠', '⭐'],
    [60, 1, 'effort', '努力中的焙子', '🐹'],
    [0, 0, 'cheer', '下個月加油', '💪'],
  ];
  const pad = n => String(n).padStart(2, '0');

  function doneDay(item, fallback) {
    const mark = item['修改標記'] || {};
    return mark['動作'] === '完成' && (mark['時間'] || '').length >= 10 ? mark['時間'].slice(0, 10) : fallback;
  }

  function monthReport(companies, todos, monthKey, today) {
    today = today || new Date();
    const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    let due = 0, done = 0, deadlinesDone = 0, onTime = 0, onTimeKnown = 0, todosDone = 0, logs = 0, monthlyDone = 0;
    const busy = new Map();
    const active = new Set();
    const bump = day => busy.set(day, (busy.get(day) || 0) + 1);

    function countItem(date, finished, item, companyId, isDeadline) {
      if (!date.startsWith(monthKey)) return;
      if (date <= todayIso) { due++; if (finished) done++; }
      if (!finished) return;
      if (date > todayIso) { done++; due++; }   // 還沒到期就先做完了：算在完成裡，分母也加上
      bump(doneDay(item, date));
      if (companyId) active.add(companyId);
      if (isDeadline) {
        deadlinesDone++;
        const mark = item['修改標記'] || {};
        if (mark['動作'] === '完成' && (mark['時間'] || '').length >= 10) {
          onTimeKnown++;
          if (mark['時間'].slice(0, 10) <= date) onTime++;
        }
      } else {
        todosDone++;
      }
    }

    companies.forEach(company => {
      const cid = company.id;
      (company['截止日期'] || []).forEach(item => countItem(item['日期'] || '', item['完成'], item, cid, true));
      (company['催件紀錄'] || []).forEach(log => {
        const when = log['時間'] || '';
        if (when.startsWith(monthKey)) { logs++; bump(when.slice(0, 10)); active.add(cid); }
      });
      const progress = (company['月度進度'] || {})[monthKey] || {};
      const checked = Object.values(progress).filter(Boolean).length;
      if (checked) { monthlyDone += checked; active.add(cid); }
    });
    todos.forEach(todo => countItem(todo['日期'] || '', todo['完成'], todo, null, false));

    const rate = due ? pyRound(done * 100 / due) : null;
    const onTimeRate = onTimeKnown ? pyRound(onTime * 100 / onTimeKnown) : null;
    let busiest = null;
    [...busy.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 1)
      .forEach(([date, count]) => { busiest = { date, count }; });
    const total = deadlinesDone + todosDone + logs + monthlyDone;
    const score = rate !== null ? rate : (total >= 10 ? 100 : total ? 80 : 0);
    const [, , key, name, emoji] = REPORT_TITLES.find(([floor, minTotal]) => score >= floor && total >= minTotal);
    return {
      month: monthKey, due, done, rate,
      deadlines_done: deadlinesDone, on_time: onTime, on_time_known: onTimeKnown, on_time_rate: onTimeRate,
      todos_done: todosDone, logs, monthly_done: monthlyDone, companies: active.size, busiest, total,
      title: { key, name, emoji },
    };
  }

  // Python 的 round 是「銀行家捨入」（2.5→2），JS 是四捨五入（2.5→3）：只有剛好 .5 時會不一樣，
  // 完成率是整數百分比，done*100/due 剛好 .5 的情況要特別處理才會一致
  function pyRound(x) {
    const f = Math.floor(x), diff = x - f;
    if (Math.abs(diff - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
    return Math.round(x);
  }

  function shiftMonthKey(monthKey, delta) {
    const [y, m] = monthKey.split('-').map(Number);
    const i = y * 12 + m - 1 + delta;
    return `${Math.floor(i / 12)}-${pad(i % 12 + 1)}`;
  }

  function reportComment(report, previous) {
    if (!report.total) return '這個月還沒有完成的事～焙子在旁邊陪你，慢慢來 🌱';
    const parts = [];
    const diff = previous && previous.total ? report.total - previous.total : null;
    if (diff !== null && diff > 0) parts.push(`比上個月多做了 ${diff} 件`);
    else if (diff !== null && diff < 0) parts.push('這個月比較輕鬆一點');
    if (report.on_time_rate === 100 && report.on_time_known >= 3) parts.push('截止日期全部準時完成');
    else if (report.on_time_rate !== null && report.on_time_rate >= 80) parts.push(`準時率有 ${report.on_time_rate}%`);
    if (report.busiest && report.busiest.count >= 5) {
      const d = report.busiest.date;
      parts.push(`${+d.slice(5, 7)}/${+d.slice(8)} 那天一口氣做了 ${report.busiest.count} 件`);
    }
    const lead = parts.length ? parts.join('，') : `這個月做完了 ${report.total} 件事`;
    return lead + '，辛苦了！焙子幫你拍拍～';
  }

  global.monthReport = monthReport;
  global.reportComment = reportComment;
  global.shiftMonthKey = shiftMonthKey;

  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    const suite = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'month_report_cases.json'), 'utf8'));
    const [y, m, d] = suite.today.split('-').map(Number);
    const today = new Date(y, m - 1, d);
    let failed = 0;
    suite.cases.forEach(c => {
      const got = monthReport(suite.companies, suite.todos, c.month, today);
      got.comment = reportComment(got, monthReport(suite.companies, suite.todos, shiftMonthKey(c.month, -1), today));
      const wrong = Object.entries(c.expect).filter(([k, v]) => JSON.stringify(got[k]) !== JSON.stringify(v));
      if (wrong.length) {
        failed++;
        console.log(`✗ ${c.month}：${wrong.map(([k, v]) => `${k} 得到 ${JSON.stringify(got[k])}，應該 ${JSON.stringify(v)}`).join('；')}`);
      }
    });
    console.log(`${suite.cases.length - failed}/${suite.cases.length} 通過`);
    process.exit(failed ? 1 : 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
