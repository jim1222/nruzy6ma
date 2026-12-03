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
  const fake = { date: null, time: null };   // 預覽面板假裝的日期／時間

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
    const items = holiday
      ? Array.from({ length: 12 }, () => ({ img: `art/holiday/${holiday}_fall.png`, size: rand(18, 30) }))
      : [...Array.from({ length: 7 }, () => ({ img: 'art/seed.png', size: rand(12, 18) })),
        ...Array.from({ length: 6 }, () => ({ bubble: true, size: rand(10, 26) }))];
    for (const it of items) {
      const wrap = el(`fx-drop${it.bubble ? ' bubble' : ''}`, fall);
      const dur = it.bubble ? rand(14, 24) : rand(13, 22);
      wrap.style.cssText = `left:${rand(0, 96)}%;animation-duration:${dur}s;animation-delay:${-rand(0, dur)}s`;
      const inner = el('fx-sway', wrap);
      inner.style.animationDuration = `${rand(3, 6)}s`;
      if (it.bubble) inner.innerHTML = `<i style="width:${it.size}px;height:${it.size}px"></i>`;
      else inner.innerHTML = `<img src="${it.img}" alt="" style="width:${it.size}px;transform:rotate(${rand(-40, 40)}deg)">`;
    }
  }

  // ── 節日／時段：換主色、頭像、招呼語 ──
  let applied = null;
  function applyTheme() {
    const n = now();
    const holiday = TR.holidayOn(n);
    const period = TR.periodOf(n);
    const key = `${holiday}|${period}`;
    if (key === applied) return;
    const holidayChanged = !applied || applied.split('|')[0] !== String(holiday);
    applied = key;
    document.body.dataset.period = period;
    document.body.dataset.holiday = holiday || '';
    const root = document.documentElement.style;
    if (holiday) {
      const [, , main, light] = TR.HOLIDAYS[holiday];
      root.setProperty('--pink-dark', main);
      root.setProperty('--pink', light);
      root.setProperty('--selected', light);
    } else {
      ['--pink-dark', '--pink', '--selected'].forEach(v => root.removeProperty(v));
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
    if (ui.tab === 'todo' || ui.tab === 'overview') sub.textContent = TR.greeting(now());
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
    breakfast(box) { floaters(box, ['🥪', '🥛', '🌻', '🍳', '🥐'], 'up'); },
    lunch(box) { floaters(box, ['🍱', '🍙', '🥢', '🍜', '🍙'], 'drop'); },
    tea(box) { floaters(box, ['🧋', '🍰', '☕', '🧁', '🍪'], 'up'); },
    work(box) { baozi(box, '開工囉！💪'); },
    offwork(box) {
      const n = doneToday();
      baozi(box, n ? `今天完成 ${n} 件！` : '下班囉～'); confetti(box);
    },
    rainbow(box) { el('ev-rainbow', box); },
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
  function floaters(box, emojis, mode) {
    emojis.forEach((e, i) => {
      const f = el(`ev-float ${mode}`, box, e);
      f.style.cssText = `left:${10 + i * 18 + rand(-4, 4)}%;animation-delay:${i * 0.25}s;font-size:${rand(34, 48)}px`;
    });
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
    const msg = TR.eventMessage(key, now()) || '';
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
    if (!canPlay()) return;
    const key = TR.dueEvent(now(), seenToday());
    if (key) setTimeout(() => { if (canPlay() && !seenToday().includes(key)) { markSeen(key); playEvent(key); } }, 1200);
  }

  // app.js 每次 render() 會改副標題，改完再換成招呼語
  const sub = document.getElementById('topbar-sub');
  if (sub) new MutationObserver(() => {
    if (typeof ui !== 'undefined' && (ui.tab === 'todo' || ui.tab === 'overview') && sub.textContent !== TR.greeting(now())) updateGreeting();
  }).observe(sub, { childList: true, characterData: true, subtree: true });

  applyTheme();
  setTimeout(tick, 1500);
  setInterval(tick, 30000);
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
      <select data-fx="time"><option value="">現在</option><option value="09:00">晨光</option><option value="14:00">下午</option><option value="21:00">晚上</option></select>
      <div class="fx-preview-btns">${events.map(k => `<button data-fx-play="${k}">${names[k]}</button>`).join('')}</div>`;
    panel.addEventListener('change', e => {
      const t = e.target.dataset.fx;
      if (t) { fake[t] = e.target.value || null; applied = null; applyTheme(); updateGreeting(); }
    });
    panel.addEventListener('click', e => { const k = e.target.dataset.fxPlay; if (k) playEvent(k); });
  }
  window.BaoziFx = { playEvent, applyTheme };
})();
