// 2.0 特效的規則：節日、時段、時間事件、招呼語。跟電腦版 theme_rules.py 一模一樣（說明寫在那邊），改的時候兩邊一起改，改完跑：
//   node themerules.js        （手機版）
//   python theme_rules.py     （電腦版，在 OneDrive\Desktop）
// 兩邊都用 theme_rules_cases.json 比對。
(function (global) {
  'use strict';

  const HOLIDAYS = {
    newyear: ['元旦', '新年快樂！今年也請多指教 🎉', '#FF8FB1', '#FFE3EC'],
    lunar: ['春節', '新年快樂～恭喜發財 🧧', '#F06A6A', '#FFE1DC'],
    valentine: ['情人節', '情人節快樂，焙子愛你 💕', '#FF85A8', '#FFE0EA'],
    dragonboat: ['端午節', '端午節快樂，記得吃粽子 🐉', '#6CC08F', '#DDF3E4'],
    midautumn: ['中秋節', '中秋節快樂，月圓人團圓 🥮', '#F2B65A', '#FFF1D6'],
    halloween: ['萬聖節', '不給糖就搗蛋～萬聖節快樂 🎃', '#F59A55', '#FFE6D2'],
    christmas: ['聖誕節', '聖誕快樂～焙子送你一棵樹 🎄', '#F2777A', '#E3F4E6'],
  };
  const FIXED_HOLIDAYS = { '01-01': 'newyear', '02-14': 'valentine', '10-31': 'halloween', '12-24': 'christmas', '12-25': 'christmas' };
  const LUNAR_NEW_YEAR = { 2027: '2027-02-06', 2028: '2028-01-26', 2029: '2029-02-13', 2030: '2030-02-03' };
  const DRAGON_BOAT = ['2027-06-09', '2028-05-28', '2029-06-16', '2030-06-05'];
  const MID_AUTUMN = ['2027-09-15', '2028-10-03', '2029-09-22', '2030-09-12'];

  const PERIODS = { morning: '晨光', afternoon: '下午', night: '晚上' };
  const PERIOD_GREETINGS = {
    morning: '早安～今天也一起加油 ☀️',
    afternoon: '午安～喝口水休息一下 🧋',
    night: '晚上了，辛苦了一整天 🌙',
  };
  const TIME_EVENTS = [
    ['sunrise', '06:30', 60, '太陽出來囉，早安 🌅'],
    ['breakfast', '08:30', 30, '早餐吃了嗎？焙子在啃葵瓜子 🥪'],
    ['work', '09:00', 30, '開工囉！今天也一起加油 💪'],
    ['lunch', '12:00', 60, '午餐時間到～先去吃飯吧 🍱'],
    ['tea', '13:30', 60, '星期四下午茶時間，來杯奶茶 🧋'],   // 只有星期四
    ['sunset', '17:00', 30, '夕陽好漂亮 🌇'],
    ['offwork', '17:30', 60, '下班囉！今天辛苦了 🎉'],
    ['meteor', '20:00', 120, '有流星！快許願 🌠'],
    ['goodnight', '22:30', 90, '晚安～螢火蟲來陪你 ✨'],
  ];
  const RAINBOW_MESSAGE = '出現彩虹了！今天會有好事 🌈';
  const RAINBOW_WINDOW = 60;

  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  function holidayOn(day) {
    const md = `${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    if (FIXED_HOLIDAYS[md]) return FIXED_HOLIDAYS[md];
    const lunar = LUNAR_NEW_YEAR[day.getFullYear()];
    if (lunar) {
      const start = new Date(+lunar.slice(0, 4), +lunar.slice(5, 7) - 1, +lunar.slice(8, 10) - 1);
      const diff = Math.round((midnight(day) - start) / 86400000);
      if (diff >= 0 && diff <= 4) return 'lunar';
    }
    if (DRAGON_BOAT.includes(iso(day))) return 'dragonboat';
    if (MID_AUTUMN.includes(iso(day))) return 'midautumn';
    return null;
  }

  function periodOf(now) {
    const hm = now.getHours() * 60 + now.getMinutes();
    if (hm >= 300 && hm < 720) return 'morning';
    if (hm >= 720 && hm < 1080) return 'afternoon';
    return 'night';
  }

  const dayNumber = d => d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();

  function rainbowTime(day) {
    const n = dayNumber(day);
    if ((n * 2654435761) % 4294967296 % 7 !== 0) return null;
    const minutes = 600 + (n * 40503) % 360;
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }

  function eventsToday(day) {
    // 下午茶只有星期四（她們星期四才有下午茶）
    const events = TIME_EVENTS.filter(e => e[0] !== 'tea' || day.getDay() === 4);
    const rt = rainbowTime(day);
    if (rt) events.push(['rainbow', rt, RAINBOW_WINDOW, RAINBOW_MESSAGE]);
    // 跟 Python 的 sorted 一樣是穩定排序，同一時間保持原本順序
    return events.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  }

  function dueEvent(now, seen) {
    const hm = now.getHours() * 60 + now.getMinutes();
    let due = null;
    for (const [key, start, windowMin] of eventsToday(now)) {
      const s = +start.slice(0, 2) * 60 + +start.slice(3);
      if (s <= hm && hm < s + windowMin && !seen.includes(key)) due = key;
    }
    return due;
  }

  function eventMessage(key, day) {
    const e = eventsToday(day).find(x => x[0] === key);
    return e ? e[3] : '';
  }

  function greeting(now) {
    const h = holidayOn(now);
    return h ? HOLIDAYS[h][1] : PERIOD_GREETINGS[periodOf(now)];
  }

  const api = { HOLIDAYS, PERIODS, TIME_EVENTS, holidayOn, periodOf, rainbowTime, eventsToday, dueEvent, eventMessage, greeting };
  global.ThemeRules = api;

  if (typeof module !== 'undefined' && require.main === module) {
    const cases = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'theme_rules_cases.json'), 'utf8'));
    let fails = 0;
    for (const c of cases) {
      const [d, t] = c.now.split('T');
      const now = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +t.slice(0, 2), +t.slice(3, 5));
      const got = { holiday: holidayOn(now), period: periodOf(now), rainbow: rainbowTime(now), due: dueEvent(now, c.seen || []), greeting: greeting(now) };
      if (JSON.stringify(got) !== JSON.stringify(c.expect)) {
        fails++;
        console.log('✗', c.now, '\n  得到', JSON.stringify(got), '\n  應該', JSON.stringify(c.expect));
      }
    }
    console.log(`${cases.length - fails}/${cases.length} 通過`);
    process.exit(fails ? 1 : 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
