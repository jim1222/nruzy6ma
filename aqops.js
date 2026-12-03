// 焙焙魚缸的「動作」：電腦版、手機版共用同一缸魚（雲端同步）用。
// 跟電腦版 OneDrive\Desktop\aquarium_ops.py 是同一套規則，兩邊要一致；共用測試 aq_ops_cases.json（node aqops.js）。
// action = {id, ops:[...]} 一次整筆套用；存檔記著最近套用過的 id（applied），同一筆不會套兩次。
// 兩台同時改：拿雲端最新版，把這台還沒上傳的 actions 依序重放上去（rebase）再上傳。
(function (root) {
  const TANK_CAP = 12, APPLIED_KEEP = 300, PELLETS_TO_ADULT = 30, HUNGER_PER_HOUR = 12;
  const PRODUCE = { common: 5, rare: 8, epic: 15, legendary: 25, zodiac: 25, holiday: 25 };
  const PRODUCE_CAP_H = 8, SHINY_PRODUCE = 3;
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

  function fullness(f, now) { return Math.max(0, f.full - (now - f.fed_at) / 3600 * HUNGER_PER_HOUR); }

  function produceRate(f, rarity) {
    let r = PRODUCE[rarity(f.id)] || 5;
    if (f.eaten >= PELLETS_TO_ADULT) r *= 1.5;
    return f.shiny ? r * SHINY_PRODUCE : r;
  }

  function produce(d, now, rarity) {
    const t0 = Math.max(d.prod_at === undefined ? now : d.prod_at, now - PRODUCE_CAP_H * 3600);
    if (now <= t0) return 0;
    d.prod_at = now;
    let total = d.prod_frac || 0;
    for (const f of d.fish) {
      const start = Math.max(t0, f.fed_at);
      const hours = Math.min((now - start) / 3600, fullness(f, start) / HUNGER_PER_HOUR);
      total += produceRate(f, rarity) * Math.max(0, hours);
    }
    const n = Math.floor(total);
    d.prod_frac = Math.round((total - n) * 1e6) / 1e6;
    d.coins += n;
    return n;
  }

  function find(d, uid) {
    for (const key of ['fish', 'storage']) {
      const i = d[key].findIndex((f) => f.uid === uid);
      if (i >= 0) return [key, i];
    }
    return [null, -1];
  }

  function addFish(d, f, where) {
    if (find(d, f.uid)[0]) return;
    const key = where === 'storage' || d.fish.length >= TANK_CAP ? 'storage' : 'fish';
    d[key].push(clone(f));
    if (f.shiny && !d.dex_shiny.includes(f.id)) d.dex_shiny.push(f.id);
    if (!d.dex.includes(f.id)) d.dex.push(f.id);
  }

  function applyOp(d, op, rarity) {
    const k = op[0];
    if (k === 'coins' || k === 'food' || k === 'spins') { d[k] = Math.max(0, (d[k] || 0) + op[1]); }
    else if (k === 'set') { d[op[1]] = clone(op[2]); }
    else if (k === 'addFish') { addFish(d, op[1], op[2]); }
    else if (k === 'delFish') { const [key, i] = find(d, op[1]); if (key) d[key].splice(i, 1); }
    else if (k === 'setFish') { const [key, i] = find(d, op[1]); if (key) Object.assign(d[key][i], clone(op[2])); }
    else if (k === 'move') {
      const [key, i] = find(d, op[1]);
      if (key && key !== op[2] && !(op[2] === 'fish' && d.fish.length >= TANK_CAP)) {
        const f = d[key].splice(i, 1)[0];
        Object.assign(f, clone(op[3]));
        d[op[2]].push(f);
      }
    }
    else if (k === 'sell') {
      const [key, i] = find(d, op[1]);
      if (!key) return 0;
      d[key].splice(i, 1);
      d.coins += op[2];
      return op[2];
    }
    else if (k === 'produce') { return produce(d, op[1], rarity); }
    else if (k === 'daily') {
      if (d.daily === op[1]) return 0;
      d.daily = op[1];
      d.coins += op[2];
      return op[2];
    }
    else if (k === 'award') {
      if (op[1] in d.awards) return null;
      d.awards[op[1]] = op[2].id;
      addFish(d, op[2]);
      return op[2];
    }
    else if (k === 'redeem') {
      d.redeemed = d.redeemed || [];
      if (d.redeemed.includes(op[1])) return 0;
      d.redeemed.push(op[1]);
      d.coins += op[2];
      (d.redeem_log = d.redeem_log || []).push(clone(op[3]));
      return op[2];
    }
    else if (k === 'decor') { d.decor = clone(op[1]); d.decor_storage = clone(op[2]); }
    else throw new Error('unknown op ' + k);
    return null;
  }

  function applyAction(d, action, rarity) {
    d.applied = d.applied || [];
    if (d.applied.includes(action.id)) return null;
    const out = action.ops.map((op) => applyOp(d, op, rarity));
    d.applied.push(action.id);
    if (d.applied.length > APPLIED_KEEP) d.applied.splice(0, d.applied.length - APPLIED_KEEP);
    return out;
  }

  function rebase(cloud, pending, rarity) {
    const d = clone(cloud);
    for (const a of pending) applyAction(d, a, rarity);
    return d;
  }

  const api = { TANK_CAP, fullness, produceRate, produce, applyOp, applyAction, rebase };
  root.AqOps = api;
  if (typeof module !== 'undefined') module.exports = api;

  // node aqops.js：跑共用測試
  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    const fs = require('fs'), path = require('path');
    const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'aq_ops_cases.json'), 'utf8'));
    const sortKeys = (x) => (Array.isArray(x) ? x.map(sortKeys) : x && typeof x === 'object'
      ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortKeys(x[k])])) : x);
    let ok = 0;
    for (const c of cases.cases) {
      const d = clone(c.state);
      for (const a of c.actions) applyAction(d, a, (sid) => cases.rarity[sid] || 'common');
      const got = {};
      for (const k of Object.keys(c.expect)) got[k] = d[k] === undefined ? null : d[k];
      if (JSON.stringify(sortKeys(got)) === JSON.stringify(sortKeys(c.expect))) ok++;
      else console.log('FAIL', c.name, JSON.stringify(got));
    }
    console.log(`${ok}/${cases.cases.length} 通過`);
    process.exitCode = ok === cases.cases.length ? 0 : 1;
  }
})(typeof window !== 'undefined' ? window : globalThis);
