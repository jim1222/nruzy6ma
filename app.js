// 記帳小幫手手機版。邏輯照電腦版 bookkeeping_reply_helper.py 移植，資料結構完全一樣，
// 匯出的 JSON 可以直接放回電腦版的「記帳客戶資料」資料夾使用。
'use strict';

const STORAGE_KEY = 'bookkeeping-helper-v1';
const ST = window.ScheduleTools;   // 歷史紀錄＋單數月固定行程的規則（scheduletools.js）
const GREETING_OPTIONS = ['你好', '早上好', '下午好'];
const DEADLINE_WARNING_DAYS = 3;
const DEFAULT_INTRO = '麻煩提供這次所需資料，謝謝您的配合。';
const OPTION_TYPE_ICONS = { fixed: '📄', checklist: '☑️', pickup: '🚚' };
const OPTION_TYPE_LABELS = { fixed: '固定文字', checklist: '可勾選清單', pickup: '取件提醒' };
const PICKUP_VARS = ['{公司}', '{地址}', '{日期}', '{星期}'];
// JS 的 getDay() 是 0=星期日，跟 Python weekday() 的 0=星期一不同
const WEEKDAY_CHARS = ['日', '一', '二', '三', '四', '五', '六'];
const AVATAR_PALETTE = ['#FF93B3', '#B9A6FF', '#7FDDB8', '#7FCBEE', '#FFB366'];

// ───────────────────────── 小工具 ─────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function clone(data) { return JSON.parse(JSON.stringify(data)); }

function uid() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function pad(n) { return String(n).padStart(2, '0'); }
function isoDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function todayIso() { return isoDate(new Date()); }
function currentMonthKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function daysInMonth(year, month) { return new Date(year, month, 0).getDate(); }

function parseIso(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((text || '').trim());
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 ? d : null;
}

function daysFromToday(date) {
  const now = new Date();
  const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const b = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((b - a) / 86400000);
}

// 日期下拉只選月／日、沒有年：一律落在「今天往前 60 天～往後 305 天」這一年內。10 月選 1 月 15 日＝明年，
// 3 月選 12 月 25 日＝今年，1 月初選 12 月 28 日＝去年，10 月選 9 月 30 日還是今年（照樣算逾期）。
// 以前一律當今年，年底設明年初的截止日期會一新增就變成「已逾期 286 天」。日超過那個月的天數就用月底。
// 跟電腦版 resolve_month_day 一樣
function resolveMonthDay(month, day, today = new Date()) {
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const make = year => new Date(year, month - 1, Math.min(day, daysInMonth(year, month)));
  const target = make(base.getFullYear());
  const gap = Math.round((base - target) / 86400000);
  // 截止日期、待辦幾乎都是往後的事，所以只往回認 60 天：早超過 60 天＝明年，
  // 晚超過 305 天（一年減 60 天）＝去年（1 月初選 12 月 28 日是上禮拜，不是快一年後）
  if (gap > 60 || gap < -305) return make(base.getFullYear() + (gap > 0 ? 1 : -1));
  return target;
}

function weekdayOf(month, day) {
  return WEEKDAY_CHARS[resolveMonthDay(month, day).getDay()];
}

// 「2026-10-22」→「10/22（四）」，手機上比 ISO 格式好讀
function friendlyDate(text) {
  const d = parseIso(text);
  if (!d) return text || '';
  return `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAY_CHARS[d.getDay()]}）`;
}

function companyLabel(company) {
  const code = company['編號'] || '';
  return `${code}${company['名稱'] || ''}`;
}

function avatarColor(seed) {
  let h = 0;
  for (const ch of (seed || '?')) h += ch.codePointAt(0);
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length];
}

// ───────────────────────── 焙子（家裡的倉鼠）─────────────────────────
// 勾完成時隨機跳一句（跟電腦版 CHEERS 同樣的話）
const CHEERS = ['吱吱～完成一件了！🐹', '焙子說：好棒！🌻', '辛苦了～焙子幫你拍拍 🐹', '吱～又搞定一件！🌻'];
function cheer() { toast(CHEERS[Math.floor(Math.random() * CHEERS.length)]); }

// 沒有資料時顯示睡覺的焙子（art/sleep.png，跟電腦版同一張圖）
const SLEEP_IMG = '<img class="sleep-art" src="art/sleep.png" alt="">';
function emptyArtHtml(text) {
  return `<div class="empty-art">${SLEEP_IMG}<p>${text}</p></div>`;
}

let toastTimer = null;
function toast(text, duration = 1800) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

// iOS 網頁裡不能用 confirm()，刪除類按鈕改成「按第一次變紅字確認，3 秒內再按一次才真的執行」
let confirmState = { key: null, timer: null };
function confirmTwice(button, key, action) {
  if (confirmState.key === key) {
    clearTimeout(confirmState.timer);
    confirmState = { key: null, timer: null };
    action();
    return;
  }
  clearTimeout(confirmState.timer);
  document.querySelectorAll('.confirming').forEach(el => {
    el.classList.remove('confirming');
    el.textContent = el.dataset.origText;
  });
  button.dataset.origText = button.textContent;
  button.textContent = button.dataset.confirmText || '再按一次確定';
  button.classList.add('confirming');
  confirmState = {
    key,
    timer: setTimeout(() => {
      button.classList.remove('confirming');
      button.textContent = button.dataset.origText;
      confirmState = { key: null, timer: null };
    }, 3000),
  };
}

// ───────────────────────── 資料 ─────────────────────────
// 客戶資料不放在網頁程式碼裡（GitHub repo 是公開的），全部從雲端來；
// 手機這份 localStorage 只是離線時用的備份。
function emptyState() {
  return { companies: [], settings: { '開頭本文': DEFAULT_INTRO }, todos: [], reminderShownDate: '' };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data && Array.isArray(data.companies)) {
        data.settings = Object.assign({ '開頭本文': DEFAULT_INTRO }, data.settings || {});
        data.todos = Array.isArray(data.todos) ? data.todos : [];
        delete data.seedVersion;
        return data;
      }
    }
  } catch (e) { /* 讀不到就等雲端 */ }
  return emptyState();
}

let storageWarned = false;
function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(SYNC_KEY, JSON.stringify(sync));
  } catch (e) {
    if (!storageWarned) {
      storageWarned = true;
      toast('⚠️ 資料存不進手機，請從主畫面的圖示開啟');
    }
  }
}

// 每次修改都走這裡：先存手機當離線備份，再上傳雲端
function save() {
  saveLocal();
  pushToCloud();
}

let state = loadState();

// ───────────────────────── 雲端同步 ─────────────────────────
// 跟電腦版 CloudSync 同一套規則（見 bookkeeping_reply_helper.py）：整份資料帶版本號 rev 上傳，
// 雲端的 rev 已經變了代表另一台改過，雲端會拒絕並回傳最新版。
const SYNC_URL = 'https://script.google.com/macros/s/AKfycbxOqVBOVb3cJETBQzIFc7MIKfdP3U_gTH-3iLes2u1uLCF80wtstWroJtiLlY0WL-zy/exec';
const SYNC_KEY = 'bookkeeping-helper-sync';
const SYNC_POLL_MS = 20000;
// ?ns=test 只給測試用，資料會寫到雲端的測試檔
const SYNC_NS = /^[a-z0-9_-]{1,20}$/.test(new URLSearchParams(location.search).get('ns') || '')
  ? new URLSearchParams(location.search).get('ns') : 'main';

function loadSync() {
  try {
    const data = JSON.parse(localStorage.getItem(SYNC_KEY) || '{}');
    return {
      key: data.key || '', rev: data.rev || 0, pending: !!data.pending,
      offlineEdits: !!data.offlineEdits, sent: Array.isArray(data.sent) ? data.sent : [],
      name: data.name || '',
      agreed: data.agreed || null,
    };
  } catch (e) {
    return { key: '', rev: 0, pending: false, offlineEdits: false, sent: [], name: '', agreed: null };
  }
}

function hashText(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return h >>> 0;
}

// 上傳送出去了、但還沒收到回應 App 就被關掉（或網路斷掉）時，雲端那份新版本其實是這支手機
// 自己傳的。連續改好幾樣時，前一次上傳可能比後一次晚才到雲端，所以每一次「送出但還沒收到
// 回應」的上傳都要記著，雲端那份是其中任何一次就接著用，不要誤判成另一台改過而丟掉修改。
function adoptOwnPush(result) {
  const hash = hashText(stableStringify(result.data));
  if (!sync.sent.some(s => result.rev === s.baseRev + 1 && s.hash === hash)) return false;
  sync.rev = result.rev;
  sync.sent = sync.sent.filter(s => s.baseRev >= result.rev);
  sync.offlineEdits = false;
  if (stableStringify(result.data) === stableStringify(cloudPayload())) {
    sync.pending = false;
    saveLocal();
    setSyncStatus('ok', '☁️ 已同步');
  } else {
    pushToCloud();
  }
  return true;
}

let sync = loadSync();
const syncRun = { busy: false, pushAgain: false, lastPull: 0, status: '' };

function setSyncStatus(kind, text) {
  syncRun.status = kind;
  const el = $('#sync-status');
  if (el) {
    el.textContent = text;
    el.className = `sync-status ${kind}`;
  }
  if (kind === 'ok') ensureOddMonths();
}

async function cloudRequest(payload, key = sync.key) {
  const url = `${SYNC_URL}?key=${encodeURIComponent(key)}&ns=${SYNC_NS}`;
  // body 用純文字字串，fetch 會送 text/plain，Apps Script 才不會卡在跨網域預檢
  const resp = payload === undefined
    ? await fetch(url, { cache: 'no-store' })
    : await fetch(SYNC_URL, { method: 'POST', body: JSON.stringify(Object.assign({ key, ns: SYNC_NS }, payload)) });
  const result = await resp.json();
  if (!result.ok && !result.conflict) throw new Error(result.error || 'cloud error');
  return result;
}

async function runSync(kind, payload) {
  syncRun.busy = true;
  setSyncStatus('busy', '同步中…');
  let result;
  try {
    result = await cloudRequest(payload);
  } catch (e) {
    syncRun.busy = false;
    // App 被關掉時中斷的請求不算「離線」，不然下次打開會被誤判成要她選資料
    if (syncRun.unloading) return;
    if (sync.pending) { sync.offlineEdits = true; saveLocal(); }
    setSyncStatus('offline', sync.pending ? '⚠️ 離線，稍後上傳' : '⚠️ 離線');
    return;
  }
  // 處理結果放在 try 外面：程式自己的錯誤不能被當成「離線」吞掉
  syncRun.busy = false;
  if (kind === 'pull') handlePull(result);
  else handlePush(result);
}

function pullFromCloud(minInterval = 0) {
  if (!sync.key || syncRun.busy || Date.now() - syncRun.lastPull < minInterval) return Promise.resolve();
  syncRun.lastPull = Date.now();
  return runSync('pull');
}

function pushToCloud(force = false) {
  if (!sync.key) return;
  sync.pending = true;
  saveLocal();
  if (syncRun.busy) { syncRun.pushAgain = true; return; }
  const data = cloudPayload();
  sync.sent = [...sync.sent, { baseRev: sync.rev, hash: hashText(stableStringify(data)) }].slice(-10);
  saveLocal();
  runSync('push', { baseRev: sync.rev, data, force });
}

function handlePull(result) {
  if (adoptOwnPush(result)) return;
  if (result.data === null || result.data === undefined) {
    sync.rev = result.rev;
    pushToCloud();
    return;
  }
  if (result.rev === sync.rev) {
    if (sync.pending) pushToCloud();
    else setSyncStatus('ok', '☁️ 已同步');
    return;
  }
  if (sync.pending) {
    // 改完馬上關掉 App 時，上傳其實可能已經成功、只是手機沒來得及記下新版本號；
    // 雲端內容跟手機上一模一樣就是這種情況，不用問她
    if (stableStringify(result.data) === stableStringify(cloudPayload())) {
      sync.rev = result.rev;
      sync.pending = false;
      sync.offlineEdits = false;
      saveLocal();
      setSyncStatus('ok', '☁️ 已同步');
      return;
    }
    openConflictSheet(result);
    return;
  }
  applyRemote(result);
}

function cloudPayload() {
  const { reminderShownDate, ...data } = state;
  return data;
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function handlePush(result) {
  if (result.ok) {
    sync.rev = result.rev;
    sync.pending = false;
    sync.offlineEdits = false;
    sync.sent = [];
    saveLocal();
    if (syncRun.pushAgain) { syncRun.pushAgain = false; pushToCloud(); }
    else setSyncStatus('ok', '☁️ 已同步');
    return;
  }
  syncRun.pushAgain = false;
  if (adoptOwnPush(result)) return;
  if (sync.offlineEdits) {
    openConflictSheet(result);
    return;
  }
  applyRemote(result);
  toast('另一台裝置剛更新過，已換成最新資料，剛才的修改請再做一次 🙏', 4000);
}

let pendingRemote = null;
let imeComposing = false;
document.addEventListener('compositionstart', () => { imeComposing = true; });
document.addEventListener('compositionend', () => { imeComposing = false; });
// 選字中輸入框被關掉時有的瀏覽器不會送 compositionend，離開輸入框就當作結束，才不會一直卡著不同步
document.addEventListener('focusout', () => { imeComposing = false; });
function applyRemote(result) {
  // 表單開著的時候先不換資料，表單手上拿的是舊的公司物件，換掉後按儲存會改到舊物件
  // 注音選字（含選標點）到一半也先等一下：整頁重畫會把選到一半的字打斷，像是打不出來。
  // 只等選字那一兩秒，不是整段打字時間都等，不然手機一直停在舊版本，她一儲存就會被雲端退回
  pendingRemote = result;
  if ($('#sheet-root').children.length || imeComposing) {
    setTimeout(() => { if (pendingRemote === result) applyRemote(result); }, 1000);
    return;
  }
  pendingRemote = null;
  const data = result.data || {};
  state.companies = data.companies || [];
  state.settings = Object.assign({ '開頭本文': DEFAULT_INTRO }, data.settings || {});
  state.todos = data.todos || [];
  sync.rev = result.rev;
  sync.pending = false;
  sync.offlineEdits = false;
  sync.sent = [];
  saveLocal();
  if (!findCompany(ui.companyId)) {
    ui.companyId = state.companies[0]?.id || null;
    ui.genIndex = null;
    ui.output = '';
  }
  render();
  setSyncStatus('ok', '☁️ 已同步');
}

function openConflictSheet(result) {
  if ($('#sheet-root').children.length) {
    setTimeout(() => openConflictSheet(result), 1000);
    return;
  }
  openSheet({
    title: '☁️ 雲端資料不一致',
    body: `<p style="margin:0 0 10px">這支手機離線時改過資料，電腦（或另一台裝置）也改過。要留下哪一份呢？</p>
      <p class="hint" style="margin:0">選「用雲端的」的話，這支手機離線時的修改會不見。</p>`,
    footer: '<button class="btn ghost" id="use-cloud">用雲端的</button><button class="btn primary" id="use-local">用這支手機的</button>',
    onMount(overlay) {
      overlay.querySelector('#use-local').addEventListener('click', () => {
        closeSheet();
        pushToCloud(true);
      });
      overlay.querySelector('#use-cloud').addEventListener('click', () => {
        closeSheet();
        applyRemote(result);
      });
    },
  });
}

function findCompany(id) { return state.companies.find(c => c.id === id) || null; }

// 移植自電腦版 collect_reminder_items()
function collectReminderItems() {
  const today = todayIso();
  const monthKey = currentMonthKey();
  const todos = state.todos.filter(t => !t['完成'] && t['日期'] === today).sort(compareTodos);
  const deadlines = [];
  const monthly = [];
  for (const company of state.companies) {
    const name = companyLabel(company);
    for (const d of company['截止日期'] || []) {
      if (d['完成']) continue;
      const due = parseIso(d['日期']);
      if (!due) continue;
      const daysLeft = daysFromToday(due);
      if (daysLeft <= DEADLINE_WARNING_DAYS) {
        deadlines.push({ 公司: name, 標題: d['標題'] || '', 日期: d['日期'], 剩餘天數: daysLeft, 時間: todoTimeText(d) });
      }
    }
    const progress = (company['月度進度'] || {})[monthKey] || {};
    for (const task of company['月度待辦'] || []) {
      if (!progress[task]) monthly.push({ 公司: name, 項目: task });
    }
  }
  deadlines.sort((a, b) => a['剩餘天數'] - b['剩餘天數'] || a['時間'].localeCompare(b['時間']));
  return { todos, deadlines, monthly };
}

// ───────────────────────── 畫面狀態 ─────────────────────────
const now = new Date();
const ui = {
  tab: 'todo',
  companyId: state.companies[0]?.id || null,
  genIndex: null,
  greeting: GREETING_OPTIONS[0],
  checks: {},
  output: '',
  dates: {
    todo: { m: now.getMonth() + 1, d: now.getDate() },
    deadline: { m: now.getMonth() + 1, d: now.getDate() },
    pickup: { m: now.getMonth() + 1, d: now.getDate() },
  },
  cal: { y: now.getFullYear(), m: now.getMonth() + 1, day: isoDate(now) },
  welcomeStep: 1,
  agreeChecks: [false, false, false, false],
};

function pickedIso(key) {
  const { m, d } = ui.dates[key];
  return isoDate(resolveMonthDay(m, d));
}

function selectedCompany() {
  let company = findCompany(ui.companyId);
  if (!company && state.companies.length) {
    company = state.companies[0];
    ui.companyId = company.id;
  }
  return company;
}

// ───────────────────────── 修改標記 ─────────────────────────
// 改過的項目記下「誰、什麼時候改的」，對方勾「已看過」就刪掉。格式跟電腦版一樣。
const UNNAMED = '未命名';
// action：新增／修改／完成／取消完成
function newMark(action = '修改') {
  const d = new Date();
  return { '誰': sync.name || UNNAMED, '時間': `${isoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`, '動作': action };
}
// 打勾時記下完成的時間（歷史紀錄用；修改標記被勾「已看過」就刪掉了，所以另外存）。取消完成就拿掉。跟電腦版 set_done_time 一樣
function setDoneTime(item, done) {
  if (done) {
    const d = new Date();
    item['完成時間'] = `${isoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } else {
    delete item['完成時間'];
  }
  return item;
}

function isMine(mark) { return mark['誰'] === (sync.name || UNNAMED); }
// 「3 小時 25 分鐘前新增」：一天內顯示幾小時幾分鐘前，超過一天顯示「2 天前（10/21 14:05）」。
// 舊標記沒有記動作，一律當「修改」。電腦版 mark_ago_text 一樣。
function markAgoText(mark) {
  const action = mark['動作'] || '修改';
  const t = mark['時間'] || '';
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
  if (!m) return `${t} ${action}`;
  const when = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const minutes = Math.floor((Date.now() - when.getTime()) / 60000);
  if (minutes < 1) return `剛剛${action}`;   // 兩台裝置時鐘差一點點時可能是負的，也算剛剛
  if (minutes < 60) return `${minutes} 分鐘前${action}`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60), mm = minutes % 60;
    return `${h} 小時${mm ? ` ${mm} 分鐘` : ''}前${action}`;
  }
  return `${Math.floor(minutes / 1440)} 天前${action}（${+m[2]}/${+m[3]} ${m[4]}:${m[5]}）`;
}

// 每分鐘只改標記上的時間文字，不整頁重畫，打字才不會被打斷
function tickMarkTimes() {
  document.querySelectorAll('.mark-ago').forEach(el => {
    el.textContent = markAgoText({ '時間': el.dataset.time, '動作': el.dataset.act });
  });
}
setInterval(tickMarkTimes, 60 * 1000);

// 這間公司底下看得到的標記（客戶進度＋公司與選項），紅點用。月度進度只看本月。
function companyMarks(company) {
  // 舊版每間公司各有記事本（company['記事本標記']），現在改成共用一本，畫面上看不到了不算進來
  const marks = [company['修改標記'], company['月度待辦標記'],
    ...Object.values(((company['月度進度標記'] || {})[currentMonthKey()]) || {})];
  ['選項', '截止日期', '催件紀錄'].forEach(key => (company[key] || []).forEach(item => marks.push(item['修改標記'])));
  return marks.filter(Boolean);
}
function hasUnseen(company) { return companyMarks(company).some(m => !isMine(m)); }
function dotHtml(company) { return hasUnseen(company) ? '<span class="mark-dot" aria-label="有新修改">●</span>' : ''; }

// ref 指到標記放在哪裡，勾「已看過」時用 resolveMarkRef 找回來刪掉
function markHtml(mark, ref, prefix = '') {
  if (!mark) return '';
  const lead = prefix ? `<span>${prefix}</span>` : '';
  const ago = `<span class="mark-ago" data-time="${esc(mark['時間'] || '')}" data-act="${esc(mark['動作'] || '')}">${esc(markAgoText(mark))}</span>`;
  if (isMine(mark)) return `<div class="mark mine">${lead}<span>✏️ 你・${ago}・等對方確認</span></div>`;
  return `
    <div class="mark">${lead}<span class="mark-pill">✏️ ${esc(mark['誰'])}・${ago}</span>
      ${checkHtml({ checked: false, change: 'ack-mark', data: { ref }, label: '已看過' })}
    </div>`;
}

function resolveMarkRef(ref) {
  const [kind, id, companyId] = ref.split(':');
  if (kind === 'todo') return [state.todos.find(t => t.id === id), '修改標記'];
  if (kind === 'intro') return [state.settings, '開頭本文標記'];
  if (kind === 'note') return [state.settings, '記事本標記'];
  const company = companyId ? findCompany(companyId) : selectedCompany();
  if (!company) return [null, ''];
  if (kind === 'company') return [company, '修改標記'];
  if (kind === 'monthly-list') return [company, '月度待辦標記'];
  if (kind === 'monthly') return [((company['月度進度標記'] || {})[currentMonthKey()]) || null, (company['月度待辦'] || [])[+id]];
  if (kind === 'option') return [(company['選項'] || [])[+id], '修改標記'];
  if (kind === 'deadline') return [(company['截止日期'] || []).find(d => d.id === id), '修改標記'];
  if (kind === 'log') return [(company['催件紀錄'] || []).find(l => l.id === id), '修改標記'];
  return [null, ''];
}

// ───────────────────────── 共用元件 ─────────────────────────
function avatarHtml(company) {
  const name = company['名稱'] || '?';
  return `<span class="avatar" style="background:${avatarColor(name)}">${esc([...name][0])}</span>`;
}

function companyPickerHtml() {
  const company = selectedCompany();
  if (!company) {
    return '<div class="card"><p class="empty">還沒有任何公司，請到「管理」分頁新增 🏢</p></div>';
  }
  return `
    <button class="company-picker" data-action="open-company-sheet">
      ${avatarHtml(company)}
      <span class="cp-text"><small>目前的公司（點這裡換）</small><b>${esc(companyLabel(company))}${dotHtml(company)}</b></span>
      <span class="chev">▼</span>
    </button>`;
}

function monthDayPickerHtml(key, showWeekday = false) {
  const { m, d } = ui.dates[key];
  const dim = daysInMonth(resolveMonthDay(m, 1).getFullYear(), m);
  const months = Array.from({ length: 12 }, (_, i) => i + 1)
    .map(v => `<option value="${v}"${v === m ? ' selected' : ''}>${v}</option>`).join('');
  const days = Array.from({ length: dim }, (_, i) => i + 1)
    .map(v => `<option value="${v}"${v === d ? ' selected' : ''}>${v}</option>`).join('');
  return `
    <div class="md-picker">
      <select data-change="date" data-key="${key}" data-part="m" aria-label="月">${months}</select><span>月</span>
      <select data-change="date" data-key="${key}" data-part="d" aria-label="日">${days}</select><span>日</span>
      ${showWeekday ? `<span class="weekday">星期${weekdayOf(m, d)}</span>` : ''}
    </div>`;
}

function checkHtml({ checked, change, data = {}, label, strike = false }) {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `
    <label class="check">
      <input type="checkbox" data-change="${change}"${attrs}${checked ? ' checked' : ''}>
      <span class="box"></span>
      <span class="label${strike ? ' strike' : ''}">${label}</span>
    </label>`;
}

// ───────────────────────── 每日待辦 ─────────────────────────
// ───────────────────────── 總覽 ─────────────────────────
// 所有公司一次看。規則跟電腦版 company_overview／overview_rows 一樣，改的時候兩邊一起改
const NO_CONTACT_DAY_CHOICES = [3, 7, 10, 14, 21, 30, 60];
const DEFAULT_NO_CONTACT_DAYS = 14;
// 「有截止日期」以前叫「快到期」、只列 3 天內到期的；她設了 11 月的截止日期，總覽卻寫「最近沒有要到期的」、
// 點進去「這一類目前沒有公司」，看起來像沒存到。現在列出所有還有沒完成截止日期的公司，最近的排前面（跟電腦版一樣）
const OVERVIEW_FILTERS = ['全部', '本月還沒做完', '有截止日期', '很久沒聯絡'];

function noContactDays() {
  const days = parseInt(state.settings['沒聯絡提醒天數'], 10);
  return days > 0 ? days : DEFAULT_NO_CONTACT_DAYS;
}

function companyOverview(company, noContact = noContactDays()) {
  const tasks = company['月度待辦'] || [];
  const progress = (company['月度進度'] || {})[currentMonthKey()] || {};
  const done = tasks.filter(t => progress[t]).length;
  const upcoming = (company['截止日期'] || [])
    .filter(d => !d['完成'] && parseIso(d['日期']))
    .map(d => ({ d, left: daysFromToday(parseIso(d['日期'])) }))
    .sort((a, b) => a.left - b.left);
  const urgentCount = upcoming.filter(u => u.left <= DEADLINE_WARNING_DAYS).length;
  const sinces = (company['催件紀錄'] || [])
    .map(log => parseIso((log['時間'] || '').slice(0, 10)))
    .filter(Boolean)
    .map(d => -daysFromToday(d));
  const since = sinces.length ? Math.min(...sinces) : null;
  return {
    company, done, total: tasks.length,
    next: upcoming[0]?.d || null, left: upcoming.length ? upcoming[0].left : null, urgentCount, pendingCount: upcoming.length,
    since,
    urgent: urgentCount > 0,
    stale: since !== null && since > noContact,
    undone: tasks.length > 0 && done < tasks.length,
  };
}

function overviewRows(noContact = noContactDays()) {
  const group = r => r.urgent ? 0 : r.stale ? 1 : r.undone ? 2 : 3;
  return state.companies.map(c => companyOverview(c, noContact)).sort((a, b) =>
    group(a) - group(b)
    || (a.left ?? 1e6) - (b.left ?? 1e6)
    || (b.since || 0) - (a.since || 0)
    || companyLabel(a.company).localeCompare(companyLabel(b.company)));
}

// 2026-10-25 → 10/25（不是今年的加上年份），跟電腦版 short_date 一樣
function shortDate(text) {
  const d = parseIso(text);
  if (!d) return text || '';
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}/${md}`;
}

function deadlineLeftText(left) {
  return left < 0 ? `已逾期 ${-left} 天` : left === 0 ? '今天到期' : `${left} 天後`;
}

function renderOverview() {
  const days = noContactDays();
  const rows = overviewRows(days);
  const withTasks = rows.filter(r => r.total);
  const allDone = withTasks.filter(r => r.done === r.total).length;
  const urgent = rows.reduce((n, r) => n + r.urgentCount, 0);
  const pending = rows.reduce((n, r) => n + r.pendingCount, 0);
  const nearest = rows.filter(r => r.next).sort((a, b) => a.left - b.left)[0];
  const deadlineText = urgent ? `${urgent} 件逾期或 ${DEADLINE_WARNING_DAYS} 天內到期（共 ${pending} 件）`
    : pending ? `共 ${pending} 件，最近 ${esc(shortDate(nearest.next['日期']))}（${deadlineLeftText(nearest.left)}）`
    : '還沒有設定截止日期';
  const stale = rows.filter(r => r.stale).length;
  const filter = ui.overviewFilter || '全部';
  const key = { '本月還沒做完': 'undone', '很久沒聯絡': 'stale' }[filter];
  const shown = filter === '有截止日期' ? rows.filter(r => r.next).sort((a, b) => a.left - b.left)
    : key ? rows.filter(r => r[key]) : rows;

  const summary = (f, title, value, cls) => `
    <button class="ov-sum ${cls}${filter === f ? ' on' : ''}" data-action="overview-filter" data-filter="${f}">
      <span class="ov-sum-title">${title}</span><span class="ov-sum-value">${value}</span>
    </button>`;
  const cards = shown.map(r => {
    const c = r.company;
    const pct = r.total ? Math.round(r.done / r.total * 100) : 0;
    const full = r.total && r.done === r.total;
    const month = r.total
      ? `<div class="ov-bar"><span style="width:${pct}%" class="${full ? 'full' : ''}"></span></div>
         <span class="${full ? 'ov-ok' : ''}">${full ? '✓ 本月完成' : `${r.done}／${r.total} 項`}</span>`
      : '<span class="ov-muted">未設定項目</span>';
    const extra = r.urgentCount > 1 ? `（另外還有 ${r.urgentCount - 1} 件快到期）` : '';
    const deadline = r.next
      ? `<div class="ov-line${r.urgent ? ' danger-text' : ''}">⏰ ${esc(r.next['標題'])}・${esc(shortDate(r.next['日期']))}（${deadlineLeftText(r.left)}）${extra}</div>`
      : '';
    const contact = r.since === null ? '<div class="ov-line ov-muted">💬 還沒有聯絡紀錄</div>'
      : r.stale ? `<div class="ov-line ov-stale">💬 已 ${r.since} 天沒聯絡</div>`
      : `<div class="ov-line">💬 最後聯絡：${r.since === 0 ? '今天' : `${r.since} 天前`}</div>`;
    return `
      <button class="card ov-card${r.urgent ? ' urgent' : ''}" data-action="overview-open" data-id="${esc(c.id)}">
        <div class="ov-head"><b>${esc(companyLabel(c))}</b>${dotHtml(c)}<span class="ov-go">看進度 ›</span></div>
        <div class="ov-line ov-month">📋 本月 ${month}</div>
        ${deadline}
        ${contact}
      </button>`;
  }).join('');
  const empty = !state.companies.length ? '還沒有公司，到「管理」新增吧' : '這一類目前沒有公司，太棒了～';

  return `
    <button class="report-entry aq-entry" data-action="open-aquarium"><img src="art/aq/ui/fishhead.webp" alt="">
      <span><b>🐟 焙焙魚缸</b><small>跟電腦版同一缸魚，餵魚、抽魚都在這裡</small></span><span class="report-entry-go">›</span></button>
    <button class="report-entry" data-action="open-report"><img src="art/avatar.png" alt="">
      <span><b>📊 焙子月報</b><small>看看這個月的成績單</small></span><span class="report-entry-go">›</span></button>
    <button class="report-entry history-entry" data-action="open-history"><span class="history-entry-icon">📜</span>
      <span><b>歷史紀錄</b><small>以前完成的事、催件紀錄都在這裡</small></span><span class="report-entry-go">›</span></button>
    <div class="ov-sums">
      ${summary('本月還沒做完', '📋 本月待辦', withTasks.length ? `已完成 ${allDone}／${withTasks.length} 家` : '還沒設定項目', '')}
      ${summary('有截止日期', '⏰ 截止日期', deadlineText, urgent ? 'danger' : '')}
      ${summary('很久沒聯絡', '💬 很久沒聯絡', stale ? `${stale} 家超過 ${days} 天` : '都有聯絡 👍', stale ? 'stale' : '')}
    </div>
    <div class="ov-tools">
      <div class="ov-filters">${OVERVIEW_FILTERS.map(f =>
        `<button class="chip${f === filter ? ' selected' : ''}" data-action="overview-filter" data-filter="${f}">${f}</button>`).join('')}</div>
      <label class="ov-days">超過
        <select data-change="no-contact-days">${NO_CONTACT_DAY_CHOICES.map(d =>
          `<option value="${d}"${d === days ? ' selected' : ''}>${d}</option>`).join('')}</select>
        天沒聯絡就提醒</label>
    </div>
    ${shown.length ? cards : emptyArtHtml(empty)}`;
}

// 待辦的時間區間（可不填）：'開始時間'、'結束時間' 都是 HH:MM，跟電腦版一樣。舊版不認得這兩個欄位，
// 但待辦物件是原地修改，舊版存檔也會原樣留著
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// 上班時間 08:30～17:30，每 15 分鐘一格（跟電腦版 TIME_CHOICES 一樣）
const TIME_FIRST = '08:30';
const TIME_LAST = '17:30';
const TIME_CHOICES = Array.from({ length: 37 }, (_, i) => 8 * 60 + 30 + i * 15).map(m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
function todoTimeText(t) {
  const start = t['開始時間'] || '';
  if (!TIME_RE.test(start)) return '';
  return TIME_RE.test(t['結束時間'] || '') ? `${start}~${t['結束時間']}` : start;
}
// 同一天裡沒時間的排最前面，其他照開始時間
function compareTodos(a, b) {
  return (a['日期'] || '').localeCompare(b['日期'] || '') || (a['開始時間'] || '').localeCompare(b['開始時間'] || '');
}

// 用 <select>：iPhone 會跳出系統的滾輪選擇器，只列 08:30～17:30（原本的時間輸入框要從 00:00 轉，很難選）
function timeSelectHtml(id, value, label, extra = '') {
  // 舊資料的時間不在清單裡也要列出來，不然一打開編輯就被換掉
  const choices = value && !TIME_CHOICES.includes(value) ? [value, ...TIME_CHOICES] : TIME_CHOICES;
  const options = ['<option value="">--:--</option>', ...choices.map(t => `<option value="${t}"${t === value ? ' selected' : ''}>${t}</option>`)];
  return `<select id="${id}" class="input" aria-label="${label}"${extra}>${options.join('')}</select>`;
}

function timeRangeHtml(prefix, start = '', end = '') {
  return `
    <div class="time-range">
      ${timeSelectHtml(`${prefix}-start`, start, '開始時間', ` data-change="time-start" data-prefix="${prefix}"`)}
      <span>~</span>
      ${timeSelectHtml(`${prefix}-end`, end, '結束時間')}
      <button class="btn small ghost" type="button" data-action="clear-time" data-prefix="${prefix}">清除</button>
    </div>`;
}


// 讀時間欄位並檢查，不對就提示並回傳 null
function readTimeRange(prefix) {
  const start = $(`#${prefix}-start`).value;
  const end = $(`#${prefix}-end`).value;
  if ((start && !TIME_RE.test(start)) || (end && !TIME_RE.test(end))) { toast('時間格式不對，請重新選'); return null; }
  if ([start, end].some(t => t && (t < TIME_FIRST || t > TIME_LAST))) { toast(`時間只能選 ${TIME_FIRST} 到 ${TIME_LAST}`); return null; }
  if (end && !start) { toast('有結束時間的話，也要選開始時間'); return null; }
  if (end && end < start) { toast('結束時間不能比開始時間早'); return null; }
  return { '開始時間': start, '結束時間': end };
}

function todoLabelHtml(t, extra = '') {
  const time = todoTimeText(t);
  return `<span class="date-tag">${esc(friendlyDate(t['日期']))}${time ? `　${time}` : ''}${extra}</span>${esc(t['內容'])}`;
}

// isNew：記事本「變待辦」用，存檔時才新增一筆（不是改清單裡那一筆）
function openTodoForm(todo, isNew = false) {
  openSheet({
    title: isNew ? '➕ 把這行變成每日待辦' : '編輯待辦',
    footer: formFooter,
    body: `
      <label class="field-label" for="tf-date">日期</label>
      <input id="tf-date" class="input" type="date" value="${esc(todo['日期'] || '')}">
      <label class="field-label">時間（可不填）</label>
      ${timeRangeHtml('tf', todo['開始時間'] || '', todo['結束時間'] || '')}
      <label class="field-label" for="tf-content">待辦內容</label>
      <input id="tf-content" class="input" value="${esc(todo['內容'] || '')}">`,
    onMount(overlay) {
      bindFormButtons(overlay, () => {
        const date = $('#tf-date').value;
        const content = $('#tf-content').value.trim();
        const time = readTimeRange('tf');
        if (!parseIso(date)) { toast('請選日期'); return false; }
        if (!content) { toast('請輸入待辦內容'); return false; }
        if (!time) return false;
        // 表單開著時雲端資料不會換掉（見 applyRemote），todo 還是清單裡那一筆
        if (isNew) {
          state.todos.push({ id: uid(), '日期': date, '內容': content, ...time, '完成': false, '修改標記': newMark('新增') });
          save();
          toast(`已加到 ${date.slice(5).replace('-', '/')} 的每日待辦囉～ 📅`);
          return;
        }
        Object.assign(todo, { '日期': date, '內容': content, ...time, '修改標記': newMark() });
        save();
        render();
        toast('已儲存好囉～吱吱 🐹');
      });
    },
  });
}

// 截止日期、催件紀錄共用的編輯表單：日期＋（截止日期才有的）時間＋一行文字。
// onSave(date, text, time) 回傳 false 就不關表單；time 是 { 開始時間, 結束時間 }，沒有時間欄就是 undefined
function openDatedTextForm({ title, date, text, textLabel, time, onSave }) {
  openSheet({
    title,
    footer: formFooter,
    body: `
      <label class="field-label" for="df-date">日期</label>
      <input id="df-date" class="input" type="date" value="${esc(date || '')}">
      ${time ? `<label class="field-label">時間（可不填）</label>${timeRangeHtml('df', time['開始時間'] || '', time['結束時間'] || '')}` : ''}
      <label class="field-label" for="df-text">${esc(textLabel)}</label>
      <input id="df-text" class="input" value="${esc(text || '')}">`,
    onMount(overlay) {
      bindFormButtons(overlay, () => {
        const newDate = $('#df-date').value;
        const newText = $('#df-text').value.trim();
        if (!parseIso(newDate)) { toast('請選日期'); return false; }
        if (!newText) { toast(`請輸入${textLabel}`); return false; }
        const newTime = time ? readTimeRange('df') : undefined;
        if (newTime === null) return false;
        if (onSave(newDate, newText, newTime) === false) return false;
        save();
        render();
        toast('已儲存好囉～吱吱 🐹');
      });
    },
  });
}

function renderTodo() {
  const today = todayIso();
  const todos = [...state.todos].sort(compareTodos);
  const rows = todos.map(t => {
    const overdue = !t['完成'] && (t['日期'] || '') < today;
    return `
      <div class="list-row${overdue ? ' danger-text' : ''}">
        ${checkHtml({
          checked: t['完成'], change: 'toggle-todo', data: { id: t.id }, strike: true,
          label: todoLabelHtml(t, `${overdue ? '　已逾期' : ''}${t['日期'] === today ? '　今天' : ''}`),
        })}
        <button class="btn small" data-action="edit-todo" data-id="${esc(t.id)}">編輯</button>
        <button class="btn danger small" data-action="delete-todo" data-id="${esc(t.id)}">刪除</button>
        ${markHtml(t['修改標記'], `todo:${t.id}`)}
      </div>`;
  }).join('');
  return `
    <section class="card">
      <h2 class="card-title">📅 新增每日待辦</h2>
      <label class="field-label">日期</label>
      ${monthDayPickerHtml('todo', true)}
      <label class="field-label">時間（可不填）</label>
      ${timeRangeHtml('todo')}
      <label class="field-label" for="todo-input">待辦內容</label>
      <div class="input-row">
        <input id="todo-input" class="input" placeholder="例如：整理客戶的發票" enterkeyhint="done" data-enter="add-todo">
        <button class="btn primary" data-action="add-todo">新增</button>
      </div>
    </section>
    <h2 class="section-title">📋 待辦清單</h2>
    ${rows || emptyArtHtml('目前沒有待辦事項，焙子在睡覺～ 🐹')}`;
}

// ───────────────────────── 行事曆 ─────────────────────────
// 不另外存資料：把每日待辦、各公司截止日期、催件紀錄排到月曆上看（跟電腦版一樣）
function calendarItemsByDate() {
  const days = {};
  const slot = key => (days[key] = days[key] || { todos: [], deadlines: [], logs: [] });
  // 已完成的待辦和截止日期不放上行事曆（她說勾完的不用再看到）；要取消完成去待辦頁、客戶進度頁
  state.todos.forEach(t => { if (t['日期'] && !t['完成']) slot(t['日期']).todos.push(t); });
  state.companies.forEach(c => {
    (c['截止日期'] || []).forEach(d => { if (d['日期'] && !d['完成']) slot(d['日期']).deadlines.push({ company: c, d }); });
    (c['催件紀錄'] || []).forEach(log => { if (log['時間']) slot(log['時間'].slice(0, 10)).logs.push({ company: c, log }); });
  });
  return days;
}

// 沒完成的才標紅：待辦過了日期才紅，截止日期 3 天內到期就紅（跟待辦頁、進度頁一樣）
function isUrgent(dateText, done, isDeadline) {
  const due = parseIso(dateText);
  if (done || !due) return false;
  const left = daysFromToday(due);
  return isDeadline ? left <= DEADLINE_WARNING_DAYS : left < 0;
}

// 過去的日子蓋焙子印章（集點卡的感覺）。art/stamp.png 跟電腦版同一張，角度用日期決定
const STAMP_ANGLES = [-14, -6, 5, 13];
function stampHtml(iso) {
  const day = Math.round(parseIso(iso).getTime() / 86400000);
  const angle = STAMP_ANGLES[((day % 4) + 4) % 4];
  return `<img class="stamp" src="art/stamp.png" alt="" style="transform: rotate(${-angle}deg)">`;
}

// 假日的日期數字標紅：放假日（含國定假日、補假、春節連假，補班的星期六不算）來自人事行政總處
// 行事曆整理成的公開資料，跟電腦版同一份。只存在這支手機、不跟雲端同步；那一年還抓不到
// （離線或還沒公布）就先只標星期六、日
const HOLIDAY_URL = y => `https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/${y}.json`;
const HOLIDAY_KEY = 'bookkeeping-helper-holidays';
const holidays = (() => {
  try { return JSON.parse(localStorage.getItem(HOLIDAY_KEY) || '{}'); } catch (e) { return {}; }
})();
// 這次開 App 抓過的年份；每次開都重抓一次（抓到之前先用快取），來源有修正才跟得上
const holidayFetched = new Set();
const holidayDone = new Set();   // 這次開 App 已經抓完（成功或失敗）的年份

function isHoliday(d) {
  const days = holidays[d.getFullYear()];
  return days ? days.includes(isoDate(d)) : d.getDay() === 0 || d.getDay() === 6;
}

async function loadHolidays(year) {
  if (holidayFetched.has(year)) return;
  holidayFetched.add(year);
  try {
    await fetchHolidays(year);
  } finally {
    holidayDone.add(year);
  }
}

async function fetchHolidays(year) {
  try {
    const resp = await fetch(HOLIDAY_URL(year));
    if (!resp.ok) return;
    holidays[year] = (await resp.json())
      .filter(x => x.isHoliday)
      .map(x => `${x.date.slice(0, 4)}-${x.date.slice(4, 6)}-${x.date.slice(6, 8)}`);
    try { localStorage.setItem(HOLIDAY_KEY, JSON.stringify(holidays)); } catch (e) { /* 存不了下次再抓 */ }
  } catch (e) {
    return;
  }
  // 只換格子的 class，不整頁重畫，正在打字的待辦才不會被清掉
  document.querySelectorAll('.cal-cell[data-date]').forEach(cell => {
    cell.classList.toggle('holiday', isHoliday(parseIso(cell.dataset.date)));
  });
}

function renderCalendar() {
  const { y, m, day } = ui.cal;
  const items = calendarItemsByDate();
  const today = todayIso();
  const first = new Date(y, m - 1, 1);
  const days = Array.from({ length: 42 }, (_, i) => new Date(y, m - 1, 1 - first.getDay() + i));
  new Set(days.map(d => d.getFullYear())).forEach(loadHolidays);
  const cells = days.map(d => {
    const iso = isoDate(d);
    const dayItems = items[iso] || { todos: [], deadlines: [] };
    const entries = [
      ...dayItems.todos.map(t => ({ done: t['完成'], urgent: isUrgent(iso, t['完成'], false), kind: 'todo' })),
      ...dayItems.deadlines.map(({ d: dl }) => ({ done: dl['完成'], urgent: isUrgent(iso, dl['完成'], true), kind: 'deadline' })),
    ];
    const dots = entries.slice(0, 4).map(e => `<i class="dot ${e.done ? 'done' : e.urgent ? 'urgent' : e.kind}"></i>`).join('');
    const cls = [d.getMonth() + 1 !== m && 'other', isHoliday(d) && 'holiday', iso === today && 'today', iso === day && 'selected'].filter(Boolean).join(' ');
    const stamp = iso < today ? stampHtml(iso) : '';
    const fest = window.ThemeRules && ThemeRules.holidayOn(d);
    const festHtml = fest ? `<img class="cal-fest" src="art/holiday/${fest}_sticker.png" alt="">` : '';
    return `<button class="cal-cell ${cls}" data-action="cal-pick" data-date="${iso}">${stamp}${festHtml}<span>${d.getDate()}</span><span class="dots">${dots}</span></button>`;
  }).join('');

  const dayItems = items[day] || { todos: [], deadlines: [], logs: [] };
  const todoHtml = [...dayItems.todos].sort(compareTodos).map(t => `
      <div class="list-row${isUrgent(day, t['完成'], false) ? ' danger-text' : ''}">
        ${checkHtml({
          checked: t['完成'], change: 'toggle-todo', data: { id: t.id }, strike: true,
          label: `${todoTimeText(t) ? `<span class="date-tag">${todoTimeText(t)}</span>` : ''}${esc(t['內容'])}`,
        })}
        <button class="btn small" data-action="edit-todo" data-id="${esc(t.id)}">編輯</button>
        <button class="btn danger small" data-action="delete-todo" data-id="${esc(t.id)}">刪除</button>
        ${markHtml(t['修改標記'], `todo:${t.id}`)}
      </div>`).join('');
  const deadlineHtml = [...dayItems.deadlines].sort((a, b) => compareTodos(a.d, b.d)).map(({ company, d }) => `
      <div class="list-row${isUrgent(day, d['完成'], true) ? ' danger-text' : ''}">
        ${checkHtml({
          checked: d['完成'], change: 'toggle-deadline', data: { id: d.id, company: company.id }, strike: true,
          label: `<span class="date-tag">${todoTimeText(d) ? `${todoTimeText(d)}　` : ''}${esc(companyLabel(company))}</span>${esc(d['標題'])}`,
        })}
        <button class="btn small" data-action="edit-deadline" data-id="${esc(d.id)}" data-company="${esc(company.id)}">編輯</button>
        ${markHtml(d['修改標記'], `deadline:${d.id}:${company.id}`)}
      </div>`).join('');
  const logHtml = dayItems.logs.map(({ company, log }) => `
      <div class="log-row"><div class="log-text"><span class="date-tag">${esc(log['時間'].slice(11, 16))}　${esc(companyLabel(company))}</span>${esc(log['內容'])}</div></div>`).join('');
  const empty = !todoHtml && !deadlineHtml && !logHtml;

  return `
    <section class="card cal-card">
      <div class="cal-nav">
        <button class="btn small" data-action="cal-shift" data-delta="-1" aria-label="上個月">◀</button>
        <b>${y} 年 ${m} 月</b>
        <button class="btn small" data-action="cal-shift" data-delta="1" aria-label="下個月">▶</button>
        <button class="btn small ghost" data-action="cal-today">今天</button>
      </div>
      <div class="cal-grid">
        ${['日', '一', '二', '三', '四', '五', '六'].map((w, i) => `<span class="cal-week${i === 0 || i === 6 ? ' weekend' : ''}">${w}</span>`).join('')}
        ${cells}
      </div>
      <div class="cal-tools">
        <button class="btn small" data-action="open-history">📜 歷史紀錄</button>
        <button class="btn small" data-action="odd-template">🔁 單數月固定行程</button>
      </div>
      <p class="cal-legend"><span><i class="dot todo"></i>待辦</span><span><i class="dot deadline"></i>截止日期</span><span><i class="dot urgent"></i>逾期／快到期</span><span>勾完成的不會出現</span><span>🐹 焙子印章＝已經過完的日子</span></p>
    </section>
    <section class="card">
      <h2 class="card-title">📌 ${esc(friendlyDate(day))}${day === today ? '　今天' : ''}</h2>
      <div class="input-row">
        <input id="cal-input" class="input" placeholder="在這天新增待辦" enterkeyhint="done" data-enter="add-cal-todo">
        <button class="btn primary" data-action="add-cal-todo">新增</button>
      </div>
      <div style="margin-top:12px">
        ${empty ? emptyArtHtml('這天沒有安排，焙子在睡覺～') : ''}
        ${todoHtml ? `<h3 class="cal-sub">📅 待辦</h3>${todoHtml}` : ''}
        ${deadlineHtml ? `<h3 class="cal-sub">⏰ 截止日期</h3>${deadlineHtml}` : ''}
        ${logHtml ? `<h3 class="cal-sub">💬 這天的催件紀錄</h3>${logHtml}` : ''}
      </div>
    </section>`;
}

// ───────────────────────── 客戶進度 ─────────────────────────
function renderProgress() {
  const company = selectedCompany();
  if (!company) return companyPickerHtml();
  const monthKey = currentMonthKey();
  const tasks = company['月度待辦'] || [];
  const progress = (company['月度進度'] || {})[monthKey] || {};
  const taskMarks = (company['月度進度標記'] || {})[monthKey] || {};
  const taskHtml = tasks.length
    ? markHtml(company['月度待辦標記'], 'monthly-list', '項目清單有修改') + tasks.map((task, i) => checkHtml({
        checked: !!progress[task], change: 'toggle-monthly', data: { index: i }, label: esc(task), strike: true,
      }) + markHtml(taskMarks[task], `monthly:${i}`)).join('')
    : '<p class="empty">這間公司還沒有設定月度待辦項目，按右上「管理項目」新增</p>';

  const deadlines = [...(company['截止日期'] || [])].sort(compareTodos);
  const deadlineHtml = deadlines.length
    ? deadlines.map(d => {
        const due = parseIso(d['日期']);
        const left = due ? daysFromToday(due) : null;
        const soon = !d['完成'] && left !== null && left <= DEADLINE_WARNING_DAYS;
        let when = '';
        if (!d['完成'] && left !== null) {
          when = left < 0 ? `　已逾期 ${-left} 天` : left === 0 ? '　今天到期' : left <= DEADLINE_WARNING_DAYS ? `　${left} 天後到期` : '';
        }
        return `
          <div class="list-row${soon ? ' danger-text' : ''}">
            ${checkHtml({
              checked: d['完成'], change: 'toggle-deadline', data: { id: d.id }, strike: true,
              label: todoLabelHtml({ ...d, '內容': d['標題'] }, when),
            })}
            <button class="btn small" data-action="edit-deadline" data-id="${esc(d.id)}">編輯</button>
            <button class="btn danger small" data-action="delete-deadline" data-id="${esc(d.id)}">刪除</button>
            ${markHtml(d['修改標記'], `deadline:${d.id}`)}
          </div>`;
      }).join('')
    : '<p class="empty">目前沒有設定截止日期</p>';

  const logs = company['催件紀錄'] || [];
  const logHtml = logs.length
    ? logs.map(log => `
        <div class="log-row">
          <div class="log-text"><span class="date-tag">${esc(log['時間'])}</span>${esc(log['內容'])}${markHtml(log['修改標記'], `log:${log.id}`)}</div>
          <button class="btn small" data-action="edit-log" data-id="${esc(log.id)}">編輯</button>
          <button class="btn danger small" data-action="delete-log" data-id="${esc(log.id)}">刪除</button>
        </div>`).join('')
    : '<p class="empty">還沒有催件紀錄</p>';

  return `
    ${companyPickerHtml()}
    <section class="card">
      <h2 class="card-title">📋 本月待辦（${monthKey}）
        <button class="btn small" data-action="manage-monthly">管理項目</button>
      </h2>
      ${taskHtml}
    </section>
    <section class="card">
      <h2 class="card-title">⏰ 截止日期</h2>
      ${monthDayPickerHtml('deadline', true)}
      <label class="field-label">時間（可不填）</label>
      ${timeRangeHtml('deadline')}
      <div class="input-row" style="margin-top:8px">
        <input id="deadline-input" class="input" placeholder="例如：營業稅申報" enterkeyhint="done" data-enter="add-deadline">
        <button class="btn" data-action="add-deadline">新增</button>
      </div>
      <div style="margin-top:12px">${deadlineHtml}</div>
    </section>
    <section class="card">
      <h2 class="card-title">💬 客戶聯絡/催件紀錄</h2>
      <div class="input-row">
        <input id="log-input" class="input" placeholder="例如：已催客戶補交發票" enterkeyhint="done" data-enter="add-log">
        <button class="btn" data-action="add-log">新增</button>
      </div>
      <div style="margin-top:8px">${logHtml}</div>
    </section>`;
}

// ───────────────────────── 產生文字 ─────────────────────────
function currentGenOption() {
  const company = selectedCompany();
  const options = company?.['選項'] || [];
  return ui.genIndex !== null && ui.genIndex < options.length ? options[ui.genIndex] : null;
}

// 照電腦版 _regenerate_gen_checklist_text / _regenerate_gen_pickup_text 的組字方式
function buildOutput() {
  const option = currentGenOption();
  if (!option) return '';
  const type = option['類型'] || 'fixed';
  if (type === 'checklist') {
    const intro = `${ui.greeting}，\n${state.settings['開頭本文'] || ''}`;
    const checked = (option['項目'] || []).filter(item => ui.checks[item] !== false);
    const listing = checked.map((item, i) => `${i + 1}. ${item}`).join('\n');
    return listing ? `${intro}\n${listing}` : intro;
  }
  if (type === 'pickup') {
    const company = selectedCompany() || {};
    const { m, d } = ui.dates.pickup;
    const dateText = `${pad(m)}/${pad(d)}`;
    return (option['內容模板'] || '')
      .replaceAll('{公司}', company['名稱'] || '')
      .replaceAll('{地址}', company['取件地址'] || '')
      .replaceAll('{日期}', dateText)
      .replaceAll('{星期}', weekdayOf(m, d));
  }
  return option['內容'] || '';
}

// 共用記事本的文字（跟電腦版 shared_note_text 一樣）：存在 settings['記事本']，跟著 settings 同步。
// 還沒存過就把舊版各公司記事本合在一起給她看，她改過一次才存成共用的；只顯示不寫回，兩邊不會搶著搬
function sharedNoteText() {
  if ('記事本' in state.settings) return state.settings['記事本'] || '';
  return state.companies
    .filter(c => (c['記事本'] || '').trim())
    .map(c => `【${companyLabel(c)}】\n${c['記事本'].trim()}`)
    .join('\n\n');
}

// ── 記事本小工具的規則（跟電腦版 bookkeeping_reply_helper.py 的 NOTE_* 一樣，改的時候兩邊一起改）──
const NOTE_BOX_OPEN = '□';
const NOTE_BOX_DONE = '☑';
const NOTE_BOX_RE = /^(\s*)([□☑])[ 　]?/;          // 行首的清單方框（後面的空白一起算）
const NOTE_DAY_RE = /^━━ .+━━\s*$/;                     // 「━━ 11/27（五）━━」這種每天的小節標題
const NOTE_SNAPSHOT_MAX = 5;                            // 舊版本最多留幾份
const NOTE_SNAPSHOT_GAP_MS = 10 * 60 * 1000;            // 一直改的時候，至少隔這麼久才再留一份
const NOTE_SNAPSHOT_BIG_DELETE = 30;                    // 一次少掉這麼多字（可能是手滑刪掉），不管隔多久都先留一份

function noteDayHeader(d) { return `━━ ${d.getMonth() + 1}/${d.getDate()}（${WEEKDAY_CHARS[d.getDay()]}）━━`; }

// 回傳 [新內容, 游標位置]：今天的小節有了就把游標放到那一節最後，沒有就在最後面加一個
function noteAddToday(text, d) {
  const header = noteDayHeader(d);
  const lines = text.split('\n');
  const index = lines.indexOf(header);
  if (index >= 0) {
    let end = index + 1;
    while (end < lines.length && !NOTE_DAY_RE.test(lines[end])) end++;
    while (end - 1 > index && !lines[end - 1].trim()) end--;
    return [text, lines.slice(0, end).join('\n').length];
  }
  const body = text.replace(/\s+$/, '');
  const next = (body ? body + '\n\n' : '') + header + '\n';
  return [next, next.length];
}

function noteChecklistCounts(text) {
  let done = 0, total = 0;
  text.split('\n').forEach(line => {
    const m = line.match(NOTE_BOX_RE);
    if (m) { total++; if (m[2] === NOTE_BOX_DONE) done++; }
  });
  return [done, total];
}

// 清單是不是「剛剛」從還沒全勾變成全部勾完（才慶祝一次）
function noteJustFinished(before, after) {
  const [done, total] = noteChecklistCounts(after);
  const [bDone, bTotal] = noteChecklistCounts(before);
  return total > 0 && done === total && !(bTotal > 0 && bDone === bTotal);
}

// 選起來的幾行：只要有一行還不是清單就全部加 □；全部都是清單就全部拿掉方框。空行不動
function noteToggleListLines(lines) {
  const targets = lines.filter(l => l.trim());
  if (targets.length && targets.every(l => NOTE_BOX_RE.test(l))) {
    return lines.map(l => l.replace(NOTE_BOX_RE, (m, indent) => indent));
  }
  return lines.map(l => {
    if (!l.trim() && lines.length > 1) return l;
    if (NOTE_BOX_RE.test(l)) return l;
    const indent = l.slice(0, l.length - l.trimStart().length);
    return `${indent}${NOTE_BOX_OPEN} ${l.trimStart()}`;
  });
}

function noteLineAsTodo(line) {
  if (NOTE_DAY_RE.test(line)) return '';
  return line.replace(NOTE_BOX_RE, '').replace(/^\s*\d{1,2}:\d{2}\s+/, '').trim();
}

function noteTakeSnapshot(previous, next, force = false) {
  if (!previous.trim()) return;
  const snaps = (state.settings['記事本快照'] || []).filter(s => s && typeof s === 'object');
  if (snaps.length && snaps[0]['內容'] === previous) return;
  const bigDelete = previous.length - next.length >= NOTE_SNAPSHOT_BIG_DELETE;
  if (snaps.length && !(force || bigDelete)) {
    const last = Date.parse(snaps[0]['保存'] || '');
    if (!isNaN(last) && Date.now() - last < NOTE_SNAPSHOT_GAP_MS) return;
  }
  const mark = state.settings['記事本標記'] || {};
  const now = new Date();
  const stamp = `${isoDate(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  snaps.unshift({ '內容': previous, '誰': mark['誰'] || '', '時間': mark['時間'] || stamp,
    '保存': `${isoDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` });
  state.settings['記事本快照'] = snaps.slice(0, NOTE_SNAPSHOT_MAX);
}

function noteProgressHtml(text) {
  const [done, total] = noteChecklistCounts(text);
  if (!total) return '';
  const pct = Math.round(done / total * 100);
  return `<span class="note-progress-label">☑ ${done} / ${total} 完成${done === total ? ' 🎉' : ''}</span>
    <span class="note-progress-bar"><span style="width:${pct}%"></span></span>`;
}

// 記事本分頁：全部共用一本，隨手記，不分公司。離開輸入框就自動存（data-change），按鈕是讓她安心用的。
// 上面一排小工具：插入時間、今天的小節、□ 清單（點 □ 就打勾，全部勾完焙子撒彩帶）、變待辦、還原舊版本
function renderNote() {
  const text = sharedNoteText();
  const tools = [
    ['note-time', '🕐', '時間'], ['note-today', '📅', '今天'], ['note-list', '☑️', '清單'],
    ['note-todo', '➕', '變待辦'], ['note-history', '🕘', '還原'],
  ].map(([action, icon, label]) => `<button class="note-tool" data-action="${action}"><span>${icon}</span>${label}</button>`).join('');
  return `
    <section class="card">
      <h2 class="card-title">📝 記事本（想到什麼就記下來）</h2>
      <div class="note-tools">${tools}</div>
      <div id="note-progress" class="note-progress">${noteProgressHtml(text)}</div>
      <textarea id="note-input" class="textarea note-textarea" data-change="save-note"
        placeholder="隨手記，例如：下週一要打電話給王小姐&#10;&#10;小技巧：按「☑️ 清單」做成清單，點一下 □ 就會打勾">${esc(text)}</textarea>
      <button class="btn primary" style="margin-top:8px" data-action="save-note">儲存記事本</button>
      ${markHtml(state.settings['記事本標記'], 'note')}
    </section>`;
}

function renderGenerate() {
  const company = selectedCompany();
  if (!company) return companyPickerHtml();
  const options = company['選項'] || [];
  const chips = options.length
    ? `<div class="chips">${options.map((opt, i) => `
        <button class="chip${i === ui.genIndex ? ' selected' : ''}" data-action="pick-option" data-index="${i}">
          ${OPTION_TYPE_ICONS[opt['類型'] || 'fixed'] || '📄'} ${esc(opt['標題'])}
        </button>`).join('')}</div>`
    : '<p class="empty">這間公司還沒有回覆選項，到「管理」分頁新增 💝</p>';

  const option = currentGenOption();
  let highlight = '';
  if (option && option['類型'] === 'checklist') {
    highlight = `
      <div class="highlight lavender">
        <span class="field-label">開頭問候語</span>
        <div class="segmented">
          ${GREETING_OPTIONS.map(g => `<button class="${g === ui.greeting ? 'selected' : ''}" data-action="pick-greeting" data-value="${g}">${g}</button>`).join('')}
        </div>
        <span class="field-label">勾選要包含的項目</span>
        ${(option['項目'] || []).map(item => checkHtml({
          checked: ui.checks[item] !== false, change: 'toggle-check', data: { item }, label: esc(item),
        })).join('')}
      </div>`;
  } else if (option && option['類型'] === 'pickup') {
    highlight = `
      <div class="highlight mint">
        <span class="field-label">🚚 取件日期（會自動算出星期幾）</span>
        ${monthDayPickerHtml('pickup', true)}
      </div>`;
  }

  return `
    ${companyPickerHtml()}
    <p class="hint">① 選公司 🏢 → ② 點回覆選項 💌 → ③ 按複製貼給客戶 ✨</p>
    <h2 class="section-title">💌 回覆選項</h2>
    ${chips}
    ${highlight}
    ${option ? `
      <h2 class="section-title pink">📝 訊息內容（可以先改再複製）</h2>
      <div class="bubble-wrap">
        <div class="bubble-hl" aria-hidden="true"></div>
        <textarea id="output" class="bubble" spellcheck="false">${esc(ui.output)}</textarea>
        <svg class="bubble-tail" viewBox="0 0 28 16" aria-hidden="true">
          <polygon points="0,0 26,0 6,16" fill="#fff" stroke="#FFD6E6" stroke-width="2"/>
          <line x1="1" y1="1" x2="25" y2="1" stroke="#fff" stroke-width="3"/>
        </svg>
      </div>` : ''}`;
}

// 先用 Clipboard API；不能用（LINE 內建瀏覽器、舊版 iOS）或被擋下時，改用畫面外的暫時文字框
// 選取後複製。iOS 的 select() 選不到字，要再 setSelectionRange；設 readonly 才不會跳鍵盤。
// 回傳有沒有真的複製到，複製失敗不能跟她說「已複製」，不然她貼到 LINE 才發現是舊的內容
async function copyText(text) {
  // 沒有 Clipboard API 就直接用備用做法，不先 await：iOS 等過之後就不算是她按的了，會不給複製
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) { /* 改用備用做法 */ }
  }
  const tmp = document.createElement('textarea');
  tmp.value = text;
  tmp.setAttribute('readonly', '');
  // 字級 12pt 以上 iOS 才不會自動放大畫面
  tmp.style.cssText = 'position:fixed;top:0;left:-9999px;font-size:12pt';
  document.body.appendChild(tmp);
  tmp.select();
  tmp.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  tmp.remove();
  return ok;
}

// 自動複製失敗時把文字全選起來，她長按就能自己「拷貝」
function selectForManualCopy(area) {
  if (!area) return;
  area.focus({ preventScroll: true });
  area.setSelectionRange(0, area.value.length);
}

// ───────────────────────── 訊息泡泡的金額紅字、日期藍字 ─────────────────────────
// textarea 不能單獨幫某幾個字上色，所以編輯、注音輸入、複製還是用原本的 textarea（字設成透明），
// 後面疊一層同字型、同 padding 的 div 畫彩色的字。複製拿的是 textarea 的 value，所以還是純文字。
// 規則跟電腦版 highlight_ranges 一樣，改這裡要一起改
const HL_D = '[0-9０-９]';
// 用 String.raw：一般的 `...` 會把 \s、\. 的反斜線吃掉，正規式就壞了
// 千分位逗號後面一定要接數字，句子裡的「3500，」逗號才不會被算進去
const HL_NUM = String.raw`${HL_D}(?:${HL_D}|[,，]${HL_D})*(?:\.${HL_D}+)?`;
const HL_CN_NUM = '[零〇一二兩三四五六七八九十百千萬壹貳參叁肆伍陸柒捌玖拾佰仟]';
const HL_CN_SMALL = '[一二兩三四五六七八九十]';
const HL_MONEY = [
  String.raw`(?:NT\$|NTD|新[台臺]幣|\$|＄)\s*${HL_NUM}(?:\s*(?:萬元|元整|元|塊錢|塊))?`,  // NT$1,200、新台幣 500 元
  String.raw`${HL_NUM}\s*(?:[-~～至到]\s*${HL_NUM}\s*)?(?:萬元|元整|元|塊錢|塊)`,      // 3,500 元、1.5萬元、5,000元整、3,000至5,000元
  String.raw`(?:新[台臺]幣\s*)?${HL_CN_NUM}{2,}元整?`,                               // 參仟伍佰元整
  String.raw`_{2,}\s*元`,                                                             // 「___ 元」等著填的金額
].join('|');
const HL_DATE = [
  // 2026年10月28日、114年10月、9-10月份、10月5號，後面可帶（三）
  String.raw`(?:(?:民國\s*)?${HL_D}{2,4}\s*年\s*)?${HL_D}{1,2}\s*(?:[-~～、至到]\s*${HL_D}{1,2}\s*)?月(?:\s*份)?(?:\s*${HL_D}{1,2}\s*[日號])?(?:\s*[（(][一二三四五六日天][）)])?`,
  String.raw`(?:民國\s*)?(?:${HL_D}{2,4}[/-])?${HL_D}{1,2}[/-]${HL_D}{1,2}(?:\s*[（(][一二三四五六日天][）)])?`,  // 10/30、114/10/28
  String.raw`${HL_D}{1,2}\s*[日號](?:\s*[（(][一二三四五六日天][）)])?`,                         // 本月10日的 10日
  String.raw`(?:(?:早上|上午|中午|下午|晚上)\s*)?${HL_D}{1,2}\s*[點点](?:\s*(?:半|${HL_D}{1,2}\s*分))?`,  // 早上10點、3點半
  String.raw`${HL_D}{1,2}:${HL_D}{2}`,                                                          // 10:30
  // 國字的日期、時間：十月五日、十二月、早上十點（國字的「點」一定要前面有早上、下午，不然「快一點」會被標到）
  `${HL_CN_SMALL}{1,3}月(?:${HL_CN_SMALL}{1,3}[日號])?`,
  String.raw`(?:早上|上午|中午|下午|晚上)\s*${HL_CN_SMALL}{1,3}[點点](?:\s*(?:半|${HL_CN_SMALL}{1,3}\s*分))?`,
  '(?:[本上下這这次])?(?:個)?(?:週|周|星期|禮拜)[一二三四五六日天]',                           // 下周三、星期五（要比「下周」先比對）
  '[本上下這这次](?:個)?(?:月|期|週|周|星期|禮拜)(?:[初底中])?',                               // 本月、上期、下個月底
  '月[初底中]|[今明後昨][天日]',                                                                // 月底、明天
].join('|');
const HL_RE = new RegExp(`(${HL_MONEY})|(${HL_DATE})`, 'g');
// 前面寫明是費用、金額，後面沒寫「元」的數字也算金額：「費用為 800」「合計 12,000」
const HL_MONEY_KEYWORD_RE = new RegExp(String.raw`(?:費用|金額|總計|合計|共計|總共|應付|應繳|稅額|稅款|款項)(?:為|是|共)?\s*[:：]?\s*(${HL_NUM})`, 'g');

function toHalfWidth(text) { return text.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)); }

// 日期、時間的數字要合理：月 1～12、日 1～31、時 0～24、分 0～59（13/45、32日、25點都不算）
function validDateText(raw) {
  const text = toHalfWidth(raw);
  const inRange = (v, lo, hi) => +v >= lo && +v <= hi;
  for (const m of text.matchAll(/(\d+)\s*(?:[-~～、至到]\s*(\d+)\s*)?月/g)) {
    if (!inRange(m[1], 1, 12) || (m[2] && !inRange(m[2], 1, 12))) return false;
  }
  for (const m of text.matchAll(/(\d+)\s*[日號]/g)) if (!inRange(m[1], 1, 31)) return false;
  for (const m of text.matchAll(/(\d+)\s*[點点]/g)) if (!inRange(m[1], 0, 24)) return false;
  for (const m of text.matchAll(/(\d+)\s*分/g)) if (!inRange(m[1], 0, 59)) return false;
  const clock = text.match(/(\d+):(\d+)/);
  if (clock && !(inRange(clock[1], 0, 24) && inRange(clock[2], 0, 59))) return false;
  const slash = !text.includes('月') && text.match(/(\d+)[/-](\d+)(?:\s*[（(].*)?$/);
  if (slash && !(inRange(slash[1], 1, 12) && inRange(slash[2], 1, 31))) return false;
  return true;
}

// 回傳 [{start, end, kind: 'money' | 'date'}]，照位置排好
function highlightRanges(text) {
  const isDigit = ch => /[0-9０-９]/.test(ch || '');
  const ranges = [];
  for (const m of text.matchAll(HL_RE)) {
    const end = m.index + m[0].length;
    // 數字開頭／結尾時，前後緊接著數字就不算（例如 123/45 裡的 3/45、12/34 裡的 12/3）。不用 lookbehind，舊版 iOS 不支援
    if (isDigit(m[0][0]) && isDigit(text[m.index - 1])) continue;
    if (isDigit(m[0][m[0].length - 1]) && isDigit(text[end])) continue;
    if (m[2] && !validDateText(m[0])) continue;
    ranges.push({ start: m.index, end, kind: m[1] ? 'money' : 'date' });
  }
  for (const m of text.matchAll(HL_MONEY_KEYWORD_RE)) {
    const end = m.index + m[0].length;
    const start = end - m[1].length;
    if (isDigit(text[end]) || ranges.some(r => r.start < end && start < r.end)) continue;
    ranges.push({ start, end, kind: 'money' });
  }
  return ranges.sort((a, b) => a.start - b.start);
}

function highlightHtml(text) {
  let html = '';
  let pos = 0;
  highlightRanges(text).forEach(({ start, end, kind }) => {
    html += esc(text.slice(pos, start)) + `<span class="hl-${kind}">${esc(text.slice(start, end))}</span>`;
    pos = end;
  });
  // 最後是換行的話 div 不會多畫一行，textarea 會，補一個空白兩邊才一樣高
  return html + esc(text.slice(pos)) + (text.endsWith('\n') ? ' ' : '');
}

// 重畫彩色那層，textarea 跟著內容長高（不讓它出現捲軸，有捲軸兩層換行位置會不一樣）
function syncBubble() {
  const area = $('#output');
  const layer = $('.bubble-hl');
  if (!area || !layer) return;
  layer.innerHTML = highlightHtml(area.value);
  area.style.height = 'auto';
  area.style.height = `${Math.max(220, area.scrollHeight + 4)}px`;
}

async function copyOutput() {
  const area = $('#output');
  const text = area ? area.value : ui.output;
  if (await copyText(text)) {
    toast('已複製好囉～吱吱 💕 可以去 LINE 貼上了');
  } else {
    selectForManualCopy(area);
    toast('自動複製失敗了 😢 文字已經幫妳全選，長按選「拷貝」就可以', 4000);
  }
}

// ───────────────────────── 管理 ─────────────────────────
function optionPreview(opt) {
  if (opt['類型'] === 'checklist') return (opt['項目'] || []).map((item, i) => `${i + 1}. ${item}`).join('\n');
  if (opt['類型'] === 'pickup') return opt['內容模板'] || '';
  return opt['內容'] || '';
}

function renderManage() {
  const company = selectedCompany();
  let companySection = `
    <section class="card">
      <h2 class="card-title">🏢 公司</h2>
      <button class="btn primary block" data-action="add-company">＋ 新增公司</button>
    </section>`;
  let optionSection = '';
  if (company) {
    companySection = `
      ${companyPickerHtml()}
      <div class="btn-row" style="margin-bottom:14px">
        <button class="btn" data-action="add-company">＋ 新增公司</button>
        <button class="btn" data-action="edit-company">✏️ 編輯</button>
        <button class="btn danger" data-action="delete-company" data-confirm-text="確定刪除？">刪除</button>
      </div>
      ${markHtml(company['修改標記'], 'company', '公司資料有修改')}`;
    const options = company['選項'] || [];
    optionSection = `
      <h2 class="section-title pink">💝 ${esc(companyLabel(company))} 的回覆選項</h2>
      ${options.length > 1 ? '<p class="hint">按住右邊的 ☰ 上下拖，可以調整選項的順序</p>' : ''}
      <div class="option-list">
      ${options.map((opt, i) => `
        <div class="option-card">
          <span class="drag-handle" data-drag-index="${i}" role="button" aria-label="拖曳調整順序">☰</span>
          <h3>${OPTION_TYPE_ICONS[opt['類型'] || 'fixed'] || '📄'} ${esc(opt['標題'])}</h3>
          <span class="type-tag">${OPTION_TYPE_LABELS[opt['類型'] || 'fixed'] || ''}</span>
          <div class="preview">${esc(optionPreview(opt))}</div>
          ${markHtml(opt['修改標記'], `option:${i}`)}
          <div class="btn-row">
            <button class="btn small" data-action="edit-option" data-index="${i}">✏️ 編輯</button>
            <button class="btn small danger" data-action="delete-option" data-index="${i}">🗑️ 刪除</button>
          </div>
        </div>`).join('') || '<p class="empty">還沒有回覆選項</p>'}
      </div>
      <section class="card">
        <h2 class="card-title">＋ 新增回覆選項</h2>
        <div class="btn-row" style="flex-direction:column">
          <button class="btn" data-action="add-option" data-type="fixed">📄 固定文字</button>
          <button class="btn" data-action="add-option" data-type="checklist">☑️ 可勾選清單</button>
          <button class="btn" data-action="add-option" data-type="pickup">🚚 取件提醒</button>
        </div>
      </section>`;
  }

  return `
    ${companySection}
    ${optionSection}
    <section class="card">
      <h2 class="card-title">💬 可勾選清單的開頭本文</h2>
      <p class="hint" style="margin:0 0 8px">所有公司共用，問候語在產生文字時選</p>
      <textarea id="intro-input" class="textarea" style="min-height:80px">${esc(state.settings['開頭本文'] || '')}</textarea>
      <button class="btn primary" style="margin-top:8px" data-action="save-intro">儲存開頭本文</button>
      ${markHtml(state.settings['開頭本文標記'], 'intro')}
    </section>
    <section class="card">
      <h2 class="card-title">☁️ 雲端同步</h2>
      <p class="hint" style="margin:0 0 10px">手機和電腦版用同一份雲端資料，在哪邊改另一邊都會自動更新（大約 20 秒內）。「匯出資料」可以另外留一份備份。</p>
      <div class="btn-row" style="flex-direction:column">
        <button class="btn primary" data-action="sync-now">🔄 立即同步</button>
        <button class="btn" data-action="export">📤 匯出資料（備份）</button>
        <button class="btn" data-action="change-name">👤 更改我的名字（目前：${esc(sync.name || UNNAMED)}）</button>
        <button class="btn ghost" data-action="change-key">🔑 重新輸入連線碼</button>
      </div>
    </section>
    <section class="card">
      <h2 class="card-title">❓ 說明與客服</h2>
      <div class="btn-row" style="flex-direction:column">
        <button class="btn" data-action="open-help">📖 使用教學</button>
        <button class="btn" data-action="open-support">💬 聯絡客服</button>
        <button class="btn ghost" data-action="show-disclaimer">📜 使用須知與授權</button>
      </div>
    </section>`;
}

// ───────────────────────── 由下往上滑出的表單 ─────────────────────────
function openSheet({ title, body, footer, tall = false, onMount }) {
  closeSheet();
  const root = $('#sheet-root');
  root.innerHTML = `
    <div class="sheet-overlay" data-sheet-overlay>
      <div class="sheet${tall ? ' tall' : ''}" role="dialog" aria-label="${esc(title)}">
        <div class="sheet-header"><h2>${esc(title)}</h2></div>
        <div class="sheet-body">${body}</div>
        ${footer ? `<div class="sheet-footer">${footer}</div>` : ''}
      </div>
    </div>`;
  document.body.style.overflow = 'hidden';
  const overlay = root.firstElementChild;
  overlay.addEventListener('click', e => { if (e.target === overlay) closeSheet(); });
  if (onMount) onMount(overlay);
  return overlay;
}

function closeSheet() {
  $('#sheet-root').innerHTML = '';
  document.body.style.overflow = '';
}

const formFooter = '<button class="btn ghost" data-sheet-cancel>取消</button><button class="btn primary" data-sheet-save>儲存</button>';

function bindFormButtons(overlay, onSave) {
  overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
  overlay.querySelector('[data-sheet-save]').addEventListener('click', () => {
    if (onSave() !== false) closeSheet();
  });
}

function openCompanySheet() {
  const listHtml = keyword => state.companies
    .filter(c => !keyword || (c['名稱'] || '').includes(keyword) || (c['編號'] || '').includes(keyword))
    .map(c => `
      <button class="company-option${c.id === ui.companyId ? ' selected' : ''}" data-pick-company="${esc(c.id)}">
        ${avatarHtml(c)}
        <span><b>${esc(c['名稱'])}${dotHtml(c)}</b><span class="co-sub">${esc(c['編號'] || '')}${c['取件地址'] ? '　' + esc(c['取件地址']) : ''}</span></span>
      </button>`).join('') || '<p class="empty">找不到符合的公司</p>';

  openSheet({
    title: '🏢 選一間公司',
    tall: true,
    body: `<input class="input" id="company-search" placeholder="🔍 搜尋公司名稱或編號" style="margin-bottom:10px"><div id="company-list">${listHtml('')}</div>`,
    onMount(overlay) {
      const list = overlay.querySelector('#company-list');
      overlay.querySelector('#company-search').addEventListener('input', e => {
        list.innerHTML = listHtml(e.target.value.trim());
      });
      list.addEventListener('click', e => {
        const btn = e.target.closest('[data-pick-company]');
        if (!btn) return;
        if (ui.companyId !== btn.dataset.pickCompany) {
          ui.companyId = btn.dataset.pickCompany;
          ui.genIndex = null;
          ui.output = '';
        }
        closeSheet();
        render();
        window.scrollTo(0, 0);
      });
    },
  });
}

function openCompanyForm(existing) {
  openSheet({
    title: existing ? '編輯公司' : '新增公司',
    footer: formFooter,
    body: `
      <label class="field-label" for="f-code">編號（可留空）</label>
      <input id="f-code" class="input" value="${esc(existing?.['編號'] || '')}" inputmode="numeric">
      <label class="field-label" for="f-name">公司名稱</label>
      <input id="f-name" class="input" value="${esc(existing?.['名稱'] || '')}">
      <label class="field-label" for="f-addr">取件地址（可留空，取件提醒的 {地址} 會用到）</label>
      <input id="f-addr" class="input" value="${esc(existing?.['取件地址'] || '')}">`,
    onMount(overlay) {
      bindFormButtons(overlay, () => {
        const code = $('#f-code').value.trim();
        const name = $('#f-name').value.trim();
        const address = $('#f-addr').value.trim();
        if (!name) { toast('請輸入公司名稱'); return false; }
        if (existing) {
          Object.assign(existing, { '編號': code, '名稱': name, '取件地址': address, '修改標記': newMark() });
        } else {
          const company = { id: uid(), '編號': code, '名稱': name, '取件地址': address, '選項': [], '修改標記': newMark('新增') };
          state.companies.push(company);
          ui.companyId = company.id;
          ui.genIndex = null;
        }
        save();
        render();
        toast('已儲存好囉～吱吱 🐹');
      });
    },
  });
}

// 可勾選清單／月度待辦共用的「項目清單」編輯區
function itemEditorHtml(placeholder) {
  return `
    <div id="item-list"></div>
    <div class="input-row" style="margin-top:8px">
      <input id="item-input" class="input" placeholder="${esc(placeholder)}" enterkeyhint="done">
      <button class="btn" id="item-add">新增</button>
    </div>`;
}

// renames 會記下改名 [舊, 新]，月度待辦存檔時要把各月份的勾選進度跟著搬過去
function bindItemEditor(overlay, items, renames = []) {
  const list = overlay.querySelector('#item-list');
  const input = overlay.querySelector('#item-input');
  let editing = null;
  const draw = () => {
    list.innerHTML = items.length
      ? items.map((item, i) => i === editing ? `
          <div class="list-row">
            <input class="input" id="item-edit" value="${esc(item)}" enterkeyhint="done" style="flex:1;min-width:0">
            <button class="btn small primary" data-edit-ok="${i}">確定</button>
            <button class="btn small" data-edit-cancel>取消</button>
          </div>` : `
          <div class="list-row">
            <span class="label" style="flex:1;min-width:0;word-break:break-word">${i + 1}. ${esc(item)}</span>
            <button class="btn small" data-move="${i}" ${i === 0 ? 'disabled style="opacity:.35"' : ''} aria-label="往上移">↑</button>
            <button class="btn small" data-edit="${i}">編輯</button>
            <button class="btn small danger" data-remove="${i}">刪除</button>
          </div>`).join('')
      : '<p class="empty">還沒有項目</p>';
    const editInput = list.querySelector('#item-edit');
    if (editInput) {
      editInput.focus();
      editInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commitEdit(); } });
    }
  };
  const commitEdit = () => {
    const value = list.querySelector('#item-edit').value.trim();
    const old = items[editing];
    if (!value) { toast('項目不能是空的'); return; }
    if (value !== old && items.includes(value)) { toast('這個項目已經存在囉'); return; }
    if (value !== old) { items[editing] = value; renames.push([old, value]); }
    editing = null;
    draw();
  };
  const add = () => {
    const value = input.value.trim();
    if (!value) return;
    if (items.includes(value)) { toast('這個項目已經存在囉'); return; }
    items.push(value);
    input.value = '';
    draw();
  };
  overlay.querySelector('#item-add').addEventListener('click', add);
  // 注音選字時按的 Enter 是在確定候選字，不是要新增項目（跟下面全域的 data-enter 一樣要看 isComposing）
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } });
  list.addEventListener('click', e => {
    if (e.target.closest('[data-edit-ok]')) { commitEdit(); return; }
    const edit = e.target.closest('[data-edit]');
    if (edit || e.target.closest('[data-edit-cancel]')) {
      editing = edit ? +edit.dataset.edit : null;
      draw();
      return;
    }
    const remove = e.target.closest('[data-remove]');
    const move = e.target.closest('[data-move]');
    // 刪除、移動會讓編號跑掉，改到一半的就當取消
    if (remove || move) editing = null;
    if (remove) items.splice(+remove.dataset.remove, 1);
    if (move && +move.dataset.move > 0) {
      const i = +move.dataset.move;
      [items[i - 1], items[i]] = [items[i], items[i - 1]];
    }
    if (remove || move) draw();
  });
  draw();
  // 按「儲存」時還有一項在改：先套用；內容不行就回傳 false，表單不要關
  return () => editing === null || (commitEdit(), editing === null);
}

function openOptionForm(company, type, index) {
  const existing = index !== undefined ? company['選項'][index] : null;
  const titleText = `${existing ? '編輯' : '新增'}${OPTION_TYPE_LABELS[type]}選項`;
  const titleField = `
    <label class="field-label" for="f-title">選項標題</label>
    <input id="f-title" class="input" value="${esc(existing?.['標題'] || '')}" placeholder="例如：營業稅補件">`;
  const commit = option => {
    option['修改標記'] = newMark(existing ? '修改' : '新增');
    if (existing) company['選項'][index] = option;
    else (company['選項'] = company['選項'] || []).push(option);
    save();
    render();
    toast('已儲存好囉～吱吱 🐹');
  };
  const readTitle = () => {
    const title = $('#f-title').value.trim();
    if (!title) toast('請輸入選項標題');
    return title;
  };

  if (type === 'checklist') {
    const items = [...(existing?.['項目'] || [])];
    openSheet({
      title: titleText, tall: true, footer: formFooter,
      body: `
        ${titleField}
        <label class="field-label">開頭本文（所有公司共用，僅供參考，到管理頁下方修改）</label>
        <div class="notice" style="background:var(--lavender);white-space:pre-wrap">${esc(state.settings['開頭本文'] || '')}</div>
        <label class="field-label">這間公司的可勾選項目</label>
        ${itemEditorHtml('例如：電子發票媒體檔')}`,
      onMount(overlay) {
        const flushEdit = bindItemEditor(overlay, items);
        bindFormButtons(overlay, () => {
          if (!flushEdit()) return false;
          const title = readTitle();
          if (!title) return false;
          commit({ '標題': title, '類型': 'checklist', '項目': items });
        });
      },
    });
    return;
  }

  const isPickup = type === 'pickup';
  const contentKey = isPickup ? '內容模板' : '內容';
  openSheet({
    title: titleText, tall: true, footer: formFooter,
    body: `
      ${titleField}
      <label class="field-label" for="f-content">${isPickup ? '內容模板' : '內容'}</label>
      <textarea id="f-content" class="textarea" style="min-height:200px">${esc(existing?.[contentKey] || '')}</textarea>
      ${isPickup ? `
        <p class="hint" style="margin:6px 0 0">點下面的按鈕可以插入變數：{地址} 是公司資料裡的取件地址，{星期} 會依產生文字時選的日期自動算出</p>
        <div class="var-buttons">${PICKUP_VARS.map(v => `<button class="btn small" data-insert="${v}">${v}</button>`).join('')}</div>` : ''}`,
    onMount(overlay) {
      const area = overlay.querySelector('#f-content');
      overlay.querySelectorAll('[data-insert]').forEach(btn => {
        // 用 pointerdown + preventDefault，點按鈕時文字框才不會失去游標位置、鍵盤也不會收起來
        btn.addEventListener('pointerdown', e => e.preventDefault());
        btn.addEventListener('click', () => {
          const start = area.selectionStart ?? area.value.length;
          const end = area.selectionEnd ?? area.value.length;
          area.setRangeText(btn.dataset.insert, start, end, 'end');
          area.focus();
        });
      });
      bindFormButtons(overlay, () => {
        const title = readTitle();
        if (!title) return false;
        commit({ '標題': title, '類型': type, [contentKey]: area.value });
      });
    },
  });
}

function openMonthlyTasksForm(company) {
  const items = [...(company['月度待辦'] || [])];
  openSheet({
    title: `管理月度待辦項目－${companyLabel(company)}`,
    tall: true,
    footer: formFooter,
    body: `<p class="hint" style="margin:0 0 10px">每個月都要做的事，進度會按月份分開記錄</p>${itemEditorHtml('例如：營業稅申報')}`,
    onMount(overlay) {
      const renames = [];
      const flushEdit = bindItemEditor(overlay, items, renames);
      bindFormButtons(overlay, () => {
        if (!flushEdit()) return false;
        if (stableStringify(items) !== stableStringify(company['月度待辦'] || [])) company['月度待辦標記'] = newMark();
        // 進度是用項目名稱記的，改名要把每個月的勾選和標記一起搬到新名字，不然改完就變回沒勾
        for (const [from, to] of renames) {
          for (const key of ['月度進度', '月度進度標記']) {
            for (const month of Object.values(company[key] || {})) {
              if (!month) continue;
              // 新名字底下如果有以前刪掉的同名項目留下的舊進度，以改名前這項的進度為準
              if (from in month) month[to] = month[from];
              else delete month[to];
              delete month[from];
            }
          }
        }
        company['月度待辦'] = items;
        save();
        render();
      });
    },
  });
}

function openReminderSheet(items) {
  const section = (title, lines, color) => lines.length
    ? `<div class="reminder-section"><h3 style="color:${color}">${title}</h3><ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>`
    : '';
  const deadlineText = d => {
    const days = d['剩餘天數'];
    const when = days < 0 ? `已逾期 ${-days} 天` : days === 0 ? '今天到期' : `${days} 天後到期`;
    return `${d['公司']}－${d['標題']}（${when}${d['時間'] ? `　${d['時間']}` : ''}）`;
  };
  openSheet({
    title: '🐹 焙子的今日提醒',
    footer: '<button class="btn primary" data-sheet-cancel>知道了</button>',
    body: `<div class="reminder-art">${$('.logo').outerHTML}<b>焙子陪你一起加油～ 🌻</b></div>`
      + section('📅 今日待辦', items.todos.map(t => [todoTimeText(t), t['內容'] || ''].filter(Boolean).join('　')), 'var(--blue-text)')
      + section('⏰ 即將到期的截止日期', items.deadlines.map(deadlineText), 'var(--danger-dark)')
      + section('📋 本月還沒完成的事項', items.monthly.map(m => `${m['公司']}－${m['項目']}`), '#E5668E'),
    onMount(overlay) {
      overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
    },
  });
}

function maybeShowReminder() {
  const today = todayIso();
  // 還在輸入連線碼／名字的畫面時先不跳，設定好之後再跳
  if (state.reminderShownDate === today || !sync.key || !sync.name || !hasAgreed()) return;
  const items = collectReminderItems();
  if (items.todos.length || items.deadlines.length || items.monthly.length) openReminderSheet(items);
  state.reminderShownDate = today;
  saveLocal(); // 「今天跳過提醒了」是每支裝置自己的狀態，不用上傳
}

async function exportData() {
  const files = [
    ['companies.json', state.companies],
    ['settings.json', state.settings],
    ['daily_todos.json', state.todos],
  ].map(([name, data]) => new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' }));
  if (navigator.canShare && navigator.canShare({ files })) {
    try {
      await navigator.share({ files, title: '小助手阿焙焙資料' });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  // 不支援分享檔案時，改成顯示文字讓她自己複製
  openSheet({
    title: '📤 匯出資料',
    tall: true,
    footer: '<button class="btn ghost" data-sheet-cancel>關閉</button><button class="btn primary" id="export-copy">複製</button>',
    body: `<p class="hint" style="margin:0 0 8px">這是 companies.json 的內容，複製後傳到電腦存成檔案即可</p>
      <textarea id="export-text" class="textarea" style="min-height:50vh;font-size:13px" readonly>${esc(JSON.stringify(state.companies, null, 2))}</textarea>`,
    onMount(overlay) {
      overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
      overlay.querySelector('#export-copy').addEventListener('click', async () => {
        const area = overlay.querySelector('#export-text');
        if (await copyText(area.value)) {
          toast('已複製 ✨');
        } else {
          selectForManualCopy(area);
          toast('自動複製失敗了，文字已經全選，長按選「拷貝」', 4000);
        }
      });
    },
  });
}

// ───────────────────────── 事件 ─────────────────────────
const actions = {
  'open-company-sheet': openCompanySheet,

  'add-todo'() {
    const input = $('#todo-input');
    const content = input.value.trim();
    if (!content) { toast('請輸入待辦內容'); input.focus(); return; }
    const time = readTimeRange('todo');
    if (!time) return;
    input.value = '';
    $('#todo-start').value = '';
    $('#todo-end').value = '';
    state.todos.push({ id: uid(), '日期': pickedIso('todo'), '內容': content, ...time, '完成': false, '修改標記': newMark('新增') });
    save();
    render();
    toast('已新增～吱吱 🐹');
  },
  'edit-todo'(el) {
    const todo = state.todos.find(t => t.id === el.dataset.id);
    if (todo) openTodoForm(todo);
  },
  'clear-time'(el) {
    $(`#${el.dataset.prefix}-start`).value = '';
    $(`#${el.dataset.prefix}-end`).value = '';
  },
  'delete-todo'(el) {
    confirmTwice(el, `todo-${el.dataset.id}`, () => {
      state.todos = state.todos.filter(t => t.id !== el.dataset.id);
      save();
      render();
    });
  },

  'cal-shift'(el) {
    const index = ui.cal.y * 12 + ui.cal.m - 1 + +el.dataset.delta;
    ui.cal.y = Math.floor(index / 12);
    ui.cal.m = index % 12 + 1;
    render();
  },
  'cal-today'() {
    const d = new Date();
    ui.cal = { y: d.getFullYear(), m: d.getMonth() + 1, day: isoDate(d) };
    render();
  },
  'cal-pick'(el) {
    const d = parseIso(el.dataset.date);
    ui.cal = { y: d.getFullYear(), m: d.getMonth() + 1, day: el.dataset.date };
    render();
  },
  'add-cal-todo'() {
    const input = $('#cal-input');
    const content = input.value.trim();
    if (!content) { toast('請輸入待辦內容'); input.focus(); return; }
    input.value = '';
    state.todos.push({ id: uid(), '日期': ui.cal.day, '內容': content, '完成': false, '修改標記': newMark('新增') });
    save();
    render();
    toast('已新增～吱吱 🐹');
  },

  'manage-monthly'() { openMonthlyTasksForm(selectedCompany()); },
  'overview-filter'(el) {
    ui.overviewFilter = el.dataset.filter;
    render();
  },
  'overview-open'(el) {
    ui.companyId = el.dataset.id;
    ui.tab = 'progress';
    render();
    window.scrollTo(0, 0);
  },
  'add-deadline'() {
    const input = $('#deadline-input');
    const title = input.value.trim();
    if (!title) { toast('請輸入截止日期的標題'); input.focus(); return; }
    const time = readTimeRange('deadline');
    if (!time) return;
    const company = selectedCompany();
    input.value = '';
    $('#deadline-start').value = '';
    $('#deadline-end').value = '';
    (company['截止日期'] = company['截止日期'] || []).push({ id: uid(), '標題': title, '日期': pickedIso('deadline'), ...time, '完成': false, '修改標記': newMark('新增') });
    save();
    render();
  },
  'edit-deadline'(el) {
    const company = el.dataset.company ? findCompany(el.dataset.company) : selectedCompany();
    const deadline = (company?.['截止日期'] || []).find(d => d.id === el.dataset.id);
    if (!deadline) return;
    openDatedTextForm({
      title: '編輯截止日期', date: deadline['日期'], text: deadline['標題'], textLabel: '截止日期的標題', time: deadline,
      onSave(date, title, time) { Object.assign(deadline, { '日期': date, '標題': title, ...time, '修改標記': newMark() }); },
    });
  },
  'delete-deadline'(el) {
    confirmTwice(el, `deadline-${el.dataset.id}`, () => {
      const company = selectedCompany();
      company['截止日期'] = (company['截止日期'] || []).filter(d => d.id !== el.dataset.id);
      save();
      render();
    });
  },
  'add-log'() {
    const input = $('#log-input');
    const content = input.value.trim();
    if (!content) { input.focus(); return; }
    const company = selectedCompany();
    const d = new Date();
    const time = `${isoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    input.value = '';
    (company['催件紀錄'] = company['催件紀錄'] || []).unshift({ id: uid(), '時間': time, '內容': content, '修改標記': newMark('新增') });
    save();
    render();
  },
  'edit-log'(el) {
    const company = selectedCompany();
    const log = (company['催件紀錄'] || []).find(l => l.id === el.dataset.id);
    if (!log) return;
    const time = log['時間'] || '';
    openDatedTextForm({
      title: '編輯催件紀錄', date: time.slice(0, 10), text: log['內容'], textLabel: '紀錄內容',
      onSave(date, content) {
        // 只改日期，幾點幾分照舊；清單是新的在上面，改了日期要重新排
        Object.assign(log, { '時間': `${date} ${time.slice(11, 16) || '00:00'}`, '內容': content, '修改標記': newMark() });
        company['催件紀錄'].sort((a, b) => (b['時間'] || '').localeCompare(a['時間'] || ''));
      },
    });
  },
  'delete-log'(el) {
    confirmTwice(el, `log-${el.dataset.id}`, () => {
      const company = selectedCompany();
      company['催件紀錄'] = (company['催件紀錄'] || []).filter(l => l.id !== el.dataset.id);
      save();
      render();
    });
  },

  'pick-option'(el) {
    ui.genIndex = +el.dataset.index;
    ui.checks = {};
    ui.output = buildOutput();
    render();
  },
  'pick-greeting'(el) {
    ui.greeting = el.dataset.value;
    ui.output = buildOutput();
    render();
  },
  copy: copyOutput,

  'add-company'() { openCompanyForm(null); },
  'edit-company'() { openCompanyForm(selectedCompany()); },
  'delete-company'(el) {
    const company = selectedCompany();
    confirmTwice(el, `company-${company.id}`, () => {
      state.companies = state.companies.filter(c => c.id !== company.id);
      ui.companyId = state.companies[0]?.id || null;
      ui.genIndex = null;
      save();
      render();
      toast(`已刪除「${company['名稱']}」`);
    });
  },
  'add-option'(el) { openOptionForm(selectedCompany(), el.dataset.type); },
  'edit-option'(el) {
    const company = selectedCompany();
    const index = +el.dataset.index;
    openOptionForm(company, company['選項'][index]['類型'] || 'fixed', index);
  },
  'delete-option'(el) {
    const company = selectedCompany();
    const index = +el.dataset.index;
    confirmTwice(el, `option-${company.id}-${index}`, () => {
      company['選項'].splice(index, 1);
      if (ui.genIndex !== null && ui.genIndex >= index) { ui.genIndex = null; ui.output = ''; }
      save();
      render();
    });
  },
  'save-note'() {
    const el = $('#note-input');
    if (el) saveNote(el, false);
  },
  'save-intro'() {
    const text = $('#intro-input').value;
    if (text !== (state.settings['開頭本文'] || '')) state.settings['開頭本文標記'] = newMark();
    state.settings['開頭本文'] = text;
    save();
    render();
    toast('已儲存好囉～吱吱 🐹');
  },
  export: exportData,
  async 'sync-now'() {
    if (sync.pending) pushToCloud();
    else await pullFromCloud();
    toast(syncRun.status === 'offline' ? '連不上雲端，請檢查網路' : '已同步 ✨');
  },
  'change-key'(el) {
    confirmTwice(el, 'change-key', () => {
      ui.setup = true;
      render();
    });
  },
  'cancel-setup'() {
    ui.setup = false;
    ui.nameSetup = false;
    render();
  },
  'change-name'() {
    ui.nameSetup = true;
    render();
  },
  'save-name'() {
    const name = readNameInput();
    if (!name) return;
    sync.name = name;
    ui.nameSetup = false;
    saveLocal();
    render();
    toast(`嗨 ${name} 💕`);
    maybeShowReminder();
  },
  async 'connect'() {
    const key = $('#key-input').value.trim();
    if (!key) { toast('請貼上連線碼'); return; }
    const name = readNameInput();
    if (!name) return;
    if (await connectWithKey(key, name, $('[data-action=connect]'))) toast('連線成功 💕');
  },

  // ── 第一次開啟：介紹 → 使用須知與免責聲明 → 暱稱（＋連線碼）──
  'welcome-go'(el) {
    ui.welcomeStep = +el.dataset.step;
    render();
    window.scrollTo(0, 0);
  },
  'welcome-decline'() {
    toast('需要同意使用須知，才能開始使用喔', 2600);
  },
  async 'welcome-finish'() {
    const name = readNameInput();
    if (!name) return;
    const agreed = { version: DISCLAIMER_VERSION, time: nowText(), name };
    if (!sync.key) {
      const key = $('#key-input').value.trim();
      if (!key) { toast('請貼上連線碼'); return; }
      if (!(await connectWithKey(key, name, $('[data-action=welcome-finish]'), agreed))) return;
    } else {
      Object.assign(sync, { name, agreed });
      saveLocal();
      render();
    }
    toast(`嗨 ${name}～歡迎使用小助手阿焙焙 🐹`, 2600);
    maybeShowReminder();
  },
  'open-help'() { openTutorialSheet(); },
  'open-support'() {
    closeSheet();
    openSupportSheet();
  },
  async 'copy-line-id'() {
    if (await copyText(SUPPORT_LINE_ID)) toast('已複製 LINE ID～');
    else toast(`複製不了，請手動輸入：${SUPPORT_LINE_ID}`, 3000);
  },
  'show-disclaimer'() {
    const agreed = sync.agreed;
    openSheet({
      title: '📜 使用須知與授權',
      tall: true,
      footer: '<button class="btn primary" data-sheet-cancel>關閉</button>',
      body: `<h3 class="cal-sub">使用須知與免責聲明（第 ${DISCLAIMER_VERSION} 版）</h3>
        <div class="disclaimer">${esc(DISCLAIMER_TEXT)}</div>
        ${agreed ? `<p class="hint" style="margin:12px 0 0">${esc(agreed.name)} 在 ${esc(agreed.time)} 同意了第 ${agreed.version} 版</p>` : ''}
        <h3 class="cal-sub" style="margin-top:22px">字型授權</h3>
        <p class="disclaimer">${esc(FONT_NOTICE)}</p>
        <div class="disclaimer scroll" id="font-license">載入中…</div>`,
      onMount(overlay) {
        overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
        // 官方授權檔跟字型放在一起（fonts/OFL-jf-openhuninn.txt），打開時才讀
        fetch('fonts/OFL-jf-openhuninn.txt')
          .then(r => (r.ok ? r.text() : Promise.reject()))
          .then(text => { overlay.querySelector('#font-license').textContent = text; })
          .catch(() => { overlay.querySelector('#font-license').textContent = '（需要網路才能載入授權全文）'; });
      },
    });
  },
};

const changes = {
  date(el) {
    const slot = ui.dates[el.dataset.key];
    slot[el.dataset.part] = +el.value;
    // 跟電腦版 MonthDayPicker 一樣：換月份後日期超過該月天數就夾到月底
    slot.d = Math.min(slot.d, daysInMonth(resolveMonthDay(slot.m, 1).getFullYear(), slot.m));
    // 只重畫這組下拉選單，不整頁重畫，旁邊輸入框已經打好的字才不會不見
    const picker = el.closest('.md-picker');
    picker.outerHTML = monthDayPickerHtml(el.dataset.key, !!picker.querySelector('.weekday'));
    if (el.dataset.key === 'pickup') {
      ui.output = buildOutput();
      const area = $('#output');
      if (area) { area.value = ui.output; syncBubble(); }
    }
  },
  'toggle-todo'(el) {
    const todo = state.todos.find(t => t.id === el.dataset.id);
    if (todo) Object.assign(setDoneTime(todo, el.checked), { '完成': el.checked, '修改標記': newMark(el.checked ? '完成' : '取消完成') });
    save();
    render();
    if (el.checked) cheer();
  },
  'toggle-monthly'(el) {
    const company = selectedCompany();
    const task = (company['月度待辦'] || [])[+el.dataset.index];
    const monthKey = currentMonthKey();
    company['月度進度'] = company['月度進度'] || {};
    company['月度進度'][monthKey] = company['月度進度'][monthKey] || {};
    company['月度進度'][monthKey][task] = el.checked;
    company['月度進度標記'] = company['月度進度標記'] || {};
    company['月度進度標記'][monthKey] = company['月度進度標記'][monthKey] || {};
    company['月度進度標記'][monthKey][task] = newMark(el.checked ? '完成' : '取消完成');
    save();
    render();
    if (el.checked) cheer();
  },
  'toggle-deadline'(el) {
    const company = el.dataset.company ? findCompany(el.dataset.company) : selectedCompany();
    const deadline = (company['截止日期'] || []).find(d => d.id === el.dataset.id);
    if (deadline) Object.assign(setDoneTime(deadline, el.checked), { '完成': el.checked, '修改標記': newMark(el.checked ? '完成' : '取消完成') });
    save();
    render();
    if (el.checked) cheer();
  },
  'ack-mark'(el) {
    const [holder, key] = resolveMarkRef(el.dataset.ref);
    if (holder && key) delete holder[key];
    save();
    render();
  },
  'agree-item'(el) {
    ui.agreeChecks[+el.dataset.index] = el.checked;
    // 不整頁重畫（聲明框捲到哪裡要留著），只更新同意鈕能不能按
    $('[data-action=welcome-go][data-step="3"]').disabled = !ui.agreeChecks.every(Boolean);
  },
  'toggle-check'(el) {
    ui.checks[el.dataset.item] = el.checked;
    ui.output = buildOutput();
    const area = $('#output');
    if (area) { area.value = ui.output; syncBubble(); }
  },
};

document.addEventListener('click', e => {
  const tabBtn = e.target.closest('[data-tab]');
  if (tabBtn) {
    if (ui.tab !== tabBtn.dataset.tab) {
      ui.tab = tabBtn.dataset.tab;
      render();
      window.scrollTo(0, 0);
    }
    return;
  }
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el, e);
});

// 共用記事本。quiet：離開輸入框自動存（change 事件）、用小工具改的時候，沒改就不做事，也不整頁重畫——
// 她可能是點了別的按鈕才離開輸入框，這時重畫會把那個按鈕換掉，點擊就不見了。
// 存之前把舊內容留一份快照（規則見 noteTakeSnapshot），手滑刪掉或兩邊互蓋時可以救回來
// noteBase：她開始改的時候看到的內容。存檔時雲端已經不是這個（另一邊也改過），對方的版本一定先留快照
let noteBase = null;
function saveNote(el, quiet, force = false) {
  const text = el.value;
  const previous = sharedNoteText();
  const changed = text !== previous;
  const conflict = changed && noteBase !== null && noteBase !== previous;
  if (changed) {
    noteTakeSnapshot(previous, text, force || conflict);
    state.settings['記事本'] = text;
    state.settings['記事本標記'] = newMark();
    save();
  }
  el.defaultValue = text;   // render() 用 defaultValue 判斷有沒有還沒存的修改
  noteBase = text;
  updateNoteProgress();
  if (conflict) toast('另一邊也改過記事本，對方的版本收在「還原」裡囉', 3200);
  if (quiet) return;
  render();
  toast('已儲存好囉～吱吱 🐹');
}
changes['save-note'] = el => saveNote(el, true);

function updateNoteProgress() {
  const el = $('#note-input');
  const box = $('#note-progress');
  if (el && box) box.innerHTML = noteProgressHtml(el.value);
}

// 記事本的游標位置：點工具列按鈕時輸入框可能已經失去焦點，用最後記下來的位置
const noteSel = { start: null, end: null };
function rememberNoteSel(el) { noteSel.start = el.selectionStart; noteSel.end = el.selectionEnd; }
function noteCaret(el) {
  const len = el.value.length;
  const start = noteSel.start === null ? len : Math.min(noteSel.start, len);
  const end = noteSel.end === null ? start : Math.min(Math.max(noteSel.end, start), len);
  return [start, end];
}

// 小工具改完：放回內容和游標、存檔；清單剛好全部勾完就讓焙子出來慶祝
function applyNoteEdit(el, text, caret, { focus = true } = {}) {
  const before = el.value;
  el.value = text;
  el.setSelectionRange(caret, caret);
  rememberNoteSel(el);
  saveNote(el, true);
  if (focus) el.focus({ preventScroll: false });
  if (noteJustFinished(before, text)) celebrate();
}

function lineBounds(text, pos) {
  const start = text.lastIndexOf('\n', pos - 1) + 1;
  let end = text.indexOf('\n', pos);
  if (end < 0) end = text.length;
  return [start, end];
}

Object.assign(actions, {
  'note-time'() {
    const el = $('#note-input');
    if (!el) return;
    const [start, end] = noteCaret(el);
    const now = new Date();
    const stamp = `${pad(now.getHours())}:${pad(now.getMinutes())} `;
    applyNoteEdit(el, el.value.slice(0, start) + stamp + el.value.slice(end), start + stamp.length);
  },
  'note-today'() {
    const el = $('#note-input');
    if (!el) return;
    const [text, caret] = noteAddToday(el.value, new Date());
    const added = text !== el.value;
    applyNoteEdit(el, text, caret);
    if (added) toast('新的一天開始囉～焙子陪你 🌻');
  },
  'note-list'() {
    const el = $('#note-input');
    if (!el) return;
    const [start, rawEnd] = noteCaret(el);
    const end = rawEnd > start && el.value[rawEnd - 1] === '\n' ? rawEnd - 1 : rawEnd;   // 選到下一行行首不算那行
    const blockStart = lineBounds(el.value, start)[0];
    const blockEnd = lineBounds(el.value, end)[1];
    const lines = el.value.slice(blockStart, blockEnd).split('\n');
    const block = noteToggleListLines(lines).join('\n');
    applyNoteEdit(el, el.value.slice(0, blockStart) + block + el.value.slice(blockEnd), blockStart + block.length);
  },
  'note-todo'() {
    const el = $('#note-input');
    if (!el) return;
    const [start] = noteCaret(el);
    const [ls, le] = lineBounds(el.value, start);
    const content = noteLineAsTodo(el.value.slice(ls, le));
    if (!content) { toast('先點一下要變成待辦的那一行喔'); return; }
    saveNote(el, true);
    openTodoForm({ '日期': todayIso(), '內容': content }, true);
  },
  'note-history'() {
    const el = $('#note-input');
    if (el) saveNote(el, true);
    openNoteHistory();
  },
});

function openNoteHistory() {
  const snaps = state.settings['記事本快照'] || [];
  const list = snaps.length ? snaps.map((s, i) => {
    const text = s['內容'] || '';
    const full = text.split('\n').filter(l => l.trim()).join('\n');
    const preview = full.slice(0, 120) + (full.length > 120 ? '…' : '');
    return `
      <div class="snap-card">
        <div class="snap-head">🕘 ${esc((s['時間'] || '').slice(5).replace('-', '/'))}　${esc(s['誰'] || '某人')} 改的版本・${text.length} 字</div>
        <div class="snap-preview">${esc(preview)}</div>
        <button class="btn primary small" data-restore="${i}">換回這個版本</button>
      </div>`;
  }).join('') : emptyArtHtml('還沒有舊版本～<br>修改幾次之後，這裡就會自動出現');
  openSheet({
    title: '🕘 記事本的舊版本',
    tall: true,
    body: `<p class="hint" style="margin:0 0 10px">焙子幫你把舊版本收好了（大約每 10 分鐘留一份，一次刪掉很多字也會先留，最多 5 份）。換回去之前，現在的內容也會先留一份。</p>${list}`,
    footer: '<button class="btn ghost" data-sheet-cancel>關閉</button>',
    onMount(overlay) {
      overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
      overlay.querySelectorAll('[data-restore]').forEach(btn => btn.addEventListener('click', () => {
        // iOS 不能用 confirm()，跟刪除一樣「按兩次才執行」
        confirmTwice(btn, `restore-${btn.dataset.restore}`, () => {
          const snap = snaps[+btn.dataset.restore];
          const el = $('#note-input');
          if (!snap || !el) return;
          closeSheet();
          el.value = snap['內容'] || '';
          saveNote(el, true, true);
          render();
          toast('換回來囉～吱吱 🐹');
        });
      }));
    },
  });
}

// 清單全部勾完：焙子從下面彈出來，彩色紙片從上面飄下來，2.4 秒後自己消失（點一下也會消失）
function celebrate() {
  document.querySelector('.celebrate')?.remove();
  const colors = ['#FF93B3', '#7FCBEE', '#7FDDB8', '#B9A6FF', '#FFD36E', '#FF8B92'];
  const pieces = Array.from({ length: 60 }, () => {
    const size = 6 + Math.random() * 7;
    return `<i style="left:${Math.random() * 100}%;width:${size}px;height:${size * (0.5 + Math.random() * 0.7)}px;` +
      `background:${colors[Math.floor(Math.random() * colors.length)]};border-radius:${Math.random() < 0.5 ? '50%' : '2px'};` +
      `animation-delay:${(Math.random() * 0.6).toFixed(2)}s;animation-duration:${(1.4 + Math.random() * 1).toFixed(2)}s;` +
      `--sway:${Math.round(Math.random() * 80 - 40)}px"></i>`;
  }).join('');
  const layer = document.createElement('div');
  layer.className = 'celebrate';
  layer.innerHTML = `${pieces}<div class="celebrate-baozi"><div class="celebrate-bubble">吱吱～清單全部完成了！🎉</div><img src="art/avatar.png" alt=""></div>`;
  layer.addEventListener('click', () => layer.remove());
  document.body.appendChild(layer);
  navigator.vibrate?.(80);
  setTimeout(() => layer.remove(), 2600);
}

// 記事本輸入框：記住游標、點 □ 打勾、清單行按 Enter 自動接 □
['select', 'keyup', 'click', 'input', 'focus'].forEach(type => document.addEventListener(type, e => {
  if (e.target && e.target.id === 'note-input') rememberNoteSel(e.target);
}, true));

// 點工具列按鈕時不要讓輸入框失去焦點（游標位置才不會跑掉、手機鍵盤也不會一收一放）
['mousedown', 'pointerdown'].forEach(type => document.addEventListener(type, e => {
  if (e.target.closest?.('.note-tool') && document.activeElement?.id === 'note-input') e.preventDefault();
}));

document.addEventListener('click', e => {
  const el = e.target;
  if (!el || el.id !== 'note-input' || el.selectionStart !== el.selectionEnd) return;
  const pos = el.selectionStart;
  const [ls, le] = lineBounds(el.value, pos);
  const m = el.value.slice(ls, le).match(NOTE_BOX_RE);
  if (!m) return;
  const boxAt = ls + m[1].length;
  if (pos < ls || pos > ls + m[0].length) return;   // 點在縮排、方框或方框後的空格都算
  const next = m[2] === NOTE_BOX_DONE ? NOTE_BOX_OPEN : NOTE_BOX_DONE;
  // 打勾就好，收起鍵盤（她是來打勾的，不是要打字）
  applyNoteEdit(el, el.value.slice(0, boxAt) + next + el.value.slice(boxAt + 1), le, { focus: false });
  el.blur();
});

document.addEventListener('input', e => {
  const el = e.target;
  if (!el || el.id !== 'note-input') return;
  if (e.isComposing) { updateNoteProgress(); return; }   // 注音組字中不動
  const isBreak = e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph' ||
    (e.inputType === 'insertText' && e.data === '\n');
  if (isBreak && el.selectionStart === el.selectionEnd) {
    const pos = el.selectionStart;
    const prevEnd = pos - 1;
    if (el.value[prevEnd] === '\n') {
      const prevStart = el.value.lastIndexOf('\n', prevEnd - 1) + 1;
      const prevLine = el.value.slice(prevStart, prevEnd);
      const m = prevLine.match(NOTE_BOX_RE);
      if (m) {
        if (!prevLine.slice(m[0].length).trim()) {
          // 空的清單行按 Enter：拿掉方框，結束清單
          el.value = el.value.slice(0, prevStart) + el.value.slice(pos);
          el.setSelectionRange(prevStart, prevStart);
        } else {
          const lead = m[1] + NOTE_BOX_OPEN + ' ';
          el.value = el.value.slice(0, pos) + lead + el.value.slice(pos);
          el.setSelectionRange(pos + lead.length, pos + lead.length);
        }
        rememberNoteSel(el);
      }
    }
  }
  updateNoteProgress();
});

changes['no-contact-days'] = el => {
  state.settings['沒聯絡提醒天數'] = parseInt(el.value, 10);
  save();
  render();
};

// 選了開始時間、結束還沒選（或比開始早）時，結束自動帶開始後 30 分鐘（跟電腦版一樣）
changes['time-start'] = el => {
  const end = $(`#${el.dataset.prefix}-end`);
  const i = TIME_CHOICES.indexOf(el.value);
  if (i >= 0 && (!end.value || end.value < el.value)) end.value = TIME_CHOICES[Math.min(i + 2, TIME_CHOICES.length - 1)];
};

document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]');
  if (el && changes[el.dataset.change]) changes[el.dataset.change](el, e);
});

document.addEventListener('input', e => {
  if (e.target.id === 'output') { ui.output = e.target.value; syncBubble(); }
});

document.addEventListener('keydown', e => {
  const el = e.target.closest?.('[data-enter]');
  if (el && e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    actions[el.dataset.enter]?.(el, e);
  }
});

// ───────────────────────── 回覆選項拖曳排序 ─────────────────────────
// 按住卡片上的 ☰ 把手拖，卡片跟著手指在清單裡移動，放開才真的改順序並存檔（跟電腦版一樣）。
// 只有把手能拖（touch-action:none 只設在把手上），卡片其他地方照常捲動、點按鈕
let optionDrag = null;

function moveOption(company, from, to) {
  const options = company['選項'];
  const genOption = ui.genIndex !== null ? options[ui.genIndex] : null;
  const [moved] = options.splice(from, 1);
  options.splice(to, 0, moved);
  // 產生文字頁選著的選項跟著換位置，不然會變成選到別的
  if (genOption) ui.genIndex = options.indexOf(genOption);
  company['修改標記'] = newMark('調整選項順序');
  save();
  render();
}

document.addEventListener('pointerdown', e => {
  const handle = e.target.closest?.('.drag-handle');
  if (!handle) return;
  e.preventDefault();
  // 上一次拖曳如果沒收到放開（被系統打斷），這裡先清掉，不然之後都拖不動
  optionDrag?.card.classList.remove('dragging');
  const card = handle.closest('.option-card');
  card.classList.add('dragging');
  // 公司在按下去的時候就記住，放開時才不會改到別間
  optionDrag = { card, from: +handle.dataset.dragIndex, pointerId: e.pointerId, company: selectedCompany() };
});

document.addEventListener('pointermove', e => {
  if (!optionDrag || e.pointerId !== optionDrag.pointerId) return;
  e.preventDefault();
  const { card } = optionDrag;
  const list = card.parentElement;
  // 插到「中線在手指下方」的第一張卡片前面；都沒有就放最後
  const before = [...list.querySelectorAll('.option-card:not(.dragging)')]
    .find(c => { const r = c.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
  if (before) {
    if (card.nextElementSibling !== before) list.insertBefore(card, before);
  } else if (list.lastElementChild !== card) {
    list.appendChild(card);
  }
  // 拖到畫面上下緣自動捲動，選項多的時候才拖得到最上面或最下面
  if (e.clientY < 90) window.scrollBy(0, -12);
  else if (e.clientY > window.innerHeight - 150) window.scrollBy(0, 12);
});

function endOptionDrag(e) {
  if (!optionDrag || e.pointerId !== optionDrag.pointerId) return;
  const { card, from, company } = optionDrag;
  optionDrag = null;
  card.classList.remove('dragging');
  const to = [...card.parentElement.querySelectorAll('.option-card')].indexOf(card);
  // 被系統中斷（來電、切 App）或放回原位就不改，重畫回原本的順序
  if (e.type === 'pointercancel' || to === from || !company?.['選項']?.[from]) { render(); return; }
  moveOption(company, from, to);
}
document.addEventListener('pointerup', endOptionDrag);
document.addEventListener('pointercancel', endOptionDrag);

// ───────────────────────── 繪製 ─────────────────────────
const TAB_SUBTITLES = {
  overview: '所有公司一次看 🏠',
  todo: '今天也辛苦了～焙子陪你 🐹',
  calendar: '這個月有什麼事 📆',
  history: '以前做過的事 📜',
  progress: '看看每間公司的進度 📊',
  note: '想到什麼就記下來 📝',
  generate: '挑一間公司開始吧 💌',
  manage: '公司與回覆選項 ⚙️',
};

function readNameInput() {
  const input = $('#name-input');
  const name = input.value.trim().slice(0, 12);
  if (!name) { toast('請輸入你的暱稱'); input.focus(); }
  return name;
}

// 用連線碼連上雲端；成功就記下連線碼、暱稱（agreed 有給就一起記同意紀錄），回傳 true
async function connectWithKey(key, name, button, agreed = sync.agreed) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = '連線中…';
  try {
    const result = await cloudRequest(undefined, key);
    sync = { key, rev: 0, pending: false, offlineEdits: false, sent: [], name, agreed };
    ui.setup = false;
    if (result.data) applyRemote(result);
    else { saveLocal(); render(); }
    maybeShowReminder();
    return true;
  } catch (e) {
    button.disabled = false;
    button.textContent = label;
    toast(e.message === 'unauthorized' ? '連線碼不對，請再確認一次' : '連不上雲端，請檢查網路', 3000);
    return false;
  }
}

function nowText() {
  const d = new Date();
  return `${isoDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ───────────────────────── 第一次開啟：介紹＋免責聲明＋暱稱 ─────────────────────────
// 文字跟電腦版 bookkeeping_reply_helper.py 的 WELCOME_INTRO／DISCLAIMER_TEXT／AGREE_ITEMS 一模一樣，改的時候兩邊一起改。
// 聲明內容有大改時把版本號加 1，所有裝置都會再看到一次、重新同意。
const DISCLAIMER_VERSION = 1;
const WELCOME_INTRO = [
  ['每日待辦', '記下今天要做的事，開機時提醒你'],
  ['行事曆', '待辦和各公司的截止日期排在月曆上，過完的日子會蓋上焙子印章'],
  ['客戶進度', '每間公司每個月的待辦、截止日期、催件紀錄'],
  ['記事本', '想到什麼就隨手記下來，手機電腦都看得到'],
  ['產生文字', '一鍵產生要傳給客戶的 LINE 訊息'],
  ['手機、電腦自動同步', '在哪邊改，另一邊都會更新，誰改的也看得到'],
];
const DISCLAIMER_TEXT = `一、本程式的性質
本程式「小助手阿焙焙」是協助整理記帳事務工作的輔助工具，所產生的訊息內容、待辦提醒及截止日期，僅供使用者參考，不構成會計、稅務或法律上的專業意見。

二、使用者的確認責任
稅務申報期限、應備文件及金額等資訊，請以財政部、國稅局等主管機關公告及委任合約為準。使用者在傳送訊息給客戶或辦理申報前，應自行確認內容正確。

三、資料的儲存與同步
為了在手機與電腦之間同步，資料會存放在使用者裝置上，以及本程式建置者設定的 Google 雲端硬碟中。連線碼等同於雲端資料的鑰匙，請勿提供給他人。

四、個人資料保護
程式中記錄的客戶資料可能包含個人資料。使用者應依《個人資料保護法》，在執行業務的必要範圍內蒐集、處理及利用這些資料，並妥善保管使用中的裝置。

五、責任限制
本程式以「現況」提供。因網路中斷、裝置故障、操作錯誤或其他不可預期的原因，造成資料遺失、提醒未送出、內容錯誤或延誤，本程式建置者不負損害賠償責任。建議定期使用「匯出資料」功能備份。

六、條款更新
本聲明更新時，程式會再次請你閱讀並同意。`;
const AGREE_ITEMS = [
  '我了解本程式是輔助工具，產生的訊息、提醒與截止日期需要自己再確認',
  '我了解資料會存放在裝置與雲端以便同步，並會妥善保管連線碼',
  '我會依《個人資料保護法》妥善使用客戶資料',
  '我已閱讀並同意上述使用須知與免責聲明',
];

// 字型授權說明（電腦版 FONT_NOTICE 一樣）
const FONT_NOTICE = '本程式使用的字型「jf open 粉圓」由 justfont 以 SIL Open Font License 1.1 授權釋出，其中的漢字部分衍生自 MOTOYA 的 Kosugi Maru（Apache License 2.0），英數字部分衍生自 Varela Round（SIL OFL 1.1）。完整授權條款如下。';

// ───────────────────────── 使用教學＋聯絡客服 ─────────────────────────
// 內容跟電腦版 bookkeeping_reply_helper.py 的 TUTORIAL_SECTIONS／SUPPORT_* 一模一樣，改的時候兩邊一起改
const SUPPORT_NAME = '喨喨';
const SUPPORT_LINE_ID = 'jim911222';   // 改了的話，電腦版資料夾 art/make_baozi_art.py 的 QR Code 也要重做
const TUTORIAL_SECTIONS = [
  ['🏠', '總覽', [
    '一次看所有公司：本月待辦做到哪、最近的截止日期、多久沒聯絡',
    '上面三格是摘要，點一下就只顯示那一類的公司，也可以用下面的篩選按鈕',
    '點公司卡片，會直接跳到那間公司的「客戶進度」',
  ], ['最急的排最前面：逾期或快到期 → 很久沒聯絡 → 本月還沒做完', '「超過幾天沒聯絡就提醒」可以自己選，手機和電腦會用同一個設定',
    '最上面的「焙子月報」是這個月的成績單；每個月第一次打開，焙子也會送上上個月的']],
  ['📅', '每日待辦', [
    '選日期、輸入要做的事，按「新增」（電腦可以直接按 Enter）',
    '做完就勾選，會劃掉；過了日期還沒做的會變成紅色',
    '不要的按「刪除」（手機要連按兩次，避免按錯）',
  ], ['電腦版可以勾「開機自動跳出今日提醒」，每天開機就會提醒今天要做的事']],
  ['📆', '行事曆', [
    '待辦和各公司的截止日期都排在月曆上',
    '點某一天，就能看到那天所有的事，也可以直接在那天新增待辦',
    '按「◀ ▶」換月份，按「回到今天」跳回這個月',
  ], ['過完的日子會蓋上焙子印章；紅字代表已經逾期，或截止日期 3 天內到期',
    '電腦版有獨立的「桌面行事曆」視窗，開機會自動出現，不想要可以在行事曆分頁取消勾選']],
  ['📊', '客戶進度', [
    '先選一間公司（電腦在左邊清單，手機點最上面的公司名稱）',
    '本月待辦：每個月固定要做的事，按「管理項目」設定，做完就勾',
    '截止日期：選日期、輸入標題、按「新增」，完成就勾',
    '催件紀錄：聯絡過客戶就記一筆，會自動記下時間',
  ], []],
  ['📝', '記事本', [
    '一本全部共用的記事本，想到什麼就隨手記，不用先選公司；離開輸入框就會自動存',
    '上面的小工具：🕐 插入現在時間、📅 跳到今天的小節（沒有就新增一個）',
    '☑ 清單：把這行變成 □ 清單，點一下 □ 就打勾；清單那行按 Enter 會自動接下一個 □',
    '➕ 變待辦：游標放在某一行再按，就能把它加進每日待辦',
    '🕘 還原：焙子會自動留舊版本，不小心刪掉可以救回來',
  ], ['清單全部勾完，焙子會出來撒彩帶慶祝',
    '以前每間公司分開的記事，已經自動合併進來，前面會標公司名稱']],
  ['✨', '焙子一句話', [
    '在視窗最下面的輸入列打一句話按 Enter，或在任何程式裡按 Ctrl+Alt+B 叫焙子',
    '例如「週五下午兩點催希爾發票」「茂盛 15號前要交扣繳憑單」「已傳 LINE 給瑞彤，客戶說下週給」',
    '焙子會判斷是待辦、截止日期、催件紀錄還是記事，放進去前會先給你看，猜錯點上面的按鈕換就好',
    '放進去後 5 秒內可以按「復原」',
  ], ['Windows 按 Win+H 可以用講的', '手機右下角的 ✨ 也一樣，可以按鍵盤上的麥克風用講的']],
  ['✏️', '產生文字', [
    '選公司，再選一個回覆選項',
    '可勾選清單：勾要跟客戶要的項目；取件提醒：選取件日期；問候語也可以換',
    '內容可以自己再改，按「複製」後貼到 LINE 傳給客戶',
  ], ['傳出去之前，記得再確認一次內容和日期']],
  ['⚙️', '公司與選項管理', [
    '新增、編輯、刪除公司（編號、名稱、取件地址）',
    '每間公司有自己的回覆選項，分三種：固定文字、可勾選清單、取件提醒',
    '可勾選清單開頭的那句話是所有公司共用的，在「開頭本文」修改',
  ], ['選項只屬於那一間公司，好幾間都要用的話，每間各加一次']],
  ['☁️', '手機和電腦同步', [
    '在哪一邊改，另一邊大約 20 秒內就會更新；切回程式時也會馬上更新',
    '改過的地方會出現修改標記，例如「喨喨・3 小時前新增」，對方勾「已看過」標記就會消失',
    '公司名字旁邊的紅點，代表裡面有對方改過、你還沒看過的東西',
  ], ['手機和電腦請用同一個暱稱，才會被當成同一個人',
    '沒網路時改的東西會先存在裝置上，連上網路後會自動上傳',
    '兩邊剛好同時改到時，會提示你「再操作一次」']],
];

function openTutorialSheet() {
  const sections = TUTORIAL_SECTIONS.map(([icon, title, steps, tips]) => `
    <section class="tutorial-card">
      <h3>${icon} ${title}</h3>
      <ol>${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${tips.map(t => `<p class="tutorial-tip">💡 ${esc(t)}</p>`).join('')}
    </section>`).join('');
  openSheet({
    title: '📖 使用教學',
    tall: true,
    footer: '<button class="btn" data-action="open-support">💬 聯絡客服</button><button class="btn primary" data-sheet-cancel>關閉</button>',
    body: sections,
    onMount(overlay) {
      overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
    },
  });
}

function openSupportSheet() {
  openSheet({
    title: '💬 聯絡客服',
    tall: true,
    footer: '<button class="btn primary" data-sheet-cancel>關閉</button>',
    body: `
      <div class="support">
        <p>使用上遇到問題，歡迎用 LINE 聯絡～</p>
        <p class="support-name">客服：${esc(SUPPORT_NAME)}</p>
        <p class="support-id">LINE ID：${esc(SUPPORT_LINE_ID)}</p>
        <a class="btn primary block" href="https://line.me/ti/p/~${encodeURIComponent(SUPPORT_LINE_ID)}" target="_blank" rel="noopener">💚 開啟 LINE 加好友</a>
        <button class="btn block" style="margin-top:8px" data-action="copy-line-id">📋 複製 LINE ID</button>
        <img class="support-qr" src="art/line_qr.png" alt="LINE 加好友 QR Code">
        <p class="hint">用電腦或別支手機開這個畫面時，可以用 LINE 掃描 QR Code 加好友</p>
        <p class="hint">聯絡時可以說明：在哪個畫面、做了什麼、出現什麼訊息，有截圖會更快找到問題喔！</p>
      </div>`,
    onMount(overlay) {
      overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
    },
  });
}

function hasAgreed() { return !!(sync.agreed && sync.agreed.version >= DISCLAIMER_VERSION); }

function renderWelcome() {
  const step = ui.welcomeStep;
  const pills = ['歡迎', '使用須知', '設定暱稱']
    .map((t, i) => `<span class="step-pill${i + 1 === step ? ' current' : ''}">${i + 1} ${t}</span>`).join('<span class="step-line">─</span>');
  let body = '';
  if (step === 1) {
    body = `
      <section class="card welcome-card">
        <img class="welcome-avatar" src="art/avatar.png" alt="">
        <h2 class="welcome-title">嗨～我是小助手阿焙焙</h2>
        <p class="welcome-lead">我會陪你處理記帳事務所的日常工作：</p>
        <ul class="welcome-list">${WELCOME_INTRO.map(([t, d]) => `<li><b>${t}</b>${d}</li>`).join('')}</ul>
      </section>
      <button class="btn primary block" data-action="welcome-go" data-step="2">下一步</button>`;
  } else if (step === 2) {
    const all = ui.agreeChecks.every(Boolean);
    body = `
      <section class="card">
        <h2 class="card-title">📜 使用須知與免責聲明</h2>
        <div class="disclaimer scroll">${esc(DISCLAIMER_TEXT)}</div>
        <div class="agree-list">${AGREE_ITEMS.map((t, i) => checkHtml({
          checked: ui.agreeChecks[i], change: 'agree-item', data: { index: i }, label: esc(t),
        })).join('')}</div>
      </section>
      <button class="btn primary block" data-action="welcome-go" data-step="3"${all ? '' : ' disabled'}>我同意，下一步</button>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn" data-action="welcome-go" data-step="1">上一步</button>
        <button class="btn ghost" data-action="welcome-decline">不同意</button>
      </div>`;
  } else {
    body = `
      <section class="card">
        <h2 class="card-title">👤 設定你的暱稱</h2>
        ${nameFieldHtml('welcome-finish')}
        ${sync.key ? '' : `
          <label class="field-label" for="key-input" style="margin-top:14px">連線碼</label>
          <input id="key-input" class="input" placeholder="貼上連線碼" autocomplete="off" autocapitalize="off" spellcheck="false">
          <p class="hint" style="margin:6px 0 0">貼上之後，手機就會跟電腦版的資料連在一起。只要輸入一次，之後會記在這支手機裡。</p>`}
      </section>
      <p class="hint" style="margin:0 4px 12px">之後點右上角的「📖 教學・客服」，可以看教學或聯絡客服。</p>
      <button class="btn primary block" data-action="welcome-finish">開始使用</button>
      <button class="btn block" style="margin-top:8px" data-action="welcome-go" data-step="2">上一步</button>`;
  }
  return `<div class="step-pills">${pills}</div>${body}`;
}

function nameFieldHtml(enter) {
  return `
      <label class="field-label" for="name-input">你的暱稱</label>
      <input id="name-input" class="input" placeholder="例如：小美" value="${esc(sync.name)}" maxlength="12" data-enter="${enter}">
      <p class="hint" style="margin:6px 0 0">改東西時會標記是誰改的，讓對方知道。你的手機和電腦用同一個暱稱就好～</p>`;
}

function renderSetup() {
  if (sync.key && !ui.setup) {
    return `
    <section class="card">
      <h2 class="card-title">👤 設定你的暱稱</h2>
      ${nameFieldHtml('save-name')}
      <button class="btn primary block" style="margin-top:12px" data-action="save-name">儲存</button>
      ${sync.name ? '<button class="btn ghost block" style="margin-top:8px" data-action="cancel-setup">取消</button>' : ''}
    </section>`;
  }
  return `
    <section class="card">
      <h2 class="card-title">🔑 第一次使用</h2>
      <p style="margin:0 0 12px">請貼上連線碼，手機就會跟電腦版的資料連在一起。連線碼只要輸入一次，之後會記在這支手機裡。</p>
      <input id="key-input" class="input" placeholder="貼上連線碼" autocomplete="off" autocapitalize="off" spellcheck="false">
      ${nameFieldHtml('connect')}
      <button class="btn primary block" style="margin-top:12px" data-action="connect">連線</button>
      ${sync.key ? '<button class="btn ghost block" style="margin-top:8px" data-action="cancel-setup">取消</button>' : ''}
    </section>`;
}

// ───────────────────────── ✨ 焙子一句話 ─────────────────────────
// 右下角 ✨：打（或用鍵盤麥克風講）一句話，焙子判斷是待辦／截止日期／催件紀錄／記事，
// 跳出預覽卡讓她確認或改，按「對！放進去」才寫進去，幾秒內可以按「復原」。
// 判斷規則在 quickadd.js（跟電腦版 quick_add.py 一樣）。
const QA_TYPES = [
  ['todo', '📅', '待辦'], ['deadline', '⏰', '截止'], ['log', '💬', '催件'], ['note', '📝', '記事'],
];
let qa = null;   // 預覽卡目前的內容 { text, type, company, date, start, end, content, follow, followOn, hints, candidates }

function openQuickAdd(prefill = '') {
  document.querySelector('.toast-undo')?.remove();
  openSheet({
    title: '✨ 跟焙子說一句話',
    body: `
      <textarea id="qa-input" class="textarea" style="min-height:90px" placeholder="例如：週五下午兩點催希爾發票&#10;　　　茂盛 15號前要交扣繳憑單&#10;　　　已傳 LINE 給瑞彤，客戶說下週給">${esc(prefill)}</textarea>
      <p class="hint" style="margin:8px 2px 0">🎤 按鍵盤上的麥克風就可以用講的。焙子會幫你分到對的地方，放進去前會先給你看。</p>`,
    footer: '<button class="btn ghost" data-sheet-cancel>取消</button><button class="btn primary" id="qa-go">交給焙子 ✨</button>',
    onMount(overlay) {
      const input = overlay.querySelector('#qa-input');
      overlay.querySelector('[data-sheet-cancel]').addEventListener('click', closeSheet);
      const go = () => {
        const text = input.value.trim();
        if (!text) { toast('先說一句話給焙子聽～'); input.focus(); return; }
        let result;
        try {
          result = parseQuickAdd(text, state.companies, new Date());
        } catch (e) {
          toast('這支手機的瀏覽器太舊，焙子聽不懂 😢 請更新系統', 3200);
          return;
        }
        qa = { text, ...result, followOn: !!result.follow };
        openQuickAddCard();
      };
      overlay.querySelector('#qa-go').addEventListener('click', go);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); }
      });
      setTimeout(() => input.focus(), 50);
    },
  });
}

function qaCompanyOptions() {
  const first = qa.candidates.map(id => findCompany(id)).filter(Boolean);
  const others = state.companies.filter(c => !qa.candidates.includes(c.id));
  const opt = c => `<option value="${esc(c.id)}"${c.id === qa.company ? ' selected' : ''}>${esc(companyLabel(c))}</option>`;
  return `<option value="">${qa.type === 'todo' || qa.type === 'note' ? '（不指定公司）' : '（請選一間公司）'}</option>` +
    (first.length ? `<optgroup label="句子裡提到的">${first.map(opt).join('')}</optgroup>` : '') +
    `<optgroup label="全部公司">${others.map(opt).join('')}</optgroup>`;
}

function openQuickAddCard() {
  const where = {
    todo: '每日待辦', deadline: `${qa.company ? esc(findCompany(qa.company)?.['名稱'] || '') + ' 的' : ''}截止日期`,
    log: `${qa.company ? esc(findCompany(qa.company)?.['名稱'] || '') + ' 的' : ''}催件紀錄`, note: '記事本（今天的小節）',
  }[qa.type];
  const pills = QA_TYPES.map(([type, icon, label]) =>
    `<button class="qa-pill${type === qa.type ? ' active' : ''}" data-qa-type="${type}">${icon} ${label}</button>`).join('');
  const showDate = qa.type === 'todo' || qa.type === 'deadline';
  const hints = qa.hints.length ? `<p class="qa-hints">💡 ${qa.hints.map(esc).join('　')}</p>` : '';
  const follow = qa.type === 'log' && qa.follow ? `
    <label class="qa-follow"><input type="checkbox" id="qa-follow"${qa.followOn ? ' checked' : ''}>
      <span>順便建一個追蹤待辦：<b>${esc(qa.follow.date.slice(5).replace('-', '/'))}</b>（${esc(weekdayOfIso(qa.follow.date))}）「${esc(qa.follow.content)}」</span></label>` : '';
  openSheet({
    title: '✨ 焙子這樣理解，對嗎？',
    tall: true,
    body: `
      <p class="qa-said">你說：「${esc(qa.text)}」</p>
      <div class="qa-pills">${pills}</div>
      <p class="qa-where">👉 會放到：<b>${where}</b></p>
      ${hints}
      <label class="field-label" for="qa-company">公司</label>
      <select id="qa-company" class="input">${qaCompanyOptions()}</select>
      ${showDate ? `<label class="field-label" for="qa-date">日期</label>
        <input id="qa-date" class="input" type="date" value="${esc(qa.date || '')}">
        <label class="field-label">時間（可不填）</label>${timeRangeHtml('qa', qa.start || '', qa.end || '')}` : ''}
      <label class="field-label" for="qa-content">${qa.type === 'deadline' ? '截止日期的標題' : '內容'}</label>
      <input id="qa-content" class="input" value="${esc(qa.content)}">
      ${follow}`,
    footer: '<button class="btn ghost" id="qa-back">重說一次</button><button class="btn primary" id="qa-save">對！放進去</button>',
    onMount(overlay) {
      overlay.querySelectorAll('[data-qa-type]').forEach(btn => btn.addEventListener('click', () => {
        readQuickAddCard();
        qa.type = btn.dataset.qaType;
        if ((qa.type === 'todo' || qa.type === 'deadline') && !qa.date) qa.date = todayIso();
        openQuickAddCard();
      }));
      overlay.querySelector('#qa-company').addEventListener('change', () => { readQuickAddCard(); openQuickAddCard(); });
      overlay.querySelector('#qa-back').addEventListener('click', () => openQuickAdd(qa.text));
      overlay.querySelector('#qa-save').addEventListener('click', () => { if (readQuickAddCard(true) && saveQuickAdd()) closeSheet(); });
    },
  });
}

function weekdayOfIso(dateIso) {
  const d = parseIso(dateIso);
  return d ? `週${WEEKDAY_CHARS[d.getDay()]}` : '';
}

// 把預覽卡上她改過的值讀回 qa；check：要存檔了，順便檢查有沒有缺東西
function readQuickAddCard(check = false) {
  const company = $('#qa-company');
  if (company) qa.company = company.value || null;
  const date = $('#qa-date');
  if (date) qa.date = date.value;
  if ($('#qa-start')) {
    const time = check ? readTimeRange('qa') : { '開始時間': $('#qa-start').value, '結束時間': $('#qa-end').value };
    if (!time) return false;
    qa.start = time['開始時間'] || '';
    qa.end = time['結束時間'] || '';
  }
  const content = $('#qa-content');
  if (content) qa.content = content.value.trim();
  const follow = $('#qa-follow');
  if (follow) qa.followOn = follow.checked;
  if (!check) return true;
  if (!qa.content) { toast('內容不能空白喔'); return false; }
  if ((qa.type === 'deadline' || qa.type === 'log') && !qa.company) { toast('截止日期和催件紀錄要選一間公司'); return false; }
  if ((qa.type === 'todo' || qa.type === 'deadline') && !parseIso(qa.date)) { toast('請選日期'); return false; }
  return true;
}

function saveQuickAdd() {
  // 復原只撤銷這次放進去的東西（用 id 找），不會把這幾秒內其他地方、另一台的修改一起換掉
  const undo = { todos: [], company: qa.company, deadline: null, log: null, note: null };
  const company = qa.company ? findCompany(qa.company) : null;
  const time = qa.start ? { '開始時間': qa.start, '結束時間': qa.end } : {};
  let where = '';
  if (qa.type === 'todo') {
    state.todos.push({ id: uid(), '日期': qa.date, '內容': qa.content, ...time, '完成': false, '修改標記': newMark('新增') });
    undo.todos.push(state.todos.at(-1).id);
    where = `${qa.date.slice(5).replace('-', '/')} 的每日待辦`;
  } else if (qa.type === 'deadline') {
    (company['截止日期'] = company['截止日期'] || []).push({ id: uid(), '標題': qa.content, '日期': qa.date, ...time, '完成': false, '修改標記': newMark('新增') });
    undo.deadline = company['截止日期'].at(-1).id;
    where = `${company['名稱']} 的截止日期`;
  } else if (qa.type === 'log') {
    (company['催件紀錄'] = company['催件紀錄'] || []).unshift({ id: uid(), '時間': nowText(), '內容': qa.content, '修改標記': newMark('新增') });
    undo.log = company['催件紀錄'][0].id;
    where = `${company['名稱']} 的催件紀錄`;
    if (qa.follow && qa.followOn) {
      state.todos.push({ id: uid(), '日期': qa.follow.date, '內容': qa.follow.content, '完成': false, '修改標記': newMark('新增') });
      undo.todos.push(state.todos.at(-1).id);
      where += '＋追蹤待辦';
    }
  } else {
    const previous = sharedNoteText();
    const [withToday, caret] = noteAddToday(previous, new Date());
    const now = new Date();
    const line = `${pad(now.getHours())}:${pad(now.getMinutes())} ${company && !qa.content.includes(company['名稱']) ? company['名稱'] + '：' : ''}${qa.content}`;
    const lineStart = withToday.lastIndexOf('\n', caret - 1) + 1;
    const insert = withToday.slice(lineStart, caret).trim() ? `\n${line}` : line;
    const next = withToday.slice(0, caret) + insert + withToday.slice(caret);
    noteTakeSnapshot(previous, next);
    state.settings['記事本'] = next;
    state.settings['記事本標記'] = newMark();
    undo.note = { previous, next, insert };
    where = '記事本';
  }
  save();
  render();
  toastUndo(`✨ 放到 ${where} 囉～吱吱`, () => {
    if (undo.todos.length) state.todos = state.todos.filter(t => !undo.todos.includes(t.id));
    const c = undo.company ? findCompany(undo.company) : null;
    if (c && undo.deadline) c['截止日期'] = (c['截止日期'] || []).filter(d => d.id !== undo.deadline);
    if (c && undo.log) c['催件紀錄'] = (c['催件紀錄'] || []).filter(l => l.id !== undo.log);
    if (undo.note) {
      // 記事本沒被別人動過就整個換回去；動過了就只拿掉焙子加的那一行
      const current = state.settings['記事本'] || '';
      state.settings['記事本'] = current === undo.note.next ? undo.note.previous : current.replace(undo.note.insert, '');
    }
    save();
    render();
    toast('復原了～');
  });
  return true;
}

// 下方跳一條「已放到…」＋「復原」按鈕，5 秒後消失
function toastUndo(text, onUndo) {
  document.querySelector('.toast-undo')?.remove();
  const bar = document.createElement('div');
  bar.className = 'toast-undo';
  bar.innerHTML = `<span>${esc(text)}</span><button>復原</button>`;
  bar.querySelector('button').addEventListener('click', () => { bar.remove(); onUndo(); });
  document.body.appendChild(bar);
  setTimeout(() => bar.remove(), 5000);
}

actions['quick-add'] = () => openQuickAdd();

// ───────────────────────── 📊 焙子月報（成績單）─────────────────────────
// 每個月第一次打開，焙子送上「上個月」的成績單；總覽最上面的按鈕隨時看這個月到今天為止的。
// 數字從現有資料算（monthreport.js，跟電腦版 month_report.py 一樣），不另外存資料。
// 圓環填滿、數字往上跳、蓋稱號印章、評語一個字一個字打出來，成績好就撒彩帶。
const REPORT_SEEN_KEY = 'bookkeeping-report-seen';   // 這支手機看過哪個月的成績單（每支裝置自己的）
let reportTimers = [];

function currentMonthKeyJs() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }

function openReportCard(monthKey = currentMonthKeyJs()) {
  reportTimers.forEach(clearTimeout);
  reportTimers = [];
  document.querySelector('.report-overlay')?.remove();
  const today = new Date();
  const report = monthReport(state.companies, state.todos, monthKey, today);
  const previous = monthReport(state.companies, state.todos, shiftMonthKey(monthKey, -1), today);
  const comment = reportComment(report, previous);
  const [y, m] = monthKey.split('-').map(Number);
  const isNow = monthKey === currentMonthKeyJs();
  const busiest = report.busiest ? `${+report.busiest.date.slice(5, 7)}/${+report.busiest.date.slice(8)}` : '—';
  const tiles = [
    ['✅', '做完的事', report.total, '件'],
    ['⏰', '截止日期完成', report.deadlines_done, '件'],
    ['🏢', '照顧的公司', report.companies, '間'],
    ['📅', '最忙的一天', busiest, report.busiest ? `${report.busiest.count} 件` : ''],
  ];
  const ring = report.rate === null ? 0 : report.rate;
  const C = 2 * Math.PI * 52;
  const overlay = document.createElement('div');
  overlay.className = 'report-overlay';
  overlay.innerHTML = `
    <div class="report-card" role="dialog" aria-label="焙子月報">
      <div class="report-head">
        <img src="art/avatar.png" alt="">
        <div><div class="report-kicker">焙子月報</div><div class="report-month">${y} 年 ${m} 月${isNow ? '<small>（到今天為止）</small>' : ''}</div></div>
      </div>
      <div class="report-ring">
        <svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="52"/><circle class="fg" cx="60" cy="60" r="52"
          stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg>
        <div class="report-ring-text"><b data-count="${report.rate === null ? '' : ring}">${report.rate === null ? '—' : '0'}</b><span>${report.rate === null ? '這個月還沒有到期的事' : '% 完成率'}</span></div>
      </div>
      <div class="report-tiles">${tiles.map(([icon, label, value, unit], i) => `
        <div class="report-tile" style="animation-delay:${0.5 + i * 0.15}s">
          <span class="rt-label">${icon} ${label}</span>
          <span class="rt-value"><b ${typeof value === 'number' ? `data-count="${value}"` : ''}>${typeof value === 'number' ? 0 : esc(value)}</b><small>${esc(unit)}</small></span>
        </div>`).join('')}</div>
      <div class="report-stamp ${report.title.key}"><span>${report.title.emoji}</span>${esc(report.title.name)}</div>
      <p class="report-comment"></p>
      <div class="report-nav">
        <button class="btn ghost small" data-report-shift="-1">◀ 上個月</button>
        <button class="btn primary small" data-report-close>好～</button>
        <button class="btn ghost small" data-report-shift="1"${isNow ? ' disabled' : ''}>下個月 ▶</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', e => {
    if (e.target === overlay || e.target.closest('[data-report-close]')) {
      reportTimers.forEach(clearTimeout);
      overlay.remove();
    }
    const shift = e.target.closest('[data-report-shift]');
    if (shift && !shift.disabled) openReportCard(shiftMonthKey(monthKey, +shift.dataset.reportShift));
  });

  // 圓環：下一個畫格才改 dashoffset，CSS transition 才會動
  requestAnimationFrame(() => requestAnimationFrame(() => {
    overlay.querySelector('.fg').style.strokeDashoffset = C * (1 - ring / 100);
  }));
  // 數字從 0 往上跳
  overlay.querySelectorAll('[data-count]').forEach((el, i) => {
    const target = +el.dataset.count;
    if (el.dataset.count === '') return;
    const start = performance.now() + (i === 0 ? 0 : 500 + (i - 1) * 150);
    const step = now => {
      const p = Math.min(1, Math.max(0, (now - start) / 1000));
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1 && overlay.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  // 蓋印章
  reportTimers.push(setTimeout(() => {
    overlay.querySelector('.report-stamp').classList.add('show');
    overlay.querySelector('.report-card').classList.add('thud');
    navigator.vibrate?.(40);
  }, 1700));
  // 評語一個字一個字打出來
  const box = overlay.querySelector('.report-comment');
  [...comment].forEach((ch, i) => reportTimers.push(setTimeout(() => { box.textContent += ch; }, 2200 + i * 45)));
  // 成績好撒彩帶
  if (report.title.key === 'master' || report.title.key === 'star') {
    reportTimers.push(setTimeout(() => {
      const colors = ['#FF93B3', '#7FCBEE', '#7FDDB8', '#B9A6FF', '#FFD36E', '#FF8B92'];
      const layer = document.createElement('div');
      layer.className = 'report-confetti';
      layer.innerHTML = Array.from({ length: 50 }, () => {
        const size = 6 + Math.random() * 7;
        return `<i style="left:${Math.random() * 100}%;width:${size}px;height:${size * (0.5 + Math.random() * 0.7)}px;` +
          `background:${colors[Math.floor(Math.random() * colors.length)]};border-radius:${Math.random() < 0.5 ? '50%' : '2px'};` +
          `animation-delay:${(Math.random() * 0.5).toFixed(2)}s;animation-duration:${(1.6 + Math.random()).toFixed(2)}s;--sway:${Math.round(Math.random() * 80 - 40)}px"></i>`;
      }).join('');
      overlay.appendChild(layer);
      reportTimers.push(setTimeout(() => layer.remove(), 3200));
    }, 1800));
  }
}

// 每個月第一次打開：上個月有做事就送上上個月的成績單（今日提醒開著的話等它關掉再跳）
function maybeShowMonthReport(tries = 0) {
  if (!sync.key || !sync.name || !hasAgreed()) return;
  const last = shiftMonthKey(currentMonthKeyJs(), -1);
  let seen = '';
  try { seen = localStorage.getItem(REPORT_SEEN_KEY) || ''; } catch (e) { /* 存不了就每次都看 */ }
  if (seen >= last) return;
  if ($('#sheet-root').firstElementChild || document.querySelector('.celebrate')) {
    if (tries < 40) setTimeout(() => maybeShowMonthReport(tries + 1), 3000);
    return;
  }
  try { localStorage.setItem(REPORT_SEEN_KEY, last); } catch (e) { /* 同上 */ }
  if (!monthReport(state.companies, state.todos, last, new Date()).total) return;
  toast('🐹 焙子把上個月的成績單送來囉！', 2200);
  setTimeout(() => openReportCard(last), 900);
}

actions['open-report'] = () => openReportCard();

// ───────────────────────── 單數月固定行程 ─────────────────────────
// 規則在 scheduletools.js（跟電腦版 schedule_tools.py 一樣）。同步成功、手上是雲端最新資料時才放，
// 兩台裝置才不會各放各的；雲端資料還沒套用（表單開著、選字中）就等下次
function ensureOddMonths() {
  if (pendingRemote || !hasAgreed() || !sync.key) return;
  const today = new Date();
  const months = ST.monthsToFill(today, state.settings[ST.ODD_DONE_KEY] || []);
  if (ST.ODD_TEMPLATE_KEY in state.settings && !months.length) return;
  for (const year of new Set(months.map(k => +k.slice(0, 4)))) {
    // 那一年的放假日還沒抓到就先抓，下次同步成功（約 20 秒後）再放；真的抓不到才只看週末
    if (!holidays[year] && !holidayDone.has(year)) { loadHolidays(year); return; }
  }
  const { changed, filled } = ST.ensureOddMonths(state.settings, state.companies, today, isHoliday);
  if (!changed) return;
  save();
  if ($('#sheet-root').children.length) return;   // 表單開著不重畫，關掉後下次重畫就看得到
  render();
  if (filled.length) setTimeout(() => toast(`焙子把 ${filled.map(k => `${+k.slice(5)} 月`).join('、')}的固定行程放上行事曆了 🌻`, 3000), 600);
}

function oddTemplateItems() {
  if (!(ST.ODD_TEMPLATE_KEY in state.settings)) {   // 還沒同步成功過也先用 11 月建好範本
    state.settings[ST.ODD_TEMPLATE_KEY] = ST.seedTemplate(state.companies);
    state.settings[ST.ODD_DONE_KEY] = state.settings[ST.ODD_DONE_KEY] || [ST.SEED_MONTH];
    save();
  }
  const order = new Map(state.companies.map((c, i) => [c.id, i]));
  return state.settings[ST.ODD_TEMPLATE_KEY].sort((a, b) => (+a['日'] - +b['日'])
    || ((order.get(a['公司']) ?? 999) - (order.get(b['公司']) ?? 999)) || (a['開始時間'] || '').localeCompare(b['開始時間'] || ''));
}

function openOddTemplateSheet(editId = null) {
  const items = oddTemplateItems();
  const editing = items.find(x => x.id === editId) || null;
  const done = [...(state.settings[ST.ODD_DONE_KEY] || [])].sort();
  const last = done[done.length - 1] || ST.SEED_MONTH;
  const companyName = id => { const c = findCompany(id); return c ? companyLabel(c) : '（公司已刪除）'; };
  const rows = items.map(x => `
    <div class="list-row${editing === x ? ' odd-editing' : ''}">
      <span class="label"><span class="date-tag">每月 ${+x['日']} 日${todoTimeText(x) ? `　${todoTimeText(x)}` : ''}　${esc(companyName(x['公司']))}</span>${esc(x['標題'])}</span>
      <button class="btn small" data-odd-edit="${esc(x.id)}">編輯</button>
      <button class="btn danger small" data-odd-delete="${esc(x.id)}">刪除</button>
    </div>`).join('');
  const companyOptions = state.companies.map(c =>
    `<option value="${esc(c.id)}"${(editing ? editing['公司'] === c.id : c.id === ui.companyId) ? ' selected' : ''}>${esc(companyLabel(c))}</option>`).join('');
  const dayOptions = Array.from({ length: 31 }, (_, i) => i + 1).map(d =>
    `<option value="${d}"${(editing ? +editing['日'] : 1) === d ? ' selected' : ''}>${d}</option>`).join('');
  openSheet({
    title: '🔁 單數月固定行程',
    tall: true,
    footer: '<button class="btn ghost" data-sheet-cancel>關閉</button>',
    body: `
      <p class="odd-intro">1、3、5、7、9、11 月會自動把下面這些放進截止日期（前一個月就先放好），遇到假日提前到前一個上班日。
        已經放到 ${+last.slice(0, 4)} 年 ${+last.slice(5)} 月；這裡改了只影響之後的月份，已經放上去的請到行事曆或客戶進度改。雙數月沒有固定行程，請自己新增。</p>
      <div class="odd-form">
        <label class="field-label">${editing ? '修改這一筆' : '新增一筆'}</label>
        <div class="input-row">
          <select id="ot-company" class="input">${companyOptions}</select>
          <span class="odd-day">每月 <select id="ot-day" class="input">${dayOptions}</select> 日</span>
        </div>
        <input id="ot-title" class="input" style="margin-top:8px" placeholder="要做的事（例如：營業稅申報完成）" value="${esc(editing ? editing['標題'] : '')}">
        <label class="field-label">時間（可不填）</label>
        ${timeRangeHtml('ot', editing ? editing['開始時間'] || '' : '', editing ? editing['結束時間'] || '' : '')}
        <div class="odd-form-btns">
          ${editing ? '<button class="btn ghost" data-odd-cancel>取消修改</button>' : ''}
          <button class="btn primary" data-odd-save>${editing ? '儲存修改' : '新增'}</button>
        </div>
      </div>
      <h3 class="cal-sub">共 ${items.length} 筆</h3>
      ${rows || '<p class="odd-intro">還沒有固定行程，用上面新增</p>'}`,
    onMount(overlay) {
      overlay.querySelector('[data-sheet-cancel]').addEventListener('click', () => { closeSheet(); render(); });
      overlay.querySelector('[data-odd-cancel]')?.addEventListener('click', () => openOddTemplateSheet());
      overlay.querySelector('[data-odd-save]').addEventListener('click', () => {
        const title = $('#ot-title').value.trim();
        const company = $('#ot-company').value;
        if (!title) { toast('請輸入要做的事'); return; }
        if (!company) { toast('請選一間公司'); return; }
        const time = readTimeRange('ot');
        if (!time) return;
        const values = { '公司': company, '標題': title, '日': +$('#ot-day').value, ...time };
        if (editing) Object.assign(editing, values);
        else items.push({ id: uid(), ...values });
        save();
        toast(editing ? '已儲存好囉～吱吱 🐹' : '新增好囉，之後的單數月都會放上去 🌻');
        openOddTemplateSheet();
      });
      overlay.querySelectorAll('[data-odd-edit]').forEach(btn => btn.addEventListener('click', () => openOddTemplateSheet(btn.dataset.oddEdit)));
      overlay.querySelectorAll('[data-odd-delete]').forEach(btn => btn.addEventListener('click', () => {
        confirmTwice(btn, `odd-${btn.dataset.oddDelete}`, () => {
          state.settings[ST.ODD_TEMPLATE_KEY] = items.filter(x => x.id !== btn.dataset.oddDelete);
          save();
          toast('刪掉了（已經放上行事曆的不會被刪）');
          openOddTemplateSheet();
        });
      }));
    },
  });
}
actions['odd-template'] = () => openOddTemplateSheet();

// ───────────────────────── 歷史紀錄 ─────────────────────────
// 已完成的待辦、截止日期、月度待辦和催件紀錄，新的排前面（規則在 scheduletools.js）。
// 手機下面的分頁已經 7 個，擠不下第 8 個，所以從總覽和行事曆的按鈕進來，左上「返回」回原本的分頁
const HISTORY_PAGE = 100;
const HISTORY_ICONS = { deadline: '⏰', todo: '📅', monthly: '📋', log: '💬' };
ui.history = { kind: 'all', company: '', text: '', limit: HISTORY_PAGE, from: 'overview' };

function historyListHtml() {
  const h = ui.history;
  const items = ST.filterHistory(ST.historyItems(state.companies, state.todos), h.kind, h.company, h.text);
  if (!items.length) {
    return emptyArtHtml(h.kind !== 'all' || h.company || h.text.trim() ? '找不到符合的紀錄' : '還沒有紀錄，完成的事情都會出現在這裡 🌻');
  }
  let html = `<p class="hist-count">共 ${items.length} 筆</p>`;
  let lastMonth = null, lastDay = null;
  for (const x of items.slice(0, h.limit)) {
    const month = x.date.slice(0, 7), day = x.date.length === 10 ? x.date : '';
    if (month !== lastMonth) {
      if (lastMonth !== null) html += '</div>';
      html += `<h3 class="hist-month">${+month.slice(0, 4)} 年 ${+month.slice(5)} 月</h3><div class="hist-group">`;
      lastMonth = month; lastDay = null;
    }
    if (day !== lastDay) {
      lastDay = day;
      const d = parseIso(day);
      html += `<div class="hist-day">${d ? `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAY_CHARS[d.getDay()]}）` : '這個月的月度待辦'}</div>`;
    }
    const done = x.done_at ? `<span class="hist-done">✓ ${+x.done_at.slice(5, 7)}/${+x.done_at.slice(8, 10)} ${x.done_at.slice(11, 16)} 完成</span>` : '';
    html += `<div class="hist-row"><span class="hist-icon">${HISTORY_ICONS[x.kind]}</span><span class="hist-text">${x.time ? `<span class="date-tag">${esc(x.time)}</span>` : ''}${x.company ? `<b>${esc(x.company)}</b>｜` : ''}${esc(x.text)}${done}</span></div>`;
  }
  html += '</div>';
  if (items.length > h.limit) {
    html += `<button class="btn ghost hist-more" data-action="history-more">再顯示 ${Math.min(HISTORY_PAGE, items.length - h.limit)} 筆（還有 ${items.length - h.limit} 筆）</button>`;
  }
  return html;
}

function renderHistory() {
  const h = ui.history;
  const names = [...new Set(state.companies.map(c => c['名稱']).filter(Boolean))];
  if (h.company && !names.includes(h.company)) h.company = '';
  return `
    <section class="card">
      <div class="hist-head">
        <button class="btn small ghost" data-action="history-back">‹ 返回</button>
        <h2 class="card-title">📜 歷史紀錄</h2>
      </div>
      <div class="ov-filters hist-kinds">${Object.entries(ST.HISTORY_KINDS).map(([k, v]) =>
        `<button class="chip${k === h.kind ? ' selected' : ''}" data-action="history-kind" data-kind="${k}">${v}</button>`).join('')}</div>
      <div class="input-row hist-filter">
        <select id="history-company" class="input" data-change="history-company" aria-label="公司">
          <option value="">全部公司</option>${names.map(n => `<option value="${esc(n)}"${n === h.company ? ' selected' : ''}>${esc(n)}</option>`).join('')}
        </select>
        <input id="history-search" class="input" type="search" placeholder="🔍 搜尋" value="${esc(h.text)}" enterkeyhint="search">
      </div>
      <div id="history-list">${historyListHtml()}</div>
    </section>`;
}

actions['open-aquarium'] = () => { if (window.openAquarium) window.openAquarium(); };
actions['open-history'] = () => {
  if (ui.tab !== 'history') ui.history.from = ui.tab;
  ui.tab = 'history';
  render();
  window.scrollTo(0, 0);
};
actions['history-back'] = () => {
  ui.tab = ui.history.from || 'overview';
  render();
  window.scrollTo(0, 0);
};
actions['history-kind'] = el => { ui.history.kind = el.dataset.kind; ui.history.limit = HISTORY_PAGE; render(); };
actions['history-more'] = () => { ui.history.limit += HISTORY_PAGE; const list = $('#history-list'); if (list) list.innerHTML = historyListHtml(); };
changes['history-company'] = el => { ui.history.company = el.value; ui.history.limit = HISTORY_PAGE; render(); };
// 搜尋：只換下面的清單，不整頁重畫，輸入框和注音選字才不會被打斷
let historySearchTimer = null;
document.addEventListener('input', e => {
  if (e.target.id !== 'history-search') return;
  ui.history.text = e.target.value;
  ui.history.limit = HISTORY_PAGE;
  clearTimeout(historySearchTimer);
  historySearchTimer = setTimeout(() => { const list = $('#history-list'); if (list) list.innerHTML = historyListHtml(); }, 250);
});

function render() {
  const view = $('#view');
  const renderers = { overview: renderOverview, todo: renderTodo, calendar: renderCalendar, progress: renderProgress, note: renderNote, generate: renderGenerate, manage: renderManage, history: renderHistory };
  // 整頁重畫時保留還沒送出的輸入框內容和游標所在的欄位（例如打到一半，雲端剛好同步進來）
  const drafts = {};
  view.querySelectorAll('input.input[id], select.input[id]').forEach(el => { drafts[el.id] = el.value; });
  const focusedId = document.activeElement && view.contains(document.activeElement) ? document.activeElement.id : '';
  if (focusedId === 'intro-input') drafts[focusedId] = document.activeElement.value;
  // 記事本打到一半還沒存（value 跟畫出來時的 defaultValue 不一樣），重畫後放回去
  const noteEl = view.querySelector('#note-input');
  const noteDraft = noteEl && noteEl.value !== noteEl.defaultValue ? noteEl.value : null;
  // 第一次開啟（或聲明改版）先跑歡迎流程；同意過但還沒連線碼／暱稱，才是原本的設定畫面
  const welcome = !hasAgreed();
  const setup = welcome || !sync.key || ui.setup || ui.nameSetup || !sync.name;
  view.innerHTML = welcome ? renderWelcome() : setup ? renderSetup() : renderers[ui.tab]();
  document.querySelector('.tabbar').hidden = setup;
  document.querySelector('.qa-fab').hidden = setup;
  syncBubble();
  Object.entries(drafts).forEach(([id, value]) => {
    const el = document.getElementById(id);
    if (el) el.value = value;
  });
  const newNoteEl = $('#note-input');
  if (noteDraft !== null && newNoteEl) newNoteEl.value = noteDraft;
  else if (newNoteEl) noteBase = newNoteEl.value;
  if (focusedId) document.getElementById(focusedId)?.focus({ preventScroll: true });
  const showCopy = !setup && ui.tab === 'generate' && currentGenOption();
  view.classList.toggle('has-copybar', !!showCopy);
  let bar = $('.copybar');
  if (showCopy && !bar) {
    bar = document.createElement('div');
    bar.className = 'copybar';
    bar.innerHTML = '<button class="btn primary" data-action="copy">💗 複製</button>';
    document.body.appendChild(bar);
  } else if (!showCopy && bar) {
    bar.remove();
  }
  document.querySelectorAll('.tabbar [data-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === ui.tab);
  });
  $('#topbar-sub').textContent = TAB_SUBTITLES[ui.tab];
}

render();

// 打開時先抓雲端最新資料再決定要不要跳今日提醒；之後每 20 秒、以及從背景切回來時再抓
if (sync.key) {
  setSyncStatus(sync.pending ? 'offline' : 'busy', sync.pending ? '⚠️ 稍後上傳' : '同步中…');
  pullFromCloud().finally(() => { setTimeout(maybeShowReminder, 300); setTimeout(maybeShowMonthReport, 1500); });
}
setInterval(() => { if (document.visibilityState === 'visible') pullFromCloud(); }, SYNC_POLL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') pullFromCloud(3000);
  // 切到別的 App、關掉分頁時不一定會先觸發離開輸入框（change），記事本打到一半的先存起來
  if (document.visibilityState === 'hidden') {
    const noteEl = $('#note-input');
    if (noteEl && noteEl.value !== noteEl.defaultValue) saveNote(noteEl, true);
  }
});
window.addEventListener('online', () => pullFromCloud());
window.addEventListener('pagehide', () => { syncRun.unloading = true; });
window.addEventListener('pageshow', () => { syncRun.unloading = false; });
