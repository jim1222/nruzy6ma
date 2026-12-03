// 焙焙魚缸（手機版）的特殊事件、稀客來訪、互動小遊戲：跟電腦版 aquarium_events.py 同一套玩法和獎勵。
// 魚缸開著時每隔 2～4 分鐘隨機發生一件（同時只有一件），魚缸左上角顯示事件名稱和剩幾秒。
(function () {
  'use strict';
  const A = window.Aquarium;
  const { Tank, View } = A;
  const VISITORS = { jelly: ['水母', 0.9], turtle: ['小海龜', 0.8], whale: ['小鯨魚', 1.6], seahorse: ['海馬', 0.8], octopus: ['章魚', 0.9], mermaid: ['小精靈魚', 0.9] };
  const EVENTS = { // 名稱, 秒數, 權重
    meteor: ['流星雨', 20, 2], rainbow: ['彩虹時光・異色機率加倍', 120, 1], party: ['魚群派對', 15, 2],
    gold: ['金色泡泡', 15, 2], visitor: ['稀客來訪', 26, 3],
    bubbles: ['小遊戲：泡泡連點', 12, 2], treasure: ['小遊戲：找寶藏', 20, 2], hungry: ['小遊戲：大胃王', 20, 2],
  };
  const GAP = [120, 240], FIRST = [40, 80];
  const PINK = '#E0679A', GOLD = '#E8A93A';
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const px = (n) => n * View.scale;              // 跟魚一樣的縮放（電腦版 1px＝手機 scale px），大小比例跟電腦版一致

  const Ev = {
    cur: null, wait: rand(...FIRST), sparks: [],
    available() {
      const fish = Tank.fish(), ok = [];
      for (const [k, [, , w]] of Object.entries(EVENTS)) {
        if ((k === 'party' && fish.length < 3) || (k === 'hungry' && !fish.length)) continue;
        for (let i = 0; i < w; i++) ok.push(k);
      }
      return ok;
    },
    start(kind) {
      if (this.cur) this.end();
      const kinds = this.available();
      kind = kind || (kinds.length ? pick(kinds) : null);
      if (!kind) return;
      const [name, secs] = EVENTS[kind];
      this.cur = { kind, t: 0, secs, objs: [], score: 0, spawn: 0 };
      (this['start_' + kind] || (() => {})).call(this, this.cur);
      const icon = ['meteor', 'rainbow', 'party', 'gold'].includes(kind) ? '✨ ' : ['bubbles', 'treasure', 'hungry'].includes(kind) ? '🎮 ' : '👀 ';
      View.toast(icon + (this.cur.title || name) + '！');
    },
    end() {
      const c = this.cur;
      this.cur = null;
      if (!c) return;
      (this['end_' + c.kind] || (() => {})).call(this, c);
      this.wait = rand(...GAP);
      View.hud();
    },
    step(dt) {
      for (const s of this.sparks) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; }
      this.sparks = this.sparks.filter((s) => s.t < s.life);
      if (!Tank.base) return;                       // 還沒跟雲端拿到魚缸不發生事件
      if (!this.cur) { this.wait -= dt; if (this.wait <= 0) this.start(); return; }
      const c = this.cur;
      c.t += dt;
      this['step_' + c.kind](c, dt);
      if (this.cur === c && (c.secs - c.t <= 0 || c.done)) this.end();
    },
    press(x, y) {
      const c = this.cur;
      if (!c) return false;
      const fn = this['press_' + c.kind];
      return !!(fn && fn.call(this, c, x, y));
    },
    hit(c, x, y, r) { return c.objs.find((o) => !o.dead && Math.hypot(o.x - x, o.y - y) < r) || null; },
    drop(x, y, n, v) {          // 掉 n 顆棉花糖（沉到沙上，10 秒沒點也會自動撿）
      for (let k = 0; k < n; k++) View.coins.push({ x: Math.min(Math.max(x + (k - (n - 1) / 2) * px(8), 14), View.W - 14), y, v, vy: 20, t: 0 });
    },
    spark(x, y, color, n) {
      for (let i = 0; i < (n || 1); i++) {
        this.sparks.push({ x, y, vx: rand(-1, 1) * px(20), vy: rand(-1, 0.4) * px(20), t: 0, life: rand(0.5, 0.9), color: color || `hsl(${rand(0, 360)},90%,75%)`, r: rand(2, 4) });
      }
    },
    gift(n) { Tank.addCoins(n); View.hud(); },

    // ── 流星雨：從右上斜斜劃過，點到掉 3 顆（各 5）；沒接到落地變 1 顆（3）──
    step_meteor(c, dt) {
      c.spawn -= dt;
      if (c.spawn <= 0 && c.t < c.secs - 2) {
        c.spawn = rand(0.7, 1.5);
        c.objs.push({ x: rand(View.W * 0.3, View.W), y: px(rand(2, 14)), vx: -px(55), vy: px(16) });
      }
      for (const o of c.objs.slice()) {
        o.x += o.vx * dt; o.y += o.vy * dt;
        if (o.x < -20 || o.y > View.sandY) {
          if (o.y > View.sandY && o.x > 0) this.drop(o.x, View.sandY - 2, 1, 3);
          c.objs.splice(c.objs.indexOf(o), 1);
        }
      }
    },
    press_meteor(c, x, y) {
      const o = this.hit(c, x, y, px(18));
      if (!o) return false;
      c.objs.splice(c.objs.indexOf(o), 1);
      this.spark(o.x, o.y, '#FFE08A', 8);
      this.drop(o.x, o.y, 3, 5);
      View.float(o.x, o.y - px(8), '接到流星！', GOLD);
      return true;
    },
    // ── 彩虹時光：2 分鐘內抽到的魚異色機率加倍 ──
    start_rainbow() { Tank.shinyMult = 2; },
    end_rainbow() { Tank.shinyMult = 1; },
    step_rainbow(c, dt) { if (Math.random() < dt * 5) this.spark(rand(10, View.W - 10), rand(10, View.sandY - 5)); },
    // ── 魚群派對：魚繞著中間轉圈，結束每隻掉一顆（5）──
    step_party(c, dt) {
      const fish = Tank.fish().filter((f) => View.actors[f.uid] && !View.held.has(f.uid));
      const cx = View.W / 2, cy = View.sandY / 2, rx = View.W * 0.3, ry = View.sandY * 0.28;
      fish.forEach((f, i) => {
        const ang = c.t * 1.3 + i * 6.283 / Math.max(1, fish.length);
        View.actors[f.uid].party = [cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry];
      });
      if (Math.random() < dt * 3 && fish.length) { const a = View.actors[pick(fish).uid]; View.float(a.x, a.y - px(8), pick(['♪', '♫', '♥']), PINK); }
    },
    end_party() {
      for (const f of Tank.fish()) {
        const a = View.actors[f.uid];
        if (a && a.party) { delete a.party; this.drop(a.x, a.y, 1, 5); }
      }
      View.toast('派對結束～每隻魚送你 5 棉花糖');
    },
    // ── 金色泡泡：從沙裡冒出來，點破 +20；浮到水面 +3 ──
    step_gold(c, dt) {
      c.spawn -= dt;
      if (c.spawn <= 0 && c.t < c.secs - 3) {
        c.spawn = rand(0.6, 1.2);
        c.objs.push({ x: rand(20, View.W - 20), y: View.sandY, r: px(rand(7, 10)), ph: rand(0, 6.28), vy: px(rand(10, 16)) });
      }
      for (const o of c.objs.slice()) {
        o.y -= o.vy * dt; o.ph += dt * 2;
        if (o.y < -o.r) { this.gift(3); c.objs.splice(c.objs.indexOf(o), 1); }
      }
    },
    press_gold(c, x, y) {
      const o = this.hit(c, x, y, px(14));
      if (!o) return false;
      c.objs.splice(c.objs.indexOf(o), 1);
      this.spark(o.x, o.y, '#FFD664', 7);
      this.gift(20);
      View.float(o.x, o.y - px(6), '+20', GOLD);
      return true;
    },
    // ── 稀客來訪：慢慢游過去，點到送 100～250 棉花糖（70%）或 40 份飼料；沒點也留 30 ──
    start_visitor(c) {
      const n = pick(Object.keys(VISITORS)), [name, size] = VISITORS[n];
      c.title = `稀客來訪：${name}`;
      const right = Math.random() < 0.5, h = px(30 * size);
      const speed = (View.W + px(80)) / (c.secs - 1);
      c.v = { n, name, x: right ? -px(40) : View.W + px(40), y0: rand(h * 0.6 + 10, View.sandY - h * 0.6), y: 0, vx: right ? speed : -speed, h, gone: false, flip: !right };
    },
    step_visitor(c, dt) {
      const o = c.v;
      o.x += o.vx * dt * (o.gone ? 3 : 1);
      o.y = o.y0 + Math.sin(c.t * 1.6) * px(5);
      if (!o.gone && Math.random() < dt * 2) this.spark(o.x + rand(-1, 1) * o.h * 0.5, o.y + rand(-1, 1) * o.h * 0.4);
      if (o.x < -px(60) || o.x > View.W + px(60)) {
        if (!o.gone) { this.gift(30); View.toast(`${o.name}留下了 30 棉花糖才走～`); }
        c.done = true;
      }
    },
    press_visitor(c, x, y) {
      const o = c.v;
      if (o.gone || Math.abs(o.x - x) > o.h * 0.7 || Math.abs(o.y - y) > o.h * 0.55) return false;
      o.gone = true;
      let gift;
      if (Math.random() < 0.7) { const n = Math.floor(rand(100, 251)); this.gift(n); gift = `${n} 顆棉花糖`; }
      else { Tank.addFood(40); View.hud(); gift = '40 份飼料'; }
      this.spark(o.x, o.y, null, 12);
      View.float(o.x, o.y - o.h * 0.6, `${o.name}送你 ${gift}！`, GOLD);
      return true;
    },
    // ── 小遊戲：泡泡連點（12 秒，每顆 6）──
    step_bubbles(c, dt) {
      c.spawn -= dt;
      if (c.spawn <= 0 && c.t < c.secs - 1) {
        c.spawn = 0.22;
        c.objs.push({ x: rand(20, View.W - 20), y: View.sandY, r: px(rand(5, 8)), ph: rand(0, 6.28), vy: px(rand(22, 34)) });
      }
      for (const o of c.objs.slice()) {
        o.y -= o.vy * dt; o.ph += dt * 3;
        if (o.y < -o.r) c.objs.splice(c.objs.indexOf(o), 1);
      }
      c.hud = `・已點 ${c.score} 顆`;
    },
    press_bubbles(c, x, y) {
      const o = this.hit(c, x, y, px(13));
      if (!o) return true;                      // 遊戲中點空的也不撒飼料
      c.objs.splice(c.objs.indexOf(o), 1);
      c.score++;
      this.spark(o.x, o.y, '#BFE3FF', 4);
      if (c.score % 5 === 0) View.float(o.x, o.y - px(6), `${c.score} 連擊！`, PINK);
      return true;
    },
    end_bubbles(c) {
      const n = c.score * 6;
      if (n) this.gift(n);
      View.toast(n ? `泡泡連點 ${c.score} 顆！+${n} 棉花糖` : '泡泡都跑掉了～下次加油');
    },
    // ── 小遊戲：找寶藏（沙裡 3 個發光貝殼，一個大獎 5×40，其他 2×10）──
    start_treasure(c) {
      const xs = [];
      let guard = 0;
      while (xs.length < 3 && guard++ < 200) { const x = rand(30, View.W - 30); if (xs.every((q) => Math.abs(x - q) > View.W * 0.18)) xs.push(x); }
      const big = Math.floor(Math.random() * xs.length);
      xs.forEach((x, i) => c.objs.push({ x, y: View.sandY - px(3), big: i === big }));
    },
    step_treasure(c, dt) {
      const live = c.objs.filter((o) => !o.dead);
      if (Math.random() < dt * 4 && live.length) { const o = pick(live); this.spark(o.x + rand(-1, 1) * px(8), o.y - px(4), '#FFE9A8'); }
      c.hud = `・還有 ${live.length} 個`;
      if (!live.length) c.done = true;
    },
    press_treasure(c, x, y) {
      const o = this.hit(c, x, y, px(16));
      if (!o) return false;
      o.dead = true;
      if (o.big) { this.spark(o.x, o.y, '#FFD664', 16); this.drop(o.x, o.y - px(4), 5, 40); View.float(o.x, o.y - px(12), '挖到大寶藏！', GOLD); }
      else { this.drop(o.x, o.y - px(4), 2, 10); View.float(o.x, o.y - px(12), '小寶藏～', PINK); }
      return true;
    },
    // ── 小遊戲：大胃王（指定的魚 20 秒內吃 3 顆，成功掉 4×30）──
    start_hungry(c) {
      const f = pick(Tank.fish());
      Object.assign(c, { uid: f.uid, eaten0: f.eaten, goal: 3, title: `小遊戲：大胃王・餵${Tank.info(f.id).name}吃 3 顆` });
    },
    step_hungry(c) {
      const f = Tank.fish().find((x) => x.uid === c.uid);
      if (!f || !View.actors[c.uid]) { c.done = true; return; }
      const got = f.eaten - c.eaten0;
      c.hud = `・${Math.min(got, c.goal)}/${c.goal}`;
      if (got >= c.goal) c.win = c.done = true;
    },
    end_hungry(c) {
      const a = View.actors[c.uid];
      if (c.win && a) { this.drop(a.x, a.y, 4, 30); this.spark(a.x, a.y, null, 10); View.toast('大胃王成功！掉了 120 棉花糖'); }
      else View.toast('時間到～牠還沒吃飽');
    },

    // ── 畫 ──
    draw(g, T) {
      for (const s of this.sparks) {
        g.globalAlpha = Math.max(0, 1 - s.t / s.life);
        g.fillStyle = s.color;
        g.beginPath(); g.arc(s.x, s.y, s.r, 0, 6.29); g.fill();
      }
      g.globalAlpha = 1;
      const c = this.cur;
      if (!c) return;
      const k = c.kind;
      if (k === 'meteor') {
        const im = A.img('cellfx/meteor'), s = px(26);
        for (const o of c.objs) {
          if (A.ready(im)) g.drawImage(im, o.x - s * im.naturalWidth / im.naturalHeight / 2, o.y - s / 2, s * im.naturalWidth / im.naturalHeight, s);
          else { g.fillStyle = '#FFE08A'; g.beginPath(); g.arc(o.x, o.y, 6, 0, 6.29); g.fill(); }
        }
      } else if (k === 'gold') {
        const im = A.img('visitors/gold_bubble');
        for (const o of c.objs) { const x = o.x + Math.sin(o.ph) * px(3); if (A.ready(im)) g.drawImage(im, x - o.r, o.y - o.r, o.r * 2, o.r * 2); }
      } else if (k === 'bubbles') {
        g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2;
        for (const o of c.objs) {
          const x = o.x + Math.sin(o.ph) * px(2);
          g.fillStyle = 'rgba(200,235,255,.35)'; g.beginPath(); g.arc(x, o.y, o.r, 0, 6.29); g.fill(); g.stroke();
          g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.arc(x - o.r * 0.35, o.y - o.r * 0.35, o.r * 0.22, 0, 6.29); g.fill();
        }
      } else if (k === 'treasure') {
        const im = A.img('visitors/treasure'), s = px(22);
        for (const o of c.objs) {
          if (o.dead || !A.ready(im)) continue;
          const gr = g.createRadialGradient(o.x, o.y - s / 2, 0, o.x, o.y - s / 2, s);
          gr.addColorStop(0, `rgba(255,230,150,${0.45 + 0.2 * Math.sin(T * 4 + o.x)})`); gr.addColorStop(1, 'rgba(255,230,150,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(o.x, o.y - s / 2, s, 0, 6.29); g.fill();
          const w = s * im.naturalWidth / im.naturalHeight;
          g.drawImage(im, o.x - w / 2, o.y - s, w, s);
        }
      } else if (k === 'visitor') {
        const o = c.v, im = A.img('visitors/' + o.n);
        if (A.ready(im)) {
          const w = o.h * im.naturalWidth / im.naturalHeight;
          g.save(); g.translate(o.x, o.y); if (o.flip) g.scale(-1, 1);
          g.drawImage(im, -w / 2, -o.h / 2, w, o.h); g.restore();
        }
      } else if (k === 'hungry') {
        const a = View.actors[c.uid];
        if (a) {
          g.font = `bold ${Math.round(px(10))}px sans-serif`; g.textAlign = 'center';
          g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText('❗餓餓', a.x, a.y - px(18)); g.fillStyle = '#E0505A'; g.fillText('❗餓餓', a.x, a.y - px(18));
        }
      }
      // 左上角：事件名稱＋剩幾秒
      const left = Math.max(0, Math.ceil(c.secs - c.t));
      const text = `${c.title || EVENTS[k][0]}  ${left} 秒${c.hud || ''}`;
      g.font = 'bold 13px "jf-openhuninn", sans-serif'; g.textAlign = 'left';
      const w = g.measureText(text).width + 18;
      g.fillStyle = 'rgba(255,255,255,.85)';
      g.beginPath(); g.roundRect ? g.roundRect(8, 8, w, 24, 12) : g.rect(8, 8, w, 24); g.fill();
      g.fillStyle = PINK; g.fillText(text, 17, 25);
    },
  };
  window.AqEvents = Ev;
})();
