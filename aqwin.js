// 焙焙魚缸（手機版）的視窗：魚魚（轉盤／魚卵）、商店（飼料／裝飾／賣魚）、佈置、圖鑑、儲值。
// 跟電腦版 aquarium_shop.py 同樣的玩法；結果都在 Tank 先決定好，動畫只是演出來。
(function () {
  'use strict';
  const A = window.Aquarium;
  const { Tank, View, ART } = A;
  const TIER_NAME = { common: '普通', rare: '稀有', epic: '史詩', legendary: '傳說', zodiac: '星座限定', holiday: '節日限定' };
  const TIER_COLOR = { common: '#9AA5B8', rare: '#4E8FE0', epic: '#A05CE0', legendary: '#E0A020', zodiac: '#8A7FE8', holiday: '#E87A90' };
  const ORDER = ['common', 'rare', 'epic', 'legendary', 'zodiac', 'holiday'];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const stack = [];

  // 魚圖網址（異色要先在 canvas 上換色）
  const urlCache = {};
  function fishUrl(sid, adult, shiny) {
    if (!shiny) return `${ART}fish/${sid}_${adult ? 'a' : 'b'}.webp`;
    const key = sid + adult;
    if (urlCache[key]) return urlCache[key];
    const im = A.fishImg(sid, adult, true);
    if (im instanceof HTMLCanvasElement) return (urlCache[key] = im.toDataURL());
    return `${ART}fish/${sid}_${adult ? 'a' : 'b'}.webp`;
  }
  function preloadShiny(sids) {      // 先把原圖載好，異色才換得了色
    return Promise.all(sids.map((sid) => new Promise((res) => {
      const im = A.img(`fish/${sid}_b`);
      if (A.ready(im)) return res();
      im.addEventListener('load', res, { once: true }); im.addEventListener('error', res, { once: true });
    })));
  }

  // ── 卡片（跟電腦版同一套 ChatGPT 卡框）──
  const CARD_WIN = [0.14, 0.23, 0.86, 0.66], SHINY_WIN = [0.14, 0.25, 0.87, 0.67];
  function cardHtml(c, tier) {
    if (c.up) return `<div class="aq-card up"><img class="aq-card-frame" src="${ART}ui/upcard_${c.to}.webp" alt=""></div>`;
    if (c.egg) {
      const w = CARD_WIN;
      return `<div class="aq-card"><img class="aq-card-frame" src="${ART}ui/card_${c.egg}.webp" alt="">
        <img class="aq-card-fish egg" style="left:${w[0] * 100}%;top:${w[1] * 100}%;width:${(w[2] - w[0]) * 100}%;height:${(w[3] - w[1]) * 100}%" src="${ART}egg/egg_${c.egg}.webp" alt="">
        <span class="aq-card-name" style="color:${TIER_COLOR[c.egg]}">${TIER_NAME[c.egg]}魚卵</span></div>`;
    }
    const w = c.shiny ? SHINY_WIN : CARD_WIN;
    const frame = c.shiny ? 'shinycard' : 'card_' + (['common', 'rare', 'epic', 'legendary'].includes(tier) ? tier : 'legendary');
    return `<div class="aq-card${c.shiny ? ' shiny' : ''}"><img class="aq-card-frame" src="${ART}ui/${frame}.webp" alt="">
      <img class="aq-card-fish" style="left:${w[0] * 100}%;top:${w[1] * 100}%;width:${(w[2] - w[0]) * 100}%;height:${(w[3] - w[1]) * 100}%" src="${fishUrl(c.id, false, c.shiny)}" alt="">
      <span class="aq-card-name">${esc(Tank.info(c.id).name)}</span></div>`;
  }

  // ── 視窗外殼 ──
  function sheet(title, tabs, onTab) {
    const el = document.createElement('div');
    el.className = 'aq-sheet';
    el.innerHTML = `<div class="aq-sheet-card"><div class="aq-sheet-head"><b>${title}</b>
        <span class="aq-sheet-coins"><img src="${ART}ui/marsh.webp" alt=""><b data-k="coins"></b></span>
        <button class="aq-sheet-x" aria-label="關閉">✕</button></div>
      ${tabs ? `<div class="aq-tabs">${tabs.map((t, i) => `<button class="aq-tab${i ? '' : ' on'}" data-t="${t}">${t}</button>`).join('')}</div>` : ''}
      <div class="aq-sheet-body"></div><div class="aq-say" hidden></div></div>`;
    View.el.appendChild(el);
    const w = { el, body: el.querySelector('.aq-sheet-body'), busy: false, tab: tabs && tabs[0], refresh: null };
    el.querySelector('.aq-sheet-x').onclick = () => close(w);
    el.addEventListener('click', (e) => { if (e.target === el) close(w); });
    if (tabs) el.querySelectorAll('.aq-tab').forEach((b) => {
      b.onclick = () => {
        if (w.busy) return say(w, '等這次抽完再切換喔');
        el.querySelectorAll('.aq-tab').forEach((x) => x.classList.toggle('on', x === b));
        w.tab = b.dataset.t; onTab(w.tab);
      };
    });
    stack.push(w);
    coins(w);
    return w;
  }
  function coins(w) { const b = w.el.querySelector('[data-k=coins]'); if (b) b.textContent = Math.floor(Tank.coins).toLocaleString(); }
  function say(w, text, color) {
    const s = w.el.querySelector('.aq-say');
    s.textContent = text; s.style.color = color || ''; s.hidden = false;
    clearTimeout(w.sayT); w.sayT = setTimeout(() => { s.hidden = true; }, 2400);
  }
  function close(w) {
    if (w.busy) return say(w, '等這次抽完喔');
    const i = stack.indexOf(w);
    if (i >= 0) stack.splice(i, 1);
    w.el.remove();
    if (w.onClose) w.onClose();
  }

  // ───────────────────────── 魚魚：轉盤＋魚卵 ─────────────────────────
  function openFishy() {
    const w = sheet('魚魚', ['轉盤', '魚卵'], (t) => (t === '轉盤' ? wheelPage(w) : eggPage(w)));
    w.refresh = () => { coins(w); if (!w.busy) (w.tab === '轉盤' ? wheelPage : eggPage)(w); };
    wheelPage(w);
  }

  // 轉盤：15 格（ChatGPT 的四種等級材質＋外圈），指針在正上方
  const texImgs = {};
  function wheelCanvas(cv, wheel, rot) {
    const g = cv.getContext('2d'), S = cv.width, cx = S / 2, cy = S / 2, R = S * 0.36;
    g.clearRect(0, 0, S, S);
    const total = wheel.reduce((s, x) => s + x.w, 0);
    let a = -Math.PI / 2 + rot;
    for (const slot of wheel) {
      const span = slot.w / total * Math.PI * 2;
      const tex = texImgs[slot.tier] || (texImgs[slot.tier] = A.img('ui/wheel_tex_' + slot.tier));
      g.save(); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a, a + span); g.closePath(); g.clip();
      if (A.ready(tex)) g.drawImage(tex, cx - R, cy - R, R * 2, R * 2); else { g.fillStyle = TIER_COLOR[slot.tier]; g.fill(); }
      g.restore();
      g.strokeStyle = '#E9C25A'; g.lineWidth = S * 0.008;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
      a += span;
    }
    // 光影（跟電腦版一樣）：外緣暗、中心亮、左上玻璃反光
    let gr = g.createRadialGradient(cx, cy, R * 0.5, cx, cy, R);
    gr.addColorStop(0, 'rgba(30,10,50,0)'); gr.addColorStop(1, 'rgba(30,10,50,.3)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 6.29); g.fill();
    gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.55);
    gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R * 0.55, 0, 6.29); g.fill();
    gr = g.createRadialGradient(cx - R * 0.16, cy - R * 0.64, 0, cx - R * 0.16, cy - R * 0.64, R * 0.6);
    gr.addColorStop(0, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 6.29); g.clip(); g.fillStyle = gr; g.fillRect(cx - R, cy - R, R * 2, R * 2); g.restore();
    const ring = A.img('ui/wheel_ring');
    if (A.ready(ring)) {          // 外圈：wheel_ring.json r_in=0.3603（圖寬比例）、中心 (0.5, 0.5196)
      const rw = R / 0.3603, rh = rw * ring.naturalHeight / ring.naturalWidth;
      g.drawImage(ring, cx - rw * 0.5, cy - rh * 0.5196, rw, rh);
    }
    const cen = A.img('ui/wheel_center');
    if (A.ready(cen)) { const s = R * 0.42; g.drawImage(cen, cx - s / 2, cy - s / 2, s, s); }
    const ptr = A.img('ui/wheel_pointer');
    if (A.ready(ptr)) { const s = R * 0.3; g.drawImage(ptr, cx - s / 2, cy - R - s * 0.75, s, s * ptr.naturalHeight / ptr.naturalWidth); }
  }
  function wheelPage(w) {
    const wheel = Tank.wheel();
    const free = Tank.spins;
    w.body.innerHTML = `<div class="aq-wheel-wrap"><canvas class="aq-wheel" width="720" height="720"></canvas></div>
      <div class="aq-odds">${A.WHEEL_TIERS.map(([t, n, p]) => `<span style="color:${TIER_COLOR[t]}">${TIER_NAME[t]} ${p}%</span>`).join('')}</div>
      <p class="aq-note">轉盤先決定等級，再從開箱條抽那個等級的魚（每條 3 張異色、還有升級卡）</p>
      <button class="aq-go">${free > 0 ? `免費轉一次（剩 ${free} 次）` : `轉一次 <img src="${ART}ui/marsh.webp" alt="">${A.WHEEL_PRICE}`}</button>`;
    const cv = w.body.querySelector('canvas');
    wheelCanvas(cv, wheel, 0);
    ['common', 'rare', 'epic', 'legendary'].forEach((t) => A.img('ui/wheel_tex_' + t).addEventListener('load', () => !w.busy && wheelCanvas(cv, wheel, 0), { once: true }));
    w.body.querySelector('.aq-go').onclick = () => spin(w, cv);
  }
  async function spin(w, cv) {
    if (w.busy) return;
    const res = Tank.spin();
    if (!res) return say(w, '棉花糖不夠喔', '#C0504D');
    w.busy = true; View.hold(res.fish, res.bonus);
    w.body.querySelector('.aq-go').disabled = true;
    // 轉到停的那格正中間在指針下面：轉好幾圈、慢慢停
    const total = res.wheel.reduce((s, x) => s + x.w, 0);
    let before = 0;
    for (let i = 0; i < res.idx; i++) before += res.wheel[i].w;
    const mid = (before + res.wheel[res.idx].w / 2) / total * Math.PI * 2;
    const end = Math.PI * 2 * 6 - mid, dur = 4200, t0 = performance.now();
    await new Promise((done) => {
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
        wheelCanvas(cv, res.wheel, end * e);
        if (k < 1) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
    if (res.event) { say(w, `✨ ${A.SPIN_EVENTS[res.event][0]}！${A.SPIN_EVENTS[res.event][1]}`, '#B57EDC'); await wait(1400); }
    await preloadShiny(res.stages.flatMap((s) => s.reel.filter((c) => c.id).map((c) => c.id)));
    for (let i = 0; i < res.stages.length; i++) {
      const st = res.stages[i];
      await reel(w, st.reel.map((c) => cardHtml(c, st.tier)), st.pick,
        `${i ? '再升一級！' : ''}從${TIER_NAME[st.tier]}魚裡抽一隻！（${st.reel.filter((c) => c.shiny).length} 張異色${A.REEL_UP[st.tier] ? `、${A.REEL_UP[st.tier]} 張升級卡` : ''}）`);
      if (st.reel[st.pick].up) { say(w, `✨ 升級卡！升到${TIER_NAME[st.reel[st.pick].to]}！`, '#E0A020'); await wait(1200); }
    }
    await result(w, res.fish, res.bonus);
  }
  // 開箱條：20 張橫排，CSGO 那樣滑過去、最後 QQ 彈一下對準正中間
  async function reel(w, cards, pickIdx, title) {
    const N = cards.length, LOOPS = 3;
    const all = [];
    for (let k = 0; k < LOOPS; k++) all.push(...cards);
    w.body.innerHTML = `<p class="aq-reel-title">${esc(title)}</p><div class="aq-reel"><div class="aq-reel-strip">${all.join('')}</div><i class="aq-reel-line"></i></div>`;
    const box = w.body.querySelector('.aq-reel'), strip = w.body.querySelector('.aq-reel-strip');
    const cw = strip.children[0].getBoundingClientRect().width + 8;
    const target = N * 2 + pickIdx;                  // 停在第三圈那張
    const exact = target * cw + cw / 2 - box.clientWidth / 2;
    const off = (Math.random() - 0.5) * cw * 0.7;
    const dur = 6500, t0 = performance.now();
    await new Promise((done) => {
      const step = (t) => {
        const u = (t - t0) / dur;
        let x;
        if (u < 1) x = (exact + off) * (1 - Math.pow(1 - u, 4));
        else { const v = (t - t0 - dur) / 1000; x = exact + off * Math.exp(-5.5 * v) * Math.cos(13 * v); }
        strip.style.transform = `translateX(${-x}px)`;
        if (u < 1.9) requestAnimationFrame(step); else { strip.style.transform = `translateX(${-exact}px)`; done(); }
      };
      requestAnimationFrame(step);
    });
    const win = strip.children[target];
    win.classList.add('win');
    await wait(900);
  }
  async function result(w, fish, bonus) {
    const list = [fish].concat(bonus ? [bonus] : []);
    w.body.innerHTML = `<div class="aq-result">${list.map((f) => `<div class="aq-result-one">${cardHtml({ id: f.id, shiny: !!f.shiny }, Tank.rarity(f.id))}
      <p>抽到 <b style="color:${TIER_COLOR[Tank.rarity(f.id)]}">${TIER_NAME[Tank.rarity(f.id)]}</b> ${esc(Tank.info(f.id).name)}${f.shiny ? '（異色！）' : ''}</p></div>`).join('')}</div>`;
    await wait(1800);
    w.busy = false;
    close(w);
    list.forEach((f, i) => setTimeout(() => View.hatch(f), i * 500));
  }

  // 魚卵：100 一顆，開箱條 20 顆四種等級的蛋（普通 11、稀有 5、史詩 3、傳說 1）
  function eggPage(w) {
    w.body.innerHTML = `<div class="aq-egg-hero"><img src="${ART}egg/egg_rare.webp" alt=""></div>
      <div class="aq-odds">${A.EGG_ODDS.map(([t, p]) => `<span style="color:${TIER_COLOR[t]}">${TIER_NAME[t]} ${p}%</span>`).join('')}</div>
      <p class="aq-note">每隻 1/${A.SHINY_ODDS} 機會是異色</p>
      <button class="aq-go">買一顆魚卵 <img src="${ART}ui/marsh.webp" alt="">${A.EGG_PRICE}</button>`;
    w.body.querySelector('.aq-go').onclick = () => buyEgg(w);
  }
  async function buyEgg(w) {
    if (w.busy) return;
    if (Tank.fish().length >= A.TANK_CAP) return say(w, '魚缸滿了，到「佈置」收一隻進倉庫吧', '#C0504D');
    if (Tank.coins < A.EGG_PRICE) return say(w, '棉花糖不夠喔', '#C0504D');
    const f = Tank.buyEgg();
    if (!f) return;
    w.busy = true; View.hold(f);
    let tier = Tank.rarity(f.id);
    if (!['common', 'rare', 'epic', 'legendary'].includes(tier)) tier = 'legendary';
    const mix = [].concat(Array(11).fill('common'), Array(5).fill('rare'), Array(3).fill('epic'), ['legendary']);
    for (let i = mix.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [mix[i], mix[j]] = [mix[j], mix[i]]; }
    const idx = mix.map((t, i) => (t === tier ? i : -1)).filter((i) => i >= 0);
    const p = idx[Math.floor(Math.random() * idx.length)];
    await reel(w, mix.map((t) => cardHtml({ egg: t })), p, '開魚卵！');
    await preloadShiny([f.id]);
    await result(w, f, null);
  }

  // ───────────────────────── 商店：飼料／裝飾／賣魚 ─────────────────────────
  function openShop() {
    const w = sheet('商店', ['飼料', '裝飾', '賣魚'], (t) => page(t));
    const page = (t) => (t === '飼料' ? foodPage(w) : t === '裝飾' ? decorPage(w) : sellPage(w));
    w.refresh = () => { coins(w); page(w.tab); };
    foodPage(w);
  }
  const price = (n) => `<img src="${ART}ui/marsh.webp" alt="">${n}`;
  function foodPage(w) {
    w.body.innerHTML = `<p class="aq-note">現在有 ${Tank.food} 份飼料（點一下水面用 1 份）</p><div class="aq-grid">${A.FOOD_PACKS.map(([n, ic, p, amt], i) =>
      `<div class="aq-item"><img src="${ART}ui/${ic}.webp" alt=""><b>${n}</b><span>${amt} 份</span><button data-i="${i}">${price(p)}</button></div>`).join('')}</div>`;
    w.body.querySelectorAll('button[data-i]').forEach((b) => { b.onclick = () => {
      if (!Tank.buyFood(+b.dataset.i)) return say(w, '棉花糖不夠喔', '#C0504D');
      say(w, `買好了！飼料 ${Tank.food} 份`); View.hud();
    }; });
  }
  function decorPage(w) {
    const have = {};
    for (const d of Tank.data.decor.concat(Tank.data.decor_storage)) have[d.id] = (have[d.id] || 0) + 1;
    w.body.innerHTML = `<p class="aq-note">魚缸最多擺 ${A.DECOR_CAP} 個，多的會收進倉庫</p><div class="aq-grid">${Object.entries(A.DECOR).map(([id, [n, p]]) =>
      `<div class="aq-item"><img src="${ART}decor/${id}.webp" alt=""><b>${n}</b><span>${have[id] ? `已有 ${have[id]}` : '&nbsp;'}</span><button data-d="${id}">${price(p)}</button></div>`).join('')}</div>`;
    w.body.querySelectorAll('button[data-d]').forEach((b) => { b.onclick = () => {
      if (!Tank.buyDecor(b.dataset.d, Math.random() * 0.9 + 0.05)) return say(w, '棉花糖不夠喔', '#C0504D');
      say(w, '買好了！擺在魚缸裡了'); decorPage(w); View.hud();
    }; });
  }
  function fishRow(f, where, btn) {
    const adult = Tank.isAdult(f), tier = Tank.rarity(f.id);
    return `<div class="aq-row"><img src="${fishUrl(f.id, adult, !!f.shiny)}" alt="">
      <div><b>${esc(Tank.info(f.id).name)}${f.shiny ? ' ✨' : ''}</b><small style="color:${TIER_COLOR[tier]}">${TIER_NAME[tier]}・${adult ? '成魚' : '幼魚'}${where === 'storage' ? '・倉庫' : ''}</small></div>${btn}</div>`;
  }
  function sellPage(w) {
    const all = Tank.fish().map((f) => [f, 'fish']).concat(Tank.data.storage.map((f) => [f, 'storage']));
    w.body.innerHTML = all.length ? `<p class="aq-note">賣掉就沒了喔（按兩下確認）；星座、節日魚不能賣</p>` + all.map(([f, where]) => {
      const p = Tank.sellPrice(f);
      return fishRow(f, where, p > 0 ? `<button data-u="${esc(f.uid)}">賣 ${price(p)}</button>` : '<span class="aq-dim">不能賣</span>');
    }).join('') : '<p class="aq-note">還沒有魚</p>';
    w.body.querySelectorAll('button[data-u]').forEach((b) => { b.onclick = () => {
      if (!b.classList.contains('confirm')) { b.classList.add('confirm'); b.innerHTML = '確定賣？'; return; }
      const n = Tank.sell(b.dataset.u);
      if (n) say(w, `賣掉了，+${n} 棉花糖`);
      sellPage(w); View.hud();
    }; });
  }

  // ───────────────────────── 佈置：魚、裝飾放魚缸或倉庫 ─────────────────────────
  function openArrange() {
    const w = sheet('佈置', ['魚', '裝飾'], (t) => (t === '魚' ? fishPage(w) : decorArrange(w)));
    w.refresh = () => { coins(w); (w.tab === '魚' ? fishPage : decorArrange)(w); };
    fishPage(w);
  }
  function fishPage(w) {
    const tank = Tank.fish(), st = Tank.data.storage;
    w.body.innerHTML = `<p class="aq-note">魚缸 ${tank.length}/${A.TANK_CAP}；倉庫裡的魚不會餓、也不會產棉花糖</p>
      <h4>魚缸裡</h4>${tank.map((f) => fishRow(f, 'fish', `<button data-s="${esc(f.uid)}">收進倉庫</button>`)).join('') || '<p class="aq-dim">空的</p>'}
      <h4>倉庫</h4>${st.map((f) => fishRow(f, 'storage', `<button data-o="${esc(f.uid)}">放回魚缸</button>`)).join('') || '<p class="aq-dim">空的</p>'}`;
    w.body.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { Tank.store(b.dataset.s); fishPage(w); View.hud(); }; });
    w.body.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => {
      if (!Tank.takeOut(b.dataset.o)) return say(w, '魚缸滿了', '#C0504D');
      fishPage(w); View.hud();
    }; });
  }
  function decorArrange(w) {
    const d = Tank.data.decor, st = Tank.data.decor_storage;
    w.body.innerHTML = `<p class="aq-note">魚缸 ${d.length}/${A.DECOR_CAP}；拉橫條可以移動位置</p>
      <h4>魚缸裡</h4>${d.map((x, i) => `<div class="aq-row"><img src="${ART}decor/${x.id}.webp" alt=""><div><b>${A.DECOR[x.id] ? A.DECOR[x.id][0] : x.id}</b>
        <input type="range" min="0" max="1000" value="${Math.round(x.x * 1000)}" data-m="${i}"></div><button data-s="${i}">收起來</button></div>`).join('') || '<p class="aq-dim">空的</p>'}
      <h4>倉庫</h4>${st.map((x, i) => `<div class="aq-row"><img src="${ART}decor/${x.id}.webp" alt=""><div><b>${A.DECOR[x.id] ? A.DECOR[x.id][0] : x.id}</b></div><button data-p="${i}">擺出來</button></div>`).join('') || '<p class="aq-dim">空的</p>'}`;
    w.body.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { Tank.decorStore(+b.dataset.s); decorArrange(w); }; });
    w.body.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => {
      if (!Tank.decorPlace(+b.dataset.p, Math.random() * 0.9 + 0.05)) return say(w, '擺滿了', '#C0504D');
      decorArrange(w);
    }; });
    w.body.querySelectorAll('[data-m]').forEach((r) => {
      r.oninput = () => { Tank.data.decor[+r.dataset.m].x = r.value / 1000; };      // 拖的時候先看效果
      r.onchange = () => Tank.decorMove(+r.dataset.m, r.value / 1000);               // 放開才記一筆
    });
  }

  // ───────────────────────── 圖鑑 ─────────────────────────
  function openDex() {
    const w = sheet('圖鑑', ['一般', '異色'], () => dexPage(w));
    w.refresh = () => { coins(w); dexPage(w); };
    dexPage(w);
  }
  function dexPage(w) {
    const shiny = w.tab === '異色';
    const got = new Set(Tank.data[shiny ? 'dex_shiny' : 'dex']);
    const all = Object.values(Tank.roster);
    if (shiny) preloadShiny([...got]).then(() => { if (w.tab === '異色' && !w.drawn) { w.drawn = true; dexPage(w); w.drawn = false; } });
    w.body.innerHTML = `<p class="aq-note">收集了 ${all.filter((f) => got.has(f.id)).length} / ${all.length} 種</p>` + ORDER.map((t) => {
      const fs = all.filter((f) => f.rarity === t);
      if (!fs.length) return '';
      return `<h4 style="color:${TIER_COLOR[t]}">${TIER_NAME[t]}（${fs.filter((f) => got.has(f.id)).length}/${fs.length}）</h4><div class="aq-dex">${fs.map((f) =>
        `<div class="aq-dex-one${got.has(f.id) ? '' : ' no'}"><img src="${fishUrl(f.id, false, shiny && got.has(f.id))}" alt=""><small>${got.has(f.id) ? esc(f.name) : '？？？'}</small></div>`).join('')}</div>`;
    }).join('');
  }

  // ───────────────────────── 儲值 ─────────────────────────
  function openTopup() {
    const w = sheet('儲值', null);
    w.refresh = () => coins(w);
    const log = (Tank.data.redeem_log || []).slice().reverse().slice(0, 30);
    w.body.innerHTML = `<div class="aq-topup"><img src="${ART}ui/topup_big.webp" alt="">
      <p>儲值請聯繫客服，取得兌換碼後在<b>電腦版</b>魚缸的「儲值」輸入。每組只能用一次，用過就失效。</p>
      <p class="aq-dim">兌換到的棉花糖手機、電腦都看得到（同一缸）</p>
      <h4>兌換紀錄</h4>${log.length ? log.map((x) => `<div class="aq-log"><span>${esc(x.time)}</span><b>+${x.n}</b></div>`).join('') : '<p class="aq-dim">還沒有</p>'}</div>`;
  }

  const OPEN = { wheel: openFishy, shop: openShop, arrange: openArrange, dex: openDex, topup: openTopup };
  window.AqWin = {
    open(k) { if (stack.length) return; (OPEN[k] || (() => {}))(); },
    refresh() { for (const w of stack) if (w.refresh && !w.busy) w.refresh(); else coins(w); },
    closeTop() { const w = stack[stack.length - 1]; if (!w) return false; if (!w.busy) close(w); return true; },
    closeAll() { while (stack.length) { const w = stack.pop(); w.el.remove(); } },
  };
})();
