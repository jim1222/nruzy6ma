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
  // 節日整套配色（說明在 theme_rules.py）
  const HOLIDAY_PALETTE_KEYS = ['main', 'main_light', 'second', 'second_light', 'title', 'sky_top', 'sky_bottom', 'glow1', 'glow2', 'glow3'];
  const HOLIDAY_PALETTES = {
    newyear: ['#F28CB1', '#FFE3EC', '#E2B064', '#FFF1D6', '#B0803A', '#FFF0F4', '#FFF8EC', '#FFD3E2', '#FFE7B8', '#F3E4FF'],
    lunar: ['#E0656A', '#FFE1DC', '#D9A441', '#FFF0D2', '#B5453F', '#FFEDE6', '#FFF7EA', '#FFC9C2', '#FFE2A8', '#FFD9CF'],
    valentine: ['#F07AA0', '#FFE0EA', '#B9A1F0', '#EEE7FF', '#C04F7C', '#FFECF3', '#F7F0FF', '#FFC7DA', '#E3D6FF', '#FFDDE8'],
    dragonboat: ['#5DB585', '#DDF3E4', '#C9A86A', '#F5EEDC', '#3E8A60', '#E8F7EE', '#FBF7EC', '#C6EED6', '#E9F2C9', '#D6EFE6'],
    midautumn: ['#E9A94A', '#FFF1D6', '#7E86C9', '#E6E8FA', '#5A62A8', '#FFF4DC', '#EEF0FB', '#FFE2A6', '#D9DCF7', '#FFEFD0'],
    halloween: ['#EE8D48', '#FFE6D2', '#9A7BD0', '#EDE5FA', '#7656B0', '#FFEBDD', '#F1EAFB', '#FFD2AE', '#DCCEF6', '#FFE3C9'],
    christmas: ['#E26D70', '#FFE2E2', '#5FAE85', '#DDF2E5', '#3F8A64', '#EAF6EF', '#FFF1F1', '#FFD0D0', '#C8EBD6', '#FFF0D8'],
  };
  function holidayPalette(key) {
    const colors = HOLIDAY_PALETTES[key];
    return colors ? Object.fromEntries(HOLIDAY_PALETTE_KEYS.map((k, i) => [k, colors[i]])) : null;
  }
  const FIXED_HOLIDAYS = { '01-01': 'newyear', '02-14': 'valentine', '10-31': 'halloween', '12-24': 'christmas', '12-25': 'christmas' };
  const LUNAR_NEW_YEAR = { 2027: '2027-02-06', 2028: '2028-01-26', 2029: '2029-02-13', 2030: '2030-02-03' };
  const DRAGON_BOAT = ['2027-06-09', '2028-05-28', '2029-06-16', '2030-06-05'];
  const MID_AUTUMN = ['2027-09-15', '2028-10-03', '2029-09-22', '2030-09-12'];

  const PERIODS = { morning: '早上', noon: '中午', afternoon: '下午', night: '晚上' };
  const PERIOD_GREETINGS = {
    morning: '早安～今天也一起加油 ☀️',
    noon: '中午了，記得好好吃飯 🍱',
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
    if (hm >= 300 && hm < 660) return 'morning';
    if (hm >= 660 && hm < 840) return 'noon';
    if (hm >= 840 && hm < 1080) return 'afternoon';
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

  // ── 天氣（台北，Open-Meteo 的 WMO 天氣代碼；說明在 theme_rules.py）──
  const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=25.04&longitude=121.53&current=weather_code,temperature_2m&timezone=Asia%2FTaipei';
  const WEATHER_REFRESH_MINUTES = 30;
  const WEATHER_NAMES = { clear: '晴天', cloudy: '多雲', fog: '起霧', rain: '下雨', storm: '雷雨', snow: '下雪' };
  const WEATHER_GREETINGS = {
    rain: '外面下雨了，記得帶傘 ☔',
    storm: '外面在打雷，待在室內喝杯熱茶 ⛈️',
    snow: '下雪了！穿暖一點 ⛄',
    fog: '外面霧濛濛的，路上小心 🌫️',
  };

  function weatherKind(code) {
    if (code === null || code === undefined) return 'clear';
    code = Math.trunc(+code);
    if (code === 0 || code === 1) return 'clear';
    if (code === 2 || code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'cloudy';
  }

  function greeting(now, weather = null) {
    const h = holidayOn(now);
    if (h) return HOLIDAYS[h][1];
    if (WEATHER_GREETINGS[weather]) return WEATHER_GREETINGS[weather];
    return PERIOD_GREETINGS[periodOf(now)];
  }

  // ── 喝水、吃藥提醒（規則說明在 theme_rules.py）──
  const WATER_FIRST = 9 * 60 + 15, WATER_LAST = 17 * 60 + 30, WATER_EVERY = 45;
  const WATER_SLOTS = [];
  for (let m = WATER_FIRST; m <= WATER_LAST; m += WATER_EVERY) WATER_SLOTS.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  const MEDICINE_WEEKDAYS = [1, 3, 5];   // 星期一、三、五（JS getDay）
  const MEDICINE_TIME = '09:00';
  const SNOOZE_MINUTES = 10;
  const REMINDER_TEXT = {
    water: ['喝水時間到了～', '焙子幫你倒好水了，喝一口再繼續吧 💧', '喝了'],
    medicine: ['記得吃藥喔！', '今天是吃藥的日子，焙子提醒你 💊', '吃了'],
  };
  const hmOf = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  function waterSlot(now) {
    const hm = now.getHours() * 60 + now.getMinutes();
    for (const slot of [...WATER_SLOTS].reverse()) {
      const m = +slot.slice(0, 2) * 60 + +slot.slice(3);
      if (m <= hm && hm < m + WATER_EVERY) return slot;
    }
    return null;
  }

  function reminderDue(now, waterDone, medicineDates, snooze) {
    const hm = hmOf(now);
    if (MEDICINE_WEEKDAYS.includes(now.getDay()) && hm >= MEDICINE_TIME && !medicineDates.includes(iso(now))
      && hm >= (snooze.medicine || '')) return 'medicine';
    const slot = now.getDay() >= 1 && now.getDay() <= 5 ? waterSlot(now) : null;   // 只有星期一到五
    if (slot && !waterDone.includes(slot) && hm >= (snooze.water || '')) return 'water';
    return null;
  }

  function snoozeUntil(now) {
    const later = new Date(now.getTime() + SNOOZE_MINUTES * 60000);
    return later.getDate() !== now.getDate() ? '23:59' : hmOf(later);
  }

  const api = { holidayPalette, WEATHER_URL, WEATHER_REFRESH_MINUTES, WEATHER_NAMES, weatherKind, WATER_SLOTS, REMINDER_TEXT, waterSlot, reminderDue, snoozeUntil, HOLIDAYS, PERIODS, TIME_EVENTS, holidayOn, periodOf, rainbowTime, eventsToday, dueEvent, eventMessage, greeting };
  global.ThemeRules = api;

  if (typeof module !== 'undefined' && require.main === module) {
    const cases = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'theme_rules_cases.json'), 'utf8'));
    let fails = 0;
    for (const c of cases) {
      const [d, t] = c.now.split('T');
      const now = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +t.slice(0, 2), +t.slice(3, 5));
      const got = { holiday: holidayOn(now), period: periodOf(now), rainbow: rainbowTime(now), due: dueEvent(now, c.seen || []), greeting: greeting(now, c.weather || null) };
      if ('code' in c) got.kind = weatherKind(c.code);
      if (c.reminder) {
        got.reminder = reminderDue(now, c.reminder.water, c.reminder.medicine, c.reminder.snooze);
        got.slot = waterSlot(now);
      }
      if (JSON.stringify(got) !== JSON.stringify(c.expect)) {
        fails++;
        console.log('✗', c.now, '\n  得到', JSON.stringify(got), '\n  應該', JSON.stringify(c.expect));
      }
    }
    console.log(`${cases.length - fails}/${cases.length} 通過`);
    process.exit(fails ? 1 : 0);
  }
})(typeof window !== 'undefined' ? window : globalThis);
