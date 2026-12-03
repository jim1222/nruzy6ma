// 2.0 特效（畫面的部分）：背景氛圍、飄落物、節日裝扮、時間事件動畫。規則（節日、時段、事件時間）在 themerules.js。
// 要比 app.js 晚載入（用到 app.js 的 state、toast）。
// 預覽：網址加 ?fx=1 右上角出現預覽面板，可以切節日／時段、直接播每個事件（她平常用的網址不會出現）。
(function () {
  'use strict';
  const TR = window.ThemeRules;
  const params = new URLSearchParams(location.search);
  const PREVIEW = params.get('fx') === '1';
  const SEEN_KEY = 'bookkeeping-fx-seen';
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fake = { date: null, time: null, weather: null };   // 預覽面板假裝的日期／時間／天氣

  const pad = n => String(n).padStart(2, '0');
  function now() {
    const d = new Date();
    if (fake.date) d.setFullYear(+fake.date.slice(0, 4), +fake.date.slice(5, 7) - 1, +fake.date.slice(8, 10));
    if (fake.time) d.setHours(+fake.time.slice(0, 2), +fake.time.slice(3, 5));
    return d;
  }
  const todayIso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const rand = (a, b) => a + Math.random() * (b - a);
  const el = (cls, parent, html = '') => {
    const e = document.createElement('div');
    e.className = cls;
    if (html) e.innerHTML = html;
    parent.appendChild(e);
    return e;
  };

  // ── 背景：天空漸層＋柔光＋月亮＋光塵＋飄落物＋細顆粒 ──
  const bg = el('fx-bg', document.body);
  document.body.prepend(bg);
  el('fx-sky', bg);
  for (let i = 1; i <= 3; i++) el(`fx-glow g${i}`, bg);
  el('fx-moon', bg);
  el('fx-paws', bg);
  const weatherLayer = el('fx-weather', bg);
  const dust = el('fx-dust', bg);
  const fall = el('fx-fall', bg);
  el('fx-grain', bg);
  for (let i = 0; i < 14; i++) {
    const s = el('fx-mote', dust);
    s.style.cssText = `left:${rand(2, 98)}%;top:${rand(4, 96)}%;animation-duration:${rand(5, 11)}s;animation-delay:${-rand(0, 10)}s;--sz:${rand(2, 4.5)}px`;
  }

  function buildFall(holiday) {
    fall.innerHTML = '';
    if (reduceMotion) return;
    // 平常日：瓜子是背景浮水印（.fx-paws），這裡只放幾顆慢慢上飄的泡泡。
    // 節日：遠景（小、模糊、慢、淡）＋近景（大、清楚、會翻面），數量少、不吵。
    const items = holiday
      ? [...Array.from({ length: 6 }, () => ({ img: `art/holiday/${holiday}_fall.png`, size: rand(12, 16), far: true })),
        ...Array.from({ length: 4 }, () => ({ img: `art/holiday/${holiday}_fall.png`, size: rand(22, 28) }))]
      : Array.from({ length: 5 }, () => ({ bubble: true, size: rand(10, 24) }));
    for (const it of items) {
      const wrap = el(`fx-drop${it.bubble ? ' bubble' : ''}${it.far ? ' far' : ''}`, fall);
      const dur = it.bubble ? rand(18, 28) : it.far ? rand(26, 34) : rand(15, 21);
      wrap.style.cssText = `left:${rand(0, 96)}%;animation-duration:${dur}s;animation-delay:${-rand(0, dur)}s`;
      const inner = el('fx-sway', wrap);
      inner.style.animationDuration = `${rand(3.5, 6)}s`;
      if (it.bubble) inner.innerHTML = `<i style="width:${it.size}px;height:${it.size}px"></i>`;
      else inner.innerHTML = `<img src="${it.img}" alt="" style="width:${it.size}px;animation-duration:${rand(4, 7)}s;animation-delay:${-rand(0, 6)}s">`;
    }
  }

  // ── 天氣（台北，Open-Meteo；30 分鐘抓一次，存在這支手機）──
  const WEATHER_KEY = 'bookkeeping-weather';
  let weatherData = (() => { try { return JSON.parse(localStorage.getItem(WEATHER_KEY) || 'null'); } catch (e) { return null; } })();
  function weatherNow() { return fake.weather || (weatherData ? TR.weatherKind(weatherData.code) : 'clear'); }
  async function refreshWeather() {
    if (weatherData && Date.now() - weatherData.t < TR.WEATHER_REFRESH_MINUTES * 60000) return;
    try {
      const resp = await fetch(TR.WEATHER_URL);
      if (!resp.ok) return;
      const cur = (await resp.json()).current || {};
      weatherData = { t: Date.now(), code: cur.weather_code, temp: cur.temperature_2m };
      try { localStorage.setItem(WEATHER_KEY, JSON.stringify(weatherData)); } catch (e) { /* 下次再抓 */ }
      applied = null;
      applyTheme();
    } catch (e) { /* 離線就維持上次的天氣 */ }
  }

  function buildWeather(weather, period) {
    weatherLayer.innerHTML = '';
    if (reduceMotion) return;
    if (weather === 'rain' || weather === 'storm') {
      for (let i = 0; i < (weather === 'storm' ? 30 : 20); i++) {
        const d = el('fx-raindrop', weatherLayer);
        const dur = rand(0.9, 1.5);
        d.style.cssText = `left:${rand(-10, 105)}%;animation-duration:${dur}s;animation-delay:${-rand(0, dur)}s;height:${rand(12, 22)}px`;
      }
      if (weather === 'storm') el('fx-flash', weatherLayer);
    } else if (weather === 'snow') {
      for (let i = 0; i < 26; i++) {
        const d = el('fx-snow', weatherLayer);
        const dur = rand(8, 16);
        d.style.cssText = `left:${rand(0, 100)}%;animation-duration:${dur}s,${rand(2, 4)}s;animation-delay:${-rand(0, dur)}s,0s;--sz:${rand(4, 9)}px`;
      }
    } else if (weather === 'clear' && period === 'night') {
      for (let i = 0; i < 12; i++) {
        const d = el('fx-star', weatherLayer, '<img src="art/fx2/star.png" alt="">');
        d.style.cssText = `left:${rand(2, 96)}%;top:${rand(2, 55)}%;animation-duration:${rand(3, 6)}s;animation-delay:${-rand(0, 6)}s;--sz:${rand(7, 14)}px`;
      }
    } else if (weather === 'clear') {
      el('fx-sunrays', weatherLayer);
    }
    if (weather === 'cloudy' || weather === 'rain' || weather === 'storm' || weather === 'fog') {
      for (let i = 0; i < (weather === 'cloudy' ? 5 : 3); i++) {
        const c = el('fx-cloud', weatherLayer);
        const dur = rand(60, 110);
        c.style.cssText = `top:${rand(2, 45)}%;animation-duration:${dur}s;animation-delay:${-rand(0, dur)}s;--sc:${rand(0.7, 1.4)}`;
      }
    }
    if (weather === 'fog') { el('fx-fog', weatherLayer); el('fx-fog f2', weatherLayer); }
  }

  // ── 動態島：左邊時段（早上／中午／下午／晚上）、斜切右邊天氣 ──
  // 圖示是 make_fx2_art.py 畫的（兩個平台共用），不用系統 emoji
  const island = el('island', document.querySelector('.topbar') || document.body);
  island.innerHTML = '<div class="island-time"><img class="island-icon" alt=""><b class="island-clock"></b><small class="island-period"></small></div>'
    + '<i class="island-dot"></i>'
    + '<div class="island-weather"><img class="island-icon" alt=""><b class="island-temp"></b><small class="island-wname"></small></div>';
  function updateIsland() {
    const n = now();
    const period = TR.periodOf(n), weather = weatherNow();
    island.dataset.period = period;
    island.dataset.weather = weather;
    const setIcon = (img, src) => { if (!img.src.endsWith(src)) img.src = src; };
    setIcon(island.querySelector('.island-time .island-icon'), `art/fx2/p_${period}.png`);
    island.querySelector('.island-clock').textContent = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
    island.querySelector('.island-period').textContent = TR.PERIODS[period];
    const w = weatherData && !fake.weather && typeof weatherData.temp === 'number';
    setIcon(island.querySelector('.island-weather .island-icon'), `art/fx2/w_${weather === 'clear' && period === 'night' ? 'clear_night' : weather}.png`);
    island.querySelector('.island-temp').textContent = w ? `${Math.round(weatherData.temp)}°` : '';
    island.querySelector('.island-wname').textContent = TR.WEATHER_NAMES[weather];
  }

  // ── 節日／時段：換主色、頭像、招呼語 ──
  let applied = null;
  function applyTheme() {
    const n = now();
    const holiday = TR.holidayOn(n);
    const period = TR.periodOf(n);
    const weather = weatherNow();
    updateIsland();
    const key = `${holiday}|${period}|${weather}`;
    if (key === applied) return;
    const holidayChanged = !applied || applied.split('|')[0] !== String(holiday);
    applied = key;
    document.body.dataset.period = period;
    document.body.dataset.weather = weather;
    document.body.dataset.holiday = holiday || '';
    buildWeather(weather, period);
    const root = document.documentElement.style;
    // 節日：整個介面換成那個節日的配色（主色取代粉色、輔色取代藍色，天空和光暈也換）
    const HOLIDAY_VARS = {
      '--pink-dark': 'main', '--pink': 'main_light', '--selected': 'main_light',
      '--blue-dark': 'second', '--blue': 'second_light', '--panel-border': 'second_light', '--blue-text': 'title',
      '--hol-sky1': 'sky_top', '--hol-sky2': 'sky_bottom', '--hol-g1': 'glow1', '--hol-g2': 'glow2', '--hol-g3': 'glow3',
    };
    const palette = holiday && TR.holidayPalette(holiday);
    for (const [v, k] of Object.entries(HOLIDAY_VARS)) {
      if (palette) root.setProperty(v, palette[k]); else root.removeProperty(v);
    }
    const logo = document.querySelector('.topbar .logo');
    if (logo) logo.src = holiday ? `art/holiday/${holiday}_avatar.png` : 'art/avatar.png';
    if (holidayChanged) buildFall(holiday);
    updateGreeting();
  }

  // 總覽、每日待辦的副標題換成焙子的招呼語（其他分頁照舊說明這頁是做什麼的）
  function updateGreeting() {
    const sub = document.getElementById('topbar-sub');
    if (!sub || typeof ui === 'undefined') return;
    if (ui.tab === 'todo' || ui.tab === 'overview') sub.textContent = TR.greeting(now(), weatherNow());
  }

  // ── 時間事件 ──
  const layer = el('fx-event', document.body);

  function doneToday() {
    if (typeof state === 'undefined') return 0;
    const today = todayIso(new Date());
    const isDone = x => x['完成'] && ((x['完成時間'] || '').slice(0, 10) === today
      || (!x['完成時間'] && (x['修改標記'] || {})['動作'] === '完成' && (x['修改標記']['時間'] || '').slice(0, 10) === today));
    return state.todos.filter(isDone).length
      + state.companies.reduce((n, c) => n + (c['截止日期'] || []).filter(isDone).length, 0);
  }

  const SCENES = {
    sunrise(box) { el('ev-warm', box); el('ev-sun rise', box); },
    sunset(box) { el('ev-warm dusk', box); el('ev-sun set', box); },
    breakfast(box) { floaters(box, ['sandwich', 'glass_of_milk', 'croissant', 'sunflower'], 'up'); },
    lunch(box) { floaters(box, ['bento_box', 'rice_ball', 'steaming_bowl', 'rice_ball'], 'drop'); },
    tea(box) { floaters(box, ['bubble_tea', 'shortcake', 'hot_beverage', 'bubble_tea'], 'up'); },
    work(box) { baozi(box, '開工囉！💪'); },
    offwork(box) {
      const n = doneToday();
      baozi(box, n ? `今天完成 ${n} 件！` : '下班囉～'); confetti(box);
    },
    rainbow(box) { el('ev-rainbow', box); },
    water(box) { glowDots(box, ['bokeh_blue', 'bokeh_mint', 'bokeh_blue'], 'star_mint'); },
    medicine(box) { glowDots(box, ['bokeh_pink', 'bokeh_pink', 'bokeh_blue'], 'star_pink'); },
    meteor(box) {
      el('ev-night', box);
      for (let i = 0; i < 5; i++) {
        const m = el('ev-meteor', box);
        m.style.cssText = `top:${rand(4, 40)}%;left:${rand(30, 100)}%;animation-delay:${i * 0.7 + rand(0, 0.4)}s`;
      }
    },
    goodnight(box) {
      el('ev-night', box);
      for (let i = 0; i < 22; i++) {
        const f = el('ev-firefly', box);
        f.style.cssText = `left:${rand(4, 96)}%;top:${rand(20, 95)}%;animation-duration:${rand(3, 6)}s,${rand(1.4, 2.6)}s;animation-delay:${-rand(0, 3)}s,${-rand(0, 2)}s`;
      }
    },
  };
  function floaters(box, names, mode) {
    names.forEach((name, i) => {
      const f = el(`ev-float ${mode}`, box, `<img src="art/fx/${name}.png" alt="">`);
      f.style.cssText = `left:${12 + i * 21 + rand(-4, 4)}%;animation-delay:${i * 0.35}s;--sz:${rand(40, 52)}px`;
    });
  }
  // 喝水／吃藥：柔焦光點從下面慢慢浮上來，幾顆星芒輕輕閃
  function glowDots(box, dots, star) {
    for (let i = 0; i < 9; i++) {
      const d = el('ev-bokeh', box, `<img src="art/fx2/${dots[i % dots.length]}.png" alt="">`);
      d.style.cssText = `left:${rand(4, 92)}%;animation-delay:${rand(0, 1.6)}s;animation-duration:${rand(5, 6.5)}s;--sz:${rand(26, 60)}px`;
    }
    for (let i = 0; i < 4; i++) {
      const d = el('ev-twinkle', box, `<img src="art/fx2/${star}.png" alt="">`);
      d.style.cssText = `left:${rand(8, 90)}%;top:${rand(10, 70)}%;animation-delay:${0.6 + i * 0.9}s;--sz:${rand(16, 26)}px`;
    }
  }
  function baozi(box, text) {
    const b = el('ev-baozi', box, `<div class="ev-bubble">${text}</div><img src="${document.querySelector('.topbar .logo')?.src || 'art/avatar.png'}" alt="">`);
    return b;
  }
  function confetti(box) {
    const colors = ['#FF93B3', '#7FCBEE', '#7FDDB8', '#B9A6FF', '#FFD66B'];
    for (let i = 0; i < 40; i++) {
      const c = el('ev-confetti', box);
      c.style.cssText = `left:${rand(0, 100)}%;background:${colors[i % 5]};animation-delay:${rand(0, 0.8)}s;animation-duration:${rand(2.2, 3.6)}s;transform:rotate(${rand(0, 360)}deg)`;
    }
  }

  let playing = null;
  function playEvent(key) {
    const scene = SCENES[key];
    if (!scene) return;
    const msg = TR.REMINDER_TEXT[key] ? '' : TR.eventMessage(key, now()) || '';
    const text = key === 'offwork' ? `下班囉！今天${doneToday() ? `完成了 ${doneToday()} 件，` : ''}辛苦了 🎉` : msg;
    if (typeof toast === 'function' && text) toast(text, 3600);
    if (reduceMotion) return;
    clearTimeout(playing);
    layer.innerHTML = '';
    const box = el(`ev-scene ev-${key}`, layer);
    scene(box);
    layer.classList.add('on');
    playing = setTimeout(() => { layer.classList.remove('on'); setTimeout(() => { if (!layer.classList.contains('on')) layer.innerHTML = ''; }, 900); }, 6500);
  }

  // ── 喝水、吃藥提醒：置中小視窗＋特效，按「喝了／吃了」才關，「等一下」10 分鐘後再提醒 ──
  // 喝水紀錄存在這支手機；吃藥紀錄存在 settings['吃藥紀錄']，跟電腦版同步（手機按了電腦就不跳）
  const REMIND_KEY = 'bookkeeping-reminders';
  function remindState() {
    try {
      const s = JSON.parse(localStorage.getItem(REMIND_KEY) || '{}');
      if (s.date === todayIso(new Date())) return { water: s.water || [], snooze: s.snooze || {} };
    } catch (e) { /* 壞掉就重來 */ }
    return { water: [], snooze: {} };
  }
  function saveRemind(r) {
    try { localStorage.setItem(REMIND_KEY, JSON.stringify({ date: todayIso(new Date()), ...r })); } catch (e) { /* 存不了頂多再跳一次 */ }
  }
  const medicineDates = () => {
    const list = typeof state !== 'undefined' && state.settings['吃藥紀錄'];
    return Array.isArray(list) ? list.filter(d => typeof d === 'string') : [];
  };
  let popup = null;
  function closePopup() { if (popup) { popup.el.remove(); popup = null; } }
  function showReminder(kind, test = false) {
    if (popup && popup.kind === kind) return;
    closePopup();
    const [title, text, doneLabel] = TR.REMINDER_TEXT[kind];
    const avatar = document.querySelector('.topbar .logo')?.src || 'art/avatar.png';
    const art = kind === 'water' ? glassSvg() : capsuleArt();
    const box = document.createElement('div');
    box.className = `rm-overlay rm-${kind}`;
    box.innerHTML = `<div class="rm-card" role="dialog" aria-label="${title}">
        <div class="rm-stage"><div class="rm-ring"><img class="rm-baozi" src="${avatar}" alt=""></div>${art}${burst(kind)}</div>
        <h2>${title}</h2><p>${text}</p>
        <div class="rm-btns"><button class="btn ghost" data-rm="snooze">等一下</button><button class="btn primary" data-rm="done">${doneLabel} ✓</button></div>
      </div>`;
    document.body.appendChild(box);
    popup = { kind, el: box };
    box.addEventListener('click', e => {
      const act = e.target.closest('[data-rm]')?.dataset.rm;
      if (!act) return;
      const r = remindState();
      const n = new Date();
      if (act === 'snooze') {
        r.snooze[kind] = TR.snoozeUntil(n);
        saveRemind(r);
        closePopup();
        if (typeof toast === 'function') toast('好～焙子 10 分鐘後再提醒你 🐹');
        return;
      }
      if (!test) {
        if (kind === 'water') {
          const slot = TR.waterSlot(n);
          if (slot && !r.water.includes(slot)) r.water.push(slot);
          saveRemind(r);
        } else {
          const list = [...medicineDates().filter(d => d !== todayIso(n)), todayIso(n)].slice(-60);
          state.settings['吃藥紀錄'] = list;
          save();
        }
      }
      // 完成動畫：水位補滿（藥丸轉一圈）→ 星光散開 → 頭像外圈亮一下 → 整張卡往上淡出
      box.classList.add('rm-finish');
      box.querySelectorAll('button').forEach(b => { b.disabled = true; });
      setTimeout(() => {
        if (popup && popup.el === box) closePopup();
        if (typeof toast === 'function') toast(kind === 'water' ? '好棒～咕嚕咕嚕 💧' : '乖～吃完藥了 💊', 2200);
      }, reduceMotion ? 0 : 1500);
    });
    playEvent(kind);
  }
  // 霧面玻璃杯：杯身半透明＋左側高光，杯裡兩層錯開的波浪水面、往上飄的小氣泡；上面的水滴落進水面會泛起漣漪
  function glassSvg() {
    const wave = (y, amp) => {
      let d = `M-100 ${y}`;
      for (let x = -100; x < 200; x += 25) d += ` q12.5 ${x % 50 === 0 ? -amp : amp} 25 0`;
      return d + ' L200 140 L-100 140 Z';
    };
    const bubbles = Array.from({ length: 5 }, (_, i) =>
      `<circle class="rm-bub" cx="${34 + i * 8 + rand(-3, 3)}" cy="112" r="${rand(1.2, 2.4).toFixed(1)}" style="animation-delay:${(i * 0.9 + rand(0, 0.5)).toFixed(2)}s;animation-duration:${rand(3, 4.5).toFixed(2)}s"/>`).join('');
    return `<div class="rm-glass">
      <svg viewBox="0 0 100 124" aria-hidden="true">
        <defs>
          <clipPath id="rmCupClip"><path d="M20 16 L80 16 L73 108 Q72 116 64 116 L36 116 Q28 116 27 108 Z"/></clipPath>
          <linearGradient id="rmWater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9EEFF"/><stop offset="1" stop-color="#78C6F0"/></linearGradient>
          <linearGradient id="rmGlass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>
        </defs>
        <ellipse cx="50" cy="119" rx="30" ry="3.6" fill="#6E8FC8" opacity=".18"/>
        <path d="M20 16 L80 16 L73 108 Q72 116 64 116 L36 116 Q28 116 27 108 Z" fill="url(#rmGlass)"/>
        <g clip-path="url(#rmCupClip)">
          <g class="rm-level">
            <path class="rm-wave1" d="${wave(54, 4)}" fill="url(#rmWater)" opacity=".5"/>
            <path class="rm-wave2" d="${wave(58, 3)}" fill="url(#rmWater)"/>
            <g fill="#fff" opacity=".85">${bubbles}</g>
          </g>
        </g>
        <path d="M27 24 L32 104" stroke="#fff" stroke-width="3.2" stroke-linecap="round" opacity=".75"/>
        <path d="M71 26 L69 50" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>
        <path d="M20 16 L80 16 L73 108 Q72 116 64 116 L36 116 Q28 116 27 108 Z" fill="none" stroke="#fff" stroke-width="1.6" opacity=".95"/>
        <ellipse cx="50" cy="16" rx="30" ry="2.6" fill="none" stroke="#fff" stroke-width="1.4"/>
      </svg>
      <img class="rm-drop" src="art/fx2/drop.png" alt="">
      <i class="rm-ripple"></i><i class="rm-ripple r2"></i>
    </div>`;
  }
  function capsuleArt() {
    return `<div class="rm-capsule"><i class="rm-cshadow"></i><img src="art/fx2/capsule.png" alt=""></div>`
      + [0, 1, 2].map(i => `<img class="rm-tw t${i}" src="art/fx2/star_pink.png" alt="">`).join('');
  }
  // 按下完成時散開的星光（平常藏著）
  function burst(kind) {
    const star = kind === 'water' ? 'star_mint' : 'star_pink';
    return '<div class="rm-burst">' + Array.from({ length: 6 }, (_, i) =>
      `<img src="art/fx2/${star}.png" alt="" style="--a:${i * 60 + rand(-12, 12)}deg;--d:${rand(38, 56)}px">`).join('') + '</div>';
  }
  function checkReminders() {
    const tabbar = document.querySelector('.tabbar');
    if (!tabbar || tabbar.hidden || fake.time || fake.date) return;   // 歡迎／設定畫面先不跳
    const r = remindState();
    const due = TR.reminderDue(new Date(), r.water, medicineDates(), r.snooze);
    if (popup && popup.kind !== due && !popup.test) closePopup();      // 另一台按過了，或過了時間
    if (due) showReminder(due);
  }

  function seenToday() {
    try {
      const s = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}');
      return s.date === todayIso(new Date()) ? s.keys || [] : [];
    } catch (e) { return []; }
  }
  function markSeen(key) {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify({ date: todayIso(new Date()), keys: [...seenToday(), key] })); } catch (e) { /* 存不了頂多再演一次 */ }
  }

  // 歡迎／設定畫面、表單開著、App 在背景時先不演（也不記），下次檢查還在時間窗內會再演
  function canPlay() {
    const tabbar = document.querySelector('.tabbar');
    return !document.hidden && !fake.time && !fake.date && tabbar && !tabbar.hidden
      && !document.getElementById('sheet-root')?.children.length;
  }
  function tick() {
    applyTheme();
    refreshWeather();
    checkReminders();
    if (!canPlay()) return;
    const key = TR.dueEvent(now(), seenToday());
    if (key) setTimeout(() => { if (canPlay() && !seenToday().includes(key)) { markSeen(key); playEvent(key); } }, 1200);
  }

  // app.js 每次 render() 會改副標題，改完再換成招呼語
  const sub = document.getElementById('topbar-sub');
  if (sub) new MutationObserver(() => {
    if (typeof ui !== 'undefined' && (ui.tab === 'todo' || ui.tab === 'overview') && sub.textContent !== TR.greeting(now(), weatherNow())) updateGreeting();
  }).observe(sub, { childList: true, characterData: true, subtree: true });

  applyTheme();
  setTimeout(tick, 1500);
  setInterval(tick, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  // ── 預覽面板（?fx=1）──
  if (PREVIEW) {
    const panel = el('fx-preview', document.body);
    const holidays = Object.entries(TR.HOLIDAYS).map(([k, v]) => {
      const dates = { newyear: '2027-01-01', lunar: '2027-02-06', valentine: '2027-02-14', dragonboat: '2027-06-09', midautumn: '2027-09-15', halloween: '2026-10-31', christmas: '2026-12-25' };
      return `<option value="${dates[k]}">${v[0]}</option>`;
    }).join('');
    const events = [...TR.TIME_EVENTS.map(e => e[0]), 'rainbow'];
    const names = { sunrise: '🌅日出', breakfast: '🥪早餐', work: '💪開工', lunch: '🍱午餐', tea: '🧋下午茶', sunset: '🌇夕陽', offwork: '🎉下班', meteor: '🌠流星', goodnight: '✨晚安', rainbow: '🌈彩虹' };
    panel.innerHTML = `
      <b>特效預覽</b>
      <select data-fx="date"><option value="">今天（平常日）</option>${holidays}</select>
      <select data-fx="time"><option value="">現在</option><option value="09:00">早上</option><option value="12:30">中午</option><option value="15:30">下午</option><option value="21:00">晚上</option></select>
      <select data-fx="weather"><option value="">真的天氣</option>${Object.entries(TR.WEATHER_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <div class="fx-preview-btns"><button data-fx-remind="water">💧喝水提醒</button><button data-fx-remind="medicine">💊吃藥提醒</button></div>
      <div class="fx-preview-btns">${events.map(k => `<button data-fx-play="${k}">${names[k]}</button>`).join('')}</div>`;
    panel.addEventListener('change', e => {
      const t = e.target.dataset.fx;
      if (t) { fake[t] = e.target.value || null; applied = null; applyTheme(); updateGreeting(); }
    });
    panel.addEventListener('click', e => {
      const k = e.target.dataset.fxPlay;
      if (k) playEvent(k);
      const r = e.target.dataset.fxRemind;
      if (r) { showReminder(r, true); popup.test = true; }
    });
  }
  window.BaoziFx = { playEvent, applyTheme, showReminder, closePopup };
  refreshWeather();
})();
