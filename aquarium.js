// 焙焙魚缸（手機版）：跟電腦版共用同一缸魚。
// 規則：電腦版 aquarium.py 的 Tank；每個會改存檔的動作都是一筆 action（aqops.js），套用＋記進 pending 等上傳。
// 同步：跟記帳同一個 Apps Script，另存一份 ns＝<ns>-aq（見電腦版 aquarium_sync.py，兩邊流程一樣）。
// 畫面：總覽的「🐟 焙焙魚缸」打開全螢幕魚缸（canvas）；魚魚／商店／佈置／圖鑑／儲值 在 aqwin.js。
(function () {
  'use strict';
  const OPS = window.AqOps;
  const ART = 'art/aq/';
  const LS = 'bookkeeping-aq';

  // ── 規則常數（跟 aquarium.py 一樣）──
  const RARITY = { //  掉棉花糖 賣價 幼魚寬 成魚寬 中文
    common: [1, 30, 30, 48, '普通'], rare: [2, 80, 32, 54, '稀有'], epic: [4, 250, 34, 60, '史詩'],
    legendary: [8, 800, 36, 68, '傳說'], zodiac: [8, 0, 36, 68, '星座限定'], holiday: [8, 0, 36, 68, '節日限定'],
  };
  const EGG_ODDS = [['common', 65], ['rare', 25], ['epic', 8], ['legendary', 2]];
  const EGG_PRICE = 100, SHINY_ODDS = 10, PELLETS_PER_FEED = 3, PELLETS_PER_COIN = 2, COIN_AUTO_PICK = 10;
  const FOOD_PACKS = [['基礎飼料', 'food', 10, 20], ['營養飼料', 'food2', 25, 55], ['成長飼料', 'food3', 50, 120]];
  const PELLETS_TO_ADULT = 30, FULL_PER_PELLET = 10, TANK_CAP = 12, DECOR_CAP = 16, DAILY_BONUS = 300;
  const DECOR = {
    plant1: ['長水草', 40, 0.62, true], plant2: ['捲捲水草', 40, 0.5, true], plant3: ['小草叢', 25, 0.34, true], plant4: ['圓葉水草', 30, 0.44, true], plant5: ['小草堆', 20, 0.26, true],
    coral_pink: ['粉珊瑚', 60, 0.38, true], coral_purple: ['紫珊瑚', 60, 0.36, true], coral_orange: ['橘珊瑚', 60, 0.34, true],
    shell1: ['珍珠貝', 50, 0.2, false], shell2: ['小海螺', 30, 0.17, false], rock1: ['圓石頭', 15, 0.2, false], rock2: ['石頭堆', 20, 0.22, false],
    cave: ['星光石洞', 150, 0.42, false], starfish: ['小海星', 25, 0.13, false], chest: ['小寶箱', 200, 0.26, false],
  };
  const START_DECOR = [['plant1', 0.02], ['plant5', 0.1], ['coral_pink', 0.2], ['rock1', 0.34], ['plant3', 0.46], ['coral_purple', 0.6], ['starfish', 0.7], ['cave', 0.8], ['shell1', 0.9], ['plant2', 0.98]];
  const WHEEL_TIERS = [['common', 6, 72], ['rare', 4, 15], ['epic', 3, 9], ['legendary', 2, 4]];
  const REEL_UP = { common: 4, rare: 3, epic: 2 };
  const WHEEL_START_SPINS = 3, SPIN_EVENT_ODDS = 0.12;
  const SPIN_EVENTS = { upgrade: ['等級升級', '停在哪格都再升一級！', 3], double: ['雙倍好運', '這次抽到兩隻！', 3],
    shiny: ['異色大放送', '開箱條異色卡加倍（6 張）！', 2], free: ['免費再轉', '這次不用錢，送回一次！', 3] };
  const TIER_UP = { common: 'rare', rare: 'epic', epic: 'legendary', legendary: 'legendary' };
  const REEL_SHINY = 3, REEL_CARDS = 20, WHEEL_PRICE = 300;
  const ZODIAC_NAMES = { capricorn: '摩羯座魚', aquarius: '水瓶座魚', pisces: '雙魚座魚', aries: '牡羊座魚', taurus: '金牛座魚', gemini: '雙子座魚',
    cancer: '巨蟹座魚', leo: '獅子座魚', virgo: '處女座魚', libra: '天秤座魚', scorpio: '天蠍座魚', sagittarius: '射手座魚' };
  const HOLIDAY_NAMES = { newyear: '新年魚', lunar: '新春魚', valentine: '情人節魚', dragonboat: '端午魚', midautumn: '中秋魚', halloween: '萬聖節魚', christmas: '聖誕魚' };
  const HUNGRY = 15;

  const now = () => Date.now() / 1000;
  // 點裝飾的反應（跟電腦版一樣）：水草珊瑚搖、石頭冒泡、海星翻跟斗、石洞發光、貝殼寶箱掉棉花糖
  const DECOR_ACT = { plant1: 'sway', plant2: 'sway', plant3: 'sway', plant4: 'sway', plant5: 'sway',
    coral_pink: 'sway', coral_purple: 'sway', coral_orange: 'sway',
    rock1: 'bubbles', rock2: 'bubbles', shell2: 'bubbles', starfish: 'jump', cave: 'glow', shell1: 'treasure', chest: 'treasure' };
  const TREASURE = { shell1: [1, 600], chest: [3, 1200] };     // 掉幾顆、冷卻秒數
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const uid16 = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

  // ───────────────────────── 存檔與規則 ─────────────────────────
  const Tank = {
    roster: {}, data: null, base: null, rev: 0, pending: [], onAction: null,

    async init() {
      const r = await fetch(ART + 'fish_roster.json').then((x) => x.json());
      for (const f of r.fish) this.roster[f.id] = f;
      for (const [z, n] of Object.entries(ZODIAC_NAMES)) this.roster['Z_' + z] = this.roster['Z_' + z] || { id: 'Z_' + z, name: n, rarity: 'zodiac' };
      for (const [h, n] of Object.entries(HOLIDAY_NAMES)) this.roster['H_' + h] = this.roster['H_' + h] || { id: 'H_' + h, name: n, rarity: 'holiday' };
      let s = {};
      try { s = JSON.parse(localStorage.getItem(LS + '-' + nsName()) || '{}'); } catch (e) { s = {}; }
      this.data = s.data || null; this.base = s.base || null; this.rev = s.rev || 0; this.pending = s.pending || [];
      if (!this.data) this.data = { coins: 300, food: 30, fish: [], dex: [], awards: {}, made: now() };
      this.fillDefaults();
    },
    fillDefaults() {
      const d = this.data;
      d.awards = d.awards || {};
      if (!d.decor) d.decor = START_DECOR.map(([id, x]) => ({ id, x }));
      for (const k of ['dex', 'storage', 'decor_storage', 'dex_shiny', 'applied']) d[k] = d[k] || [];
      if (d.spins === undefined) d.spins = WHEEL_START_SPINS;
      if (d.prod_at === undefined) d.prod_at = now();
      if (d.prod_frac === undefined) d.prod_frac = 0;
      if (d.made === undefined) d.made = now();
    },
    save() {
      try { localStorage.setItem(LS + '-' + nsName(), JSON.stringify({ data: this.data, base: this.base, rev: this.rev, pending: this.pending })); } catch (e) { /* 空間滿了 */ }
    },
    localProgress() { const d = this.data; return !!(d.fish.length || d.storage.length || d.dex.length); },
    rarity(sid) { return (Tank.roster[sid] || { rarity: 'common' }).rarity; },
    info(sid) { return this.roster[sid] || { id: sid, name: sid, rarity: 'common' }; },
    get coins() { return this.data.coins; },
    get food() { return this.data.food; },
    get spins() { return this.data.spins || 0; },
    fish() { return this.data.fish; },
    isAdult(f) { return f.eaten >= PELLETS_TO_ADULT; },
    fullness(f, t) { return OPS.fullness(f, t || now()); },
    find(uid) { return this.data.fish.find((f) => f.uid === uid) || this.data.storage.find((f) => f.uid === uid) || null; },

    do(ops) {
      const action = { id: uid16(), ops };
      const out = OPS.applyAction(this.data, action, (s) => this.rarity(s));
      this.pending.push(action);
      this.save();
      if (this.onAction) this.onAction();
      return out;
    },
    newFish(sid, shiny) {
      const t = now();
      const f = { uid: `${sid}-${Math.floor(t * 1000)}-${Math.floor(Math.random() * 10000)}`, id: sid, eaten: 0, full: 60.0, fed_at: t, since_coin: 0 };
      const s = shiny === undefined ? Math.random() < (this.shinyMult || 1) / SHINY_ODDS : shiny;
      if (s) f.shiny = true;
      return f;
    },
    feed() { if (this.data.food <= 0) return false; this.do([['food', -1]]); return true; },
    eat(uid, t) {
      t = t || now();
      const f = this.data.fish.find((x) => x.uid === uid);
      if (!f) return null;
      const full = this.fullness(f, t);
      if (full >= 99.5) return null;
      const since = f.since_coin + 1, drop = since >= PELLETS_PER_COIN;
      this.do([['setFish', uid, { full: Math.min(100, full + FULL_PER_PELLET), fed_at: t, eaten: f.eaten + 1, since_coin: drop ? 0 : since }]]);
      if (!drop) return 0;
      const v = RARITY[this.rarity(f.id)][0];
      return this.isAdult(f) ? Math.round(v * 1.5) : v;
    },
    addCoins(n) { this.do([['coins', n]]); },
    addFood(n) { this.do([['food', n]]); },
    buyFood(i) {
      const [, , price, amount] = FOOD_PACKS[i];
      if (this.data.coins < price) return false;
      this.do([['coins', -price], ['food', amount]]);
      return true;
    },
    rollRarity() {
      let r = Math.random() * 100;
      for (const [tier, p] of EGG_ODDS) { if (r < p) return tier; r -= p; }
      return 'common';
    },
    pool(tier) { return Object.values(this.roster).filter((f) => f.rarity === tier).map((f) => f.id); },
    buyEgg() {
      if (this.data.coins < EGG_PRICE || this.data.fish.length >= TANK_CAP) return null;
      const f = this.newFish(pick(this.pool(this.rollRarity())));
      this.do([['coins', -EGG_PRICE], ['addFish', f]]);
      return this.find(f.uid) || f;
    },
    wheel() {
      let w = this.data.wheel;
      const n = WHEEL_TIERS.reduce((s, x) => s + x[1], 0);
      if (!w || w.length !== n || w.some((x) => x.id || !RARITY[x.tier])) { w = this.rollWheel(); this.data.wheel = w; }
      return w;
    },
    rollWheel() {
      const slots = [];
      for (const [tier, n, total] of WHEEL_TIERS) for (let i = 0; i < n; i++) slots.push({ tier, w: total / n });
      for (let k = 0; k < 500; k++) {     // 同等級的格子不能相鄰（頭尾也算）
        const left = {};
        for (const x of slots) (left[x.tier] = left[x.tier] || []).push(x);
        const seq = [];
        while (Object.keys(left).length) {
          const prev = seq.length ? seq[seq.length - 1].tier : null;
          const ok = Object.keys(left).filter((t) => t !== prev && !(seq.length === slots.length - 1 && t === seq[0].tier));
          if (!ok.length) break;
          const most = Math.max(...ok.map((t) => left[t].length));
          const t = pick(ok.filter((t) => left[t].length >= most - 1));
          seq.push(left[t].pop());
          if (!left[t].length) delete left[t];
        }
        if (seq.length === slots.length) return seq;
      }
      return slots;
    },
    spin() {
      if (this.spins <= 0 && this.data.coins < WHEEL_PRICE) return null;
      const ops = this.spins > 0 ? [['spins', -1]] : [['coins', -WHEEL_PRICE]];
      const wheel = this.wheel();
      let r = Math.random() * wheel.reduce((s, x) => s + x.w, 0), idx = wheel.length - 1;
      for (let i = 0; i < wheel.length; i++) { if (r < wheel[i].w) { idx = i; break; } r -= wheel[i].w; }
      let event = null;
      const slot = wheel[idx].tier;
      if (Math.random() < SPIN_EVENT_ODDS) {
        const ks = Object.entries(SPIN_EVENTS).flatMap(([k, v]) => Array(v[2]).fill(k));
        event = pick(ks);
        if (event === 'upgrade' && slot === 'legendary') event = 'double';
      }
      let tier = event === 'upgrade' ? TIER_UP[slot] : slot;
      if (event === 'free') ops.push(['spins', 1]);
      const stages = [];
      const nShiny = REEL_SHINY * (event === 'shiny' ? 2 : 1) * (this.shinyMult || 1);
      let pool;
      for (;;) {
        pool = this.pool(tier);
        const nUp = REEL_UP[tier] || 0;
        let ids = [];
        while (ids.length < REEL_CARDS - nUp) ids = ids.concat(shuffle(pool.slice()));
        const reel = ids.slice(0, REEL_CARDS - nUp).map((id) => ({ id, shiny: false }));
        for (const k of shuffle([...reel.keys()]).slice(0, nShiny)) reel[k].shiny = true;
        for (let i = 0; i < nUp; i++) reel.splice(Math.floor(Math.random() * (reel.length + 1)), 0, { up: true, to: TIER_UP[tier] });
        const p = Math.floor(Math.random() * REEL_CARDS);
        stages.push({ tier, reel, pick: p });
        if (!reel[p].up) break;
        tier = TIER_UP[tier];
      }
      const last = stages[stages.length - 1], card = last.reel[last.pick];
      const fish = this.newFish(card.id, card.shiny);
      const bonus = event === 'double' ? this.newFish(pick(pool)) : null;
      ops.push(['addFish', fish]);
      if (bonus) ops.push(['addFish', bonus]);
      ops.push(['set', 'wheel', this.rollWheel()]);
      this.do(ops);
      return { idx, wheel, tier, event, stages, fish: this.find(fish.uid) || fish, bonus: bonus ? this.find(bonus.uid) || bonus : null };
    },
    sellPrice(f) {
      let p = RARITY[this.rarity(f.id)][1];
      if (this.isAdult(f)) p *= 2;
      return f.shiny ? p * 2 : p;
    },
    sell(uid) {
      const f = this.find(uid);
      if (!f || this.sellPrice(f) <= 0) return 0;
      return this.do([['sell', uid, this.sellPrice(f)]])[0];
    },
    store(uid) {
      const f = this.data.fish.find((x) => x.uid === uid);
      if (!f) return false;
      this.do([['move', uid, 'storage', { full: this.fullness(f), fed_at: now() }]]);
      return true;
    },
    takeOut(uid) {
      if (!this.data.storage.find((x) => x.uid === uid) || this.data.fish.length >= TANK_CAP) return false;
      this.do([['move', uid, 'fish', { fed_at: now() }]]);
      return true;
    },
    decorSet(decor, storage, coins) { this.do((coins ? [['coins', -coins]] : []).concat([['decor', decor, storage]])); },
    buyDecor(did, x) {
      if (!DECOR[did] || this.data.coins < DECOR[did][1]) return false;
      const decor = this.data.decor.slice(), st = this.data.decor_storage.slice();
      if (decor.length < DECOR_CAP) decor.push({ id: did, x }); else st.push({ id: did });
      this.decorSet(decor, st, DECOR[did][1]);
      return true;
    },
    decorStore(i) {
      const decor = this.data.decor.slice();
      if (!decor[i]) return false;
      this.decorSet(decor, this.data.decor_storage.concat([{ id: decor.splice(i, 1)[0].id }]));
      return true;
    },
    decorPlace(i, x) {
      const st = this.data.decor_storage.slice();
      if (!st[i] || this.data.decor.length >= DECOR_CAP) return false;
      this.decorSet(this.data.decor.concat([{ id: st.splice(i, 1)[0].id, x }]), st);
      return true;
    },
    decorMove(i, x) {
      const decor = this.data.decor.map((d) => Object.assign({}, d));
      if (!decor[i]) return false;
      decor[i].x = x;
      this.decorSet(decor, this.data.decor_storage);
      return true;
    },
    produceRate(f) { return OPS.produceRate(f, (s) => this.rarity(s)); },
    produce() {
      const probe = clone({ fish: this.data.fish, prod_at: this.data.prod_at, prod_frac: this.data.prod_frac, coins: this.data.coins });
      const t = now();
      if (OPS.produce(probe, t, (s) => this.rarity(s)) === 0 && probe.prod_frac === this.data.prod_frac) return 0;
      return this.do([['produce', t]])[0];
    },
    dailyBonus(today) {
      if (this.data.daily === today) return 0;
      return this.do([['daily', today, DAILY_BONUS]])[0];
    },
  };

  function nsName() { return (typeof SYNC_NS !== 'undefined' ? SYNC_NS : 'main') + '-aq'; }

  // ───────────────────────── 雲端同步（跟 aquarium_sync.py 一樣）─────────────────────────
  const Sync = {
    busy: false, pushAt: null, nextPull: 0, sending: 0, sentData: null, status: 'idle',
    enabled() { return typeof sync !== 'undefined' && sync.key && typeof SYNC_URL !== 'undefined'; },
    async request(payload) {
      const ns = nsName();
      const resp = payload === undefined
        ? await fetch(`${SYNC_URL}?key=${encodeURIComponent(sync.key)}&ns=${ns}`, { cache: 'no-store' })
        : await fetch(SYNC_URL, { method: 'POST', body: JSON.stringify(Object.assign({ key: sync.key, ns }, payload)) });
      const r = await resp.json();
      if (!r.ok && !r.conflict) throw new Error(r.error || 'cloud error');
      return r;
    },
    cloudTank(r) { const t = r.data && r.data.aquarium; return t && typeof t === 'object' && t.fish ? t : null; },
    changed() { if (this.pushAt === null) this.pushAt = Date.now() + 2000; },
    async run(kind, payload) {
      this.busy = true;
      try {
        const r = await this.request(payload);
        this.busy = false;
        if (kind === 'pull') this.onPull(r); else this.onPush(r);
      } catch (e) {
        this.busy = false;
        this.status = 'offline';
        if (Tank.pending.length && this.pushAt === null) this.pushAt = Date.now() + 30000;
      }
    },
    pull() { if (!this.busy && this.enabled()) { this.nextPull = Date.now() + 20000; this.run('pull'); } },
    push() {
      this.pushAt = null;
      this.sending = Tank.pending.length;
      this.sentData = clone(Tank.data);
      this.run('push', { baseRev: Tank.rev, data: { companies: [], aquarium: Tank.data } });
    },
    tick() {
      if (!this.enabled() || this.busy) return;
      const t = Date.now();
      if (this.pushAt !== null && t >= this.pushAt) this.push();
      else if (t >= this.nextPull) this.pull();
    },
    adopt(cloud, rev) {
      const first = !Tank.base;
      if (first) Tank.pending = [];                // 第一次拿到雲端魚缸：手機原本的（不該有）全部以雲端為準
      const before = Tank.data;
      Tank.base = clone(cloud); Tank.rev = rev;
      Tank.data = OPS.rebase(cloud, Tank.pending, (s) => Tank.rarity(s));
      Tank.fillDefaults();
      Tank.save();
      View.replaced(before, Tank.data);
      if (first && View.open) View.welcome();
    },
    onPull(r) {
      this.status = 'ok';
      const cloud = this.cloudTank(r), rev = r.rev || 0;
      if (!cloud) { this.noTank = true; View.gate(); return; }      // 雲端還沒有魚缸：手機不自己開一缸，等電腦版先傳上去
      this.noTank = false;
      if (rev !== Tank.rev) {
        this.adopt(cloud, rev);
        if (Tank.pending.length) this.changed();
      }
    },
    onPush(r) {
      if (r.conflict) {
        const cloud = this.cloudTank(r);
        if (cloud) this.adopt(cloud, r.rev || 0); else Tank.rev = r.rev || 0;
        this.pushAt = Date.now();
        return;
      }
      this.status = 'ok';
      Tank.pending.splice(0, this.sending);
      Tank.base = this.sentData;
      Tank.rev = r.rev || Tank.rev;
      if (Tank.pending.length) this.changed();
      Tank.save();
    },
  };

  // ───────────────────────── 圖片 ─────────────────────────
  const imgs = {};
  function img(path) {
    if (!imgs[path]) { const im = new Image(); im.src = ART + path + '.webp'; imgs[path] = im; }
    return imgs[path];
  }
  const ready = (im) => im && im.complete && im.naturalWidth > 0;
  const shinyCache = {};
  // 異色：跟電腦版 shiny_recolor 完全一樣——HSV 色相（0~255 刻度）轉 70+h%116、彩度 ×1.15（每種魚固定）
  function shinyShift(sid) {
    let h = 0;
    [...sid].forEach((c, i) => { h += c.charCodeAt(0) * (i + 1); });
    return 70 + (h % 116);
  }
  function recolor(base, shift) {
    const c = document.createElement('canvas');
    c.width = base.naturalWidth; c.height = base.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(base, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const r = p[i], gg = p[i + 1], b = p[i + 2];
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), v = mx;
      let s = mx === 0 ? 0 : Math.round((mx - mn) * 255 / mx), h = 0;
      if (mx !== mn) {
        const dd = mx - mn;
        let hh = mx === r ? (gg - b) / dd : mx === gg ? 2 + (b - r) / dd : 4 + (r - gg) / dd;
        hh = (hh / 6) % 1; if (hh < 0) hh += 1;
        h = Math.round(hh * 255) & 255;
      }
      h = (h + shift) % 256;
      s = Math.min(255, Math.round(s * 1.15));
      // HSV → RGB
      const hf = h / 255 * 6, sf = s / 255, i6 = Math.floor(hf) % 6, f = hf - Math.floor(hf);
      const P = v * (1 - sf), Q = v * (1 - sf * f), T = v * (1 - sf * (1 - f));
      const rgb = [[v, T, P], [Q, v, P], [P, v, T], [P, Q, v], [T, P, v], [v, P, Q]][i6];
      p[i] = Math.round(rgb[0]); p[i + 1] = Math.round(rgb[1]); p[i + 2] = Math.round(rgb[2]);
    }
    g.putImageData(d, 0, 0);
    return c;
  }
  function fishImg(sid, adult, shiny) {
    const base = img(`fish/${sid}_${adult ? 'a' : 'b'}`);
    if (!shiny) return base;
    const key = sid + (adult ? 'a' : 'b');
    if (shinyCache[key]) return shinyCache[key];
    if (!ready(base)) return base;
    shinyCache[key] = recolor(base, shinyShift(sid));
    return shinyCache[key];
  }
  const isReady = (im) => im instanceof HTMLCanvasElement || ready(im);

  // ───────────────────────── 畫面 ─────────────────────────
  const View = {
    open: false, el: null, cv: null, g: null, W: 0, H: 0, dpr: 1, sandY: 0,
    actors: {}, pellets: [], coins: [], bubbles: [], floats: [], last: 0, incomeAt: 0, eggs: [], held: new Set(), dfx: {},

    async show() {
      if (!Tank.data) await Tank.init();
      this.synced = !!Tank.base;
      Tank.onAction = () => { Sync.changed(); this.hud(); };
      if (this.el) { this.el.hidden = false; }
      else this.build();
      this.open = true;
      document.body.classList.add('aq-open');
      this.resize();
      Sync.pull();
      this.gate();
      if (Tank.base) this.welcome();
      this.last = performance.now();
      requestAnimationFrame((t) => this.frame(t));
      history.pushState({ aq: 1 }, '');
    },
    hide() {
      this.open = false;
      if (this.el) this.el.hidden = true;
      document.body.classList.remove('aq-open');
      if (window.AqWin) window.AqWin.closeAll();
      Tank.save();
    },
    build() {
      const el = document.createElement('div');
      el.className = 'aq-screen';
      el.innerHTML = `
        <div class="aq-top">
          <button class="aq-close" aria-label="關閉">✕</button>
          <div class="aq-title">焙焙魚缸</div>
          <div class="aq-stats"><span class="aq-stat"><img src="${ART}ui/marsh.webp" alt="">${''}<b data-k="coins">0</b></span>
            <span class="aq-stat"><img src="${ART}ui/food.webp" alt=""><b data-k="food">0</b></span></div>
        </div>
        <div class="aq-tankwrap"><canvas class="aq-tank"></canvas><div class="aq-hint" hidden></div><div class="aq-sync" hidden></div></div>
        <div class="aq-btns">
          ${[['wheel', '魚魚', 'fishhead'], ['shop', '商店', 'shop'], ['arrange', '佈置', 'arrange'], ['dex', '圖鑑', 'dex'], ['topup', '儲值', 'topup']]
            .map(([k, n, ic]) => `<button class="aq-btn" data-aq="${k}"><span class="aq-btn-ic"><img src="${ART}ui/${ic}.webp" alt=""></span>${n}${k === 'wheel' ? '<i class="aq-badge" hidden></i>' : ''}</button>`).join('')}
        </div>
        <div class="aq-tip">點水面撒飼料，魚吃了會掉棉花糖；點一下棉花糖撿起來</div>`;
      document.body.appendChild(el);
      this.el = el;
      this.cv = el.querySelector('canvas');
      this.g = this.cv.getContext('2d');
      el.querySelector('.aq-close').onclick = () => history.back();
      el.querySelectorAll('[data-aq]').forEach((b) => { b.onclick = () => window.AqWin && window.AqWin.open(b.dataset.aq); });
      this.cv.addEventListener('pointerdown', (e) => this.tap(e));
      window.addEventListener('resize', () => this.open && this.resize());
      window.addEventListener('popstate', () => { if (this.open) { if (window.AqWin && window.AqWin.closeTop()) { history.pushState({ aq: 1 }, ''); return; } this.hide(); } });
      document.addEventListener('visibilitychange', () => { if (!document.hidden && this.open) { Sync.pull(); if (Tank.base) this.welcome(); } });
    },
    resize() {
      const wrap = this.el.querySelector('.aq-tankwrap');
      const r = wrap.getBoundingClientRect();
      this.dpr = Math.min(3, window.devicePixelRatio || 1);
      this.W = r.width; this.H = r.height;
      this.cv.width = Math.round(r.width * this.dpr); this.cv.height = Math.round(r.height * this.dpr);
      this.sandY = this.H * 0.88;
      this.scale = Math.max(1.3, Math.min(2.2, this.H / 190));
      this.hud();
    },
    hud() {
      if (!this.el) return;
      this.el.querySelector('[data-k=coins]').textContent = Math.floor(Tank.coins).toLocaleString();
      this.el.querySelector('[data-k=food]').textContent = Tank.food;
      const badge = this.el.querySelector('.aq-badge');
      badge.hidden = Tank.spins <= 0; badge.textContent = Tank.spins;
      const hint = this.el.querySelector('.aq-hint');
      hint.hidden = Tank.fish().length > 0 || this.eggs.length > 0 || this.held.size > 0;
      hint.textContent = '點下面的「魚魚」抽魚！';
      if (window.AqWin) window.AqWin.refresh();
    },
    toast(text) {
      const t = document.createElement('div');
      t.className = 'aq-toast'; t.textContent = text;
      this.el.appendChild(t);
      setTimeout(() => t.remove(), 2600);
    },
    welcome() {
      const away = Tank.produce();
      const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const daily = Tank.dailyBonus(iso);
      const msg = [];
      if (daily) msg.push(`今日禮物 +${daily}`);
      if (away) msg.push(`魚魚幫你賺了 +${away}`);
      if (msg.length) this.toast('🍡 ' + msg.join('、'));
      this.incomeAt = performance.now() + 60000;
      this.hud();
    },
    // 第一次：還沒跟雲端拿到魚缸前不能玩（不然手機自己開一缸會蓋掉電腦的）
    gate() {
      if (!this.el) return;
      let g = this.el.querySelector('.aq-gate');
      const need = !Tank.base;
      if (!need) { if (g) g.remove(); return; }
      if (!g) { g = document.createElement('div'); g.className = 'aq-gate'; this.el.appendChild(g); }
      g.innerHTML = Sync.noTank
        ? '<div><b>🐟 先在電腦版打開一次魚缸</b><p>手機跟電腦是同一缸魚，電腦版更新後打開一次，這裡就會出現囉</p></div>'
        : (Sync.enabled() ? '<div><b>連線中…</b><p>正在拿電腦版的魚缸</p></div>' : '<div><b>還沒連上雲端</b><p>先在設定裡輸入連線碼</p></div>');
    },
    replaced(before, after) {
      this.gate();
      this.hud();
      if (window.AqWin) window.AqWin.refresh();
    },
    // 魚的大小（跟電腦版一樣：等級＋幼魚/成魚，再乘手機的縮放）
    fishW(f) { const r = RARITY[Tank.rarity(f.id)] || RARITY.common; return (Tank.isAdult(f) ? r[3] : r[2]) * this.scale; },
    actor(f) {
      let a = this.actors[f.uid];
      if (!a) {
        a = this.actors[f.uid] = { x: rand(30, this.W - 30), y: rand(this.H * 0.12, this.sandY - 20), tx: null, ty: null, wait: rand(0, 2),
          facing: Math.random() < 0.5 ? -1 : 1, ph: rand(0, 6.28), speed: rand(0.8, 1.2), chomp: 0 };
      }
      return a;
    },
    tap(e) {
      const r = this.cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (window.AqEvents && window.AqEvents.press(x, y)) return;   // 事件裡可以點的東西優先
      for (let i = this.coins.length - 1; i >= 0; i--) {         // 撿棉花糖
        const c = this.coins[i];
        if (Math.hypot(c.x - x, c.y - y) < 26) { this.pickCoin(i); return; }
      }
      const hit = this.decorHit(x, y);
      if (hit) { this.interact(hit); return; }
      if (y > this.sandY) return;
      if (!Tank.fish().length) { this.float(x, y, '還沒有魚喔，先去「魚魚」抽一隻', '#8A829A'); return; }
      if (!Tank.feed()) { this.float(x, y, '飼料吃完了，去商店買', '#C0504D'); return; }
      for (let i = 0; i < PELLETS_PER_FEED; i++) this.pellets.push({ x: x + rand(-14, 14), y: Math.max(8, y - 30) + rand(-6, 6), vy: rand(18, 26), life: 0 });
      this.hud();
    },
    // 裝飾在畫面上的位置（畫圖和點擊共用）
    decorBox(d, i) {
      const im = img('decor/' + d.id), info = DECOR[d.id];
      if (!info || !ready(im)) return null;
      const h = info[2] * (this.H * 0.62), w = h * im.naturalWidth / im.naturalHeight;
      return { i, d, im, info, w, h, x: d.x * (this.W - w * 0.3) + w * 0.15, y: this.sandY + 6 };
    },
    decorHit(x, y) {
      const list = Tank.data.decor;
      for (let i = list.length - 1; i >= 0; i--) {
        const b = this.decorBox(list[i], i);
        if (b && Math.abs(x - b.x) < b.w / 2 && y > b.y - b.h && y < b.y) return b;
      }
      return null;
    },
    spark(x, y, color, n) { if (window.AqEvents) window.AqEvents.spark(x, y, color, n); },
    interact(b) {
      const act = DECOR_ACT[b.d.id] || 'bubbles', st = this.dfx[b.i] = this.dfx[b.i] || { ph: 0, boost: 0, anim: null };
      const x = b.x, top = b.y - b.h, s = this.scale / 1.6;
      if (act === 'sway') {
        st.boost = 2.5;
        for (let k = 0; k < 3; k++) this.bubbles.push({ x: x + rand(-0.3, 0.3) * b.w, y: top + b.h * 0.3, r: rand(2, 4), v: rand(20, 30), ph: rand(0, 6) });
        this.scare(x, 80 * s);
      } else if (act === 'bubbles') {
        st.anim = { kind: 'wobble', t: 0, life: 0.6 };
        for (let k = 0; k < 7; k++) setTimeout(() => this.bubbles.push({ x: x + rand(-5, 5) * s, y: top + 3, r: rand(2, 5), v: rand(22, 32), ph: rand(0, 6) }), k * 110);
      } else if (act === 'jump') {
        st.anim = { kind: 'jump', t: 0, life: 0.8 };
        this.spark(x, top, '#FFE08A', 5);
      } else if (act === 'glow') {
        st.anim = { kind: 'glow', t: 0, life: 1.6 };
        this.spark(x, top + b.h * 0.55, '#FFF0A8', 8);
        this.lure(x, top + b.h * 0.5);
      } else if (act === 'treasure') {
        st.anim = { kind: 'wobble', t: 0, life: 0.7 };
        const [n, cd] = TREASURE[b.d.id] || [1, 600];
        const cds = Object.assign({}, Tank.data.decor_cd || {}), key = `${b.d.id}-${b.i}`;
        const left = (cds[key] || 0) + cd - now();
        if (left > 0) { this.float(x, top - 8, `空空的～${Math.ceil(left / 60)} 分鐘後再來`, '#8A829A'); return; }
        cds[key] = now();
        Tank.do([['set', 'decor_cd', cds]]);
        this.spark(x, top + 6, '#FFD664', 8);
        for (let k = 0; k < n; k++) this.coins.push({ x: x + (k - (n - 1) / 2) * 16 * s, y: top, v: 1, vy: 20, t: 0 });
        this.float(x, top - 8, '找到棉花糖了！', '#E0679A');
      }
    },
    scare(x, radius) {                // 附近的魚嚇一跳游開
      for (const a of Object.values(this.actors)) {
        if (Math.abs(a.x - x) >= radius) continue;
        a.tx = Math.min(Math.max(a.x + (a.x >= x ? 100 : -100) * this.scale / 1.6, 20), this.W - 20);
        a.ty = a.y; a.flee = 0.8; a.wait = 0;
      }
    },
    lure(x, y) {                      // 石洞發光：最近兩隻魚游過來看
      const near = Object.values(this.actors).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y));
      for (const a of near.slice(0, 2)) {
        a.tx = Math.min(Math.max(x + rand(-30, 30), 20), this.W - 20);
        a.ty = Math.min(Math.max(y + rand(-12, 12), this.H * 0.1), this.sandY - 15);
        a.wait = 0;
      }
    },
    pickCoin(i) {
      const c = this.coins.splice(i, 1)[0];
      Tank.addCoins(c.v);
      this.float(c.x, c.y - 18, `+${c.v}`, '#E8739B');
      this.hud();
    },
    float(x, y, text, color) {        // 字不要超出魚缸左右邊
      const half = Math.min(this.W / 2 - 4, text.length * 8 + 6);
      this.floats.push({ x: Math.min(Math.max(x, half), this.W - half), y: Math.max(y, 18), text, color, t: 0 });
    },
    frame(t) {
      if (!this.open) return;
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      Sync.tick();
      if (t > this.incomeAt && Tank.base) {                                     // 每分鐘結算一次掛機收入
        this.incomeAt = t + 60000;
        if (Tank.produce()) this.hud();
      }
      this.step(dt, t / 1000);
      this.draw(t / 1000);
      requestAnimationFrame((tt) => this.frame(tt));
    },
    step(dt, T) {
      if (window.AqEvents) window.AqEvents.step(dt);
      const fish = Tank.fish();
      const alive = new Set(fish.map((f) => f.uid));
      for (const uid of Object.keys(this.actors)) if (!alive.has(uid)) delete this.actors[uid];
      // 飼料往下沉，掉到沙上 6 秒後消失
      for (const p of this.pellets) {
        if (p.y < this.sandY - 4) p.y += p.vy * dt; else p.life += dt;
      }
      this.pellets = this.pellets.filter((p) => p.life < 6 && !p.eaten);
      const tnow = now();
      for (const f of fish) {
        if (this.held.has(f.uid) || this.eggs.some((e) => e.uid === f.uid)) continue;
        const a = this.actor(f);
        const w = this.fishW(f);
        // 有飼料又不太飽：游去吃最近的那顆
        let target = null;
        if (this.pellets.length && Tank.fullness(f, tnow) < 99.5) {
          target = this.pellets.reduce((b, p) => (!b || Math.hypot(p.x - a.x, p.y - a.y) < Math.hypot(b.x - a.x, b.y - a.y) ? p : b), null);
        }
        if (target) { a.tx = target.x; a.ty = target.y; a.wait = 0; }
        else if (a.party) { a.tx = a.party[0]; a.ty = a.party[1]; a.wait = 0; }   // 魚群派對：繞圈
        else if (a.tx === null || (Math.hypot(a.tx - a.x, a.ty - a.y) < 6)) {
          a.wait -= dt;
          if (a.wait <= 0) { a.tx = rand(w * 0.5, this.W - w * 0.5); a.ty = rand(this.H * 0.1, this.sandY - w * 0.4); a.wait = rand(0.5, 3); }
        }
        if (a.tx !== null) {
          const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
          if (a.flee > 0) a.flee -= dt;
          const sp = (target ? 95 : a.party ? 120 : a.flee > 0 ? 130 : 32) * a.speed * this.scale / 1.6;
          if (d > 1) { a.x += dx / d * Math.min(d, sp * dt); a.y += dy / d * Math.min(d, sp * dt); }
          if (Math.abs(dx) > 3) a.facing = dx > 0 ? 1 : -1;
          if (target && d < w * 0.3) {
            target.eaten = true;
            a.chomp = 0.25;
            const coin = Tank.eat(f.uid, tnow);
            if (coin) this.coins.push({ x: a.x, y: a.y, v: coin, vy: 20, t: 0 });
            if (Tank.isAdult(f) && f.eaten === PELLETS_TO_ADULT) this.float(a.x, a.y - 20, '長大了！', '#E8739B');
          }
        }
        a.chomp = Math.max(0, a.chomp - dt);
      }
      for (let i = this.coins.length - 1; i >= 0; i--) {         // 棉花糖沉到底，10 秒沒點自動撿
        const c = this.coins[i];
        c.t += dt;
        if (c.y < this.sandY) c.y += c.vy * dt;
        if (c.t > COIN_AUTO_PICK) this.pickCoin(i);
      }
      if (Math.random() < dt * 1.2) this.bubbles.push({ x: rand(0, this.W), y: this.sandY, r: rand(2, 5), v: rand(14, 26), ph: rand(0, 6) });
      for (const b of this.bubbles) b.y -= b.v * dt;
      this.bubbles = this.bubbles.filter((b) => b.y > -10);
      for (const fl of this.floats) { fl.t += dt; fl.y -= 18 * dt; }
      this.floats = this.floats.filter((fl) => fl.t < 1.6);
      for (const k of Object.keys(this.dfx)) {                   // 裝飾的動畫
        const st = this.dfx[k];
        st.ph += dt * (1.3 + (st.boost > 0 ? 9 * Math.min(1, st.boost) : 0));
        if (st.boost > 0) st.boost -= dt;
        if (st.anim && (st.anim.t += dt) >= st.anim.life) st.anim = null;
      }
      for (const e of this.eggs) e.t += dt;
      this.eggs = this.eggs.filter((e) => e.t < e.dur);
    },
    draw(T) {
      const g = this.g, W = this.W, H = this.H;
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const bg = img('tank_bg');
      if (ready(bg)) {                                              // 背景圖鋪滿（cover）
        const s = Math.max(W / bg.naturalWidth, H / bg.naturalHeight);
        const bw = bg.naturalWidth * s, bh = bg.naturalHeight * s;
        g.drawImage(bg, (W - bw) / 2, (H - bh) / 2, bw, bh);
      } else {
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#C8ECFA'); gr.addColorStop(1, '#96D2EE');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      }
      // 光束
      g.save(); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const x = W * (0.25 + i * 0.27), a = 0.06 + 0.04 * Math.sin(T * 0.5 + i * 2);
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + W * 0.1, 0); g.lineTo(x - W * 0.05, H); g.lineTo(x - W * 0.2, H); g.fill();
      }
      g.restore();
      // 裝飾（底部對齊沙面）
      Tank.data.decor.forEach((d, i) => {
        const b = this.decorBox(d, i);
        if (!b) return;
        const st = this.dfx[i], an = st && st.anim, k = an ? an.t / an.life : 0;
        const { w, h } = b;
        let y = b.y, rot = 0;
        if (an && an.kind === 'wobble') rot = Math.sin(k * Math.PI * 4) * 0.16 * (1 - k);
        if (an && an.kind === 'jump') { rot = -k * Math.PI * 2; y -= Math.sin(k * Math.PI) * 35 * this.scale / 1.6; }
        if (an && an.kind === 'glow') {
          const r = w * 0.6, gr = g.createRadialGradient(b.x, y - h * 0.45, 0, b.x, y - h * 0.45, r);
          gr.addColorStop(0, `rgba(255,236,160,${0.75 * Math.sin(k * Math.PI)})`); gr.addColorStop(1, 'rgba(255,236,160,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(b.x, y - h * 0.45, r, 0, 6.29); g.fill();
        }
        g.save(); g.translate(b.x, y);
        if (an && an.kind === 'jump') { g.translate(0, -h / 2); g.rotate(rot); g.translate(0, h / 2); } else if (rot) g.rotate(rot);
        const ph = st ? st.ph : T * 1.3;
        if (b.info[3]) g.transform(1, 0, Math.sin(ph + d.x * 9) * (st && st.boost > 0 ? 0.12 : 0.05), 1, 0, 0);
        g.drawImage(b.im, -w / 2, -h, w, h); g.restore();
      });
      // 泡泡
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1;
      for (const b of this.bubbles) { g.beginPath(); g.arc(b.x + Math.sin(T * 2 + b.ph) * 3, b.y, b.r, 0, 6.29); g.stroke(); }
      // 飼料
      g.fillStyle = '#C98A4B';
      for (const p of this.pellets) { g.beginPath(); g.arc(p.x, p.y, 2.6, 0, 6.29); g.fill(); }
      // 魚
      const tnow = now();
      for (const f of Tank.fish()) {
        if (this.held.has(f.uid) || this.eggs.some((e) => e.uid === f.uid)) continue;
        const a = this.actors[f.uid]; if (!a) continue;
        const im = fishImg(f.id, Tank.isAdult(f), !!f.shiny);
        if (!isReady(im)) continue;
        const w = this.fishW(f), h = w * (im.height || im.naturalHeight) / (im.width || im.naturalWidth);
        const tier = Tank.rarity(f.id);
        const bob = Math.sin(T * 2 + a.ph) * 2;
        if (f.shiny || ['epic', 'legendary', 'zodiac', 'holiday'].includes(tier)) {
          const col = f.shiny ? `hsla(${(T * 60) % 360},90%,75%,.45)` : { epic: 'rgba(255,214,240,.5)', legendary: 'rgba(255,228,150,.55)', zodiac: 'rgba(205,200,255,.55)', holiday: 'rgba(255,196,205,.55)' }[tier];
          const gr = g.createRadialGradient(a.x, a.y + bob, 0, a.x, a.y + bob, w * 0.55);
          gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(a.x, a.y + bob, w * 0.55, 0, 6.29); g.fill();
        }
        g.save(); g.translate(a.x, a.y + bob);
        // 原圖魚頭朝右；往左游就左右翻；身體輕輕擺動
        g.scale(a.facing, 1);
        g.rotate(Math.sin(T * 3 + a.ph) * 0.04);
        const sq = 1 + (a.chomp > 0 ? 0.06 : 0);
        g.drawImage(im, -w / 2 * sq, -h / 2, w * sq, h);
        g.restore();
        if (Tank.fullness(f, tnow) < HUNGRY) {
          g.font = `${12 * this.scale / 1.6 + 6}px sans-serif`; g.textAlign = 'center';
          g.fillText('🍤', a.x, a.y - h / 2 - 4 + Math.sin(T * 3) * 2);
        }
      }
      // 孵化中的蛋
      for (const e of this.eggs) {
        const im = img('egg/egg');
        if (!ready(im)) continue;
        const k = e.t / e.dur, s = 46 * this.scale / 1.6, sh = Math.sin(e.t * 30) * (k > 0.5 ? 0.15 : 0.05);
        g.save(); g.translate(e.x, e.y); g.rotate(sh); g.globalAlpha = k > 0.9 ? (1 - k) * 10 : 1;
        g.drawImage(im, -s / 2, -s * 0.6, s, s * 1.2); g.restore();
      }
      // 棉花糖
      const marsh = img('items/marsh_pink');
      for (const c of this.coins) {
        if (!ready(marsh)) break;
        const s = 22 + Math.sin(T * 4 + c.x) * 1.5;
        g.drawImage(marsh, c.x - s / 2, c.y - s, s, s);
      }
      if (window.AqEvents) window.AqEvents.draw(g, T);
      // 飄字
      g.textAlign = 'center'; g.font = 'bold 15px "jf-openhuninn", sans-serif';
      for (const fl of this.floats) {
        g.globalAlpha = Math.max(0, 1 - fl.t / 1.6);
        g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(fl.text, fl.x, fl.y);
        g.fillStyle = fl.color; g.fillText(fl.text, fl.x, fl.y);
      }
      g.globalAlpha = 1;
    },
    // 新魚：蛋掉下來搖一搖再孵出來（魚魚、魚卵都用這個）
    hold(...fs) { for (const f of fs) if (f) this.held.add(f.uid); },      // 抽到的魚先藏著，動畫演完才孵出來
    hatch(f) {
      if (!f) return;
      this.held.delete(f.uid);
      const a = this.actor(f);
      a.x = rand(this.W * 0.25, this.W * 0.75); a.y = this.sandY - 30;
      this.eggs.push({ uid: f.uid, x: a.x, y: a.y, t: 0, dur: 1.6 });
      setTimeout(() => { this.float(a.x, a.y - 30, Tank.info(f.id).name + (f.shiny ? '（異色！）' : ''), f.shiny ? '#B57EDC' : '#E8739B'); this.hud(); }, 1600);
    },
  };

  window.Aquarium = { Tank, Sync, View, RARITY, EGG_ODDS, EGG_PRICE, FOOD_PACKS, DECOR, DECOR_CAP, TANK_CAP, WHEEL_TIERS, REEL_UP,
    SPIN_EVENTS, TIER_UP, WHEEL_PRICE, SHINY_ODDS, ART, img, ready, fishImg, isReady };
  window.openAquarium = () => View.show();
})();
