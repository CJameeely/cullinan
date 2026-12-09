// ============================================================
//  audience.js —— 观众手机页
//  礼物和冷却时间在 config.js 的 AUDIENCE，网名词库在 danmu.js
// ============================================================

const $ = (id) => document.getElementById(id);
const A = CONFIG.AUDIENCE;

let link = null;                // 和 Firebase 的连接
let connected = false;
let statusKey = "PHONE_CONNECTING";
let danmuReadyAt = 0;           // 什么时候能再发弹幕（毫秒时间戳）
const giftReadyAt = {};         // 每个礼物什么时候能再送
const myName = loadName();

// 第一次进来随机分配网名，刷新后保持不变
function loadName() {
  try {
    const saved = localStorage.getItem("audience-name");
    if (saved) return saved;
  } catch { /* 浏览器禁用了存储，那就每次随机 */ }
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const words = AUDIENCE_NAMES[lang];
  const name = pick(words.front) + pick(words.back) + (10 + Math.floor(Math.random() * 90));
  try { localStorage.setItem("audience-name", name); } catch { /* 忽略 */ }
  return name;
}


// ---------- 界面 ----------

const giftButtons = A.GIFTS.map((gift) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "gift-button";
  const icon = document.createElement("i");
  icon.textContent = gift.icon;
  const name = document.createElement("b");
  const note = document.createElement("span");   // 平时显示价格，冷却时显示倒计时
  button.append(icon, name, note);
  button.addEventListener("click", () => sendGift(gift));
  $("gift-buttons").append(button);
  return { gift, button, name, note };
});

function applyLanguage() {
  applyPageText();
  $("danmu-input").placeholder = textOf("PHONE_PLACEHOLDER");
  $("danmu-input").setAttribute("aria-label", textOf("PHONE_PLACEHOLDER"));
  for (const g of giftButtons) g.name.textContent = g.gift.name[lang];
  refresh();
}

// 更新连接状态、冷却倒计时和按钮能不能按
function refresh() {
  const secondsLeft = (readyAt) => Math.max(Math.ceil(((readyAt || 0) - Date.now()) / 1000), 0);

  $("connection").textContent = textOf(statusKey);
  $("connection").className = connected ? "ok" : "";

  const wait = secondsLeft(danmuReadyAt);
  $("danmu-send").disabled = !connected || wait > 0;
  $("danmu-send").textContent = wait > 0 ? wait + "s" : textOf("PHONE_SEND");

  for (const { gift, button, note } of giftButtons) {
    const left = secondsLeft(giftReadyAt[gift.id]);
    button.disabled = !connected || left > 0;
    note.textContent = left > 0 ? left + "s" : "¥" + gift.price.toLocaleString("en-US");
  }
}

// 在页面下方记一行"已发送"，最多留 4 行
function addLog(text) {
  const line = document.createElement("li");
  line.textContent = textOf("PHONE_SENDING") + text;
  $("log").prepend(line);
  while ($("log").children.length > 4) $("log").lastChild.remove();
  return {
    done: () => { line.textContent = textOf("PHONE_SENT") + text; },
    fail: () => { line.textContent = textOf("PHONE_FAILED") + text; line.className = "failed"; },
  };
}


// ---------- 发送 ----------

async function sendDanmu() {
  const text = $("danmu-input").value.trim();
  if (!text || !connected || Date.now() < danmuReadyAt) return;
  danmuReadyAt = Date.now() + A.DANMU_COOLDOWN * 1000;
  $("danmu-input").value = "";
  refresh();
  await sendEvent({ type: "danmu", name: myName, text }, text);
}

async function sendGift(gift) {
  if (!connected || Date.now() < (giftReadyAt[gift.id] || 0)) return;
  giftReadyAt[gift.id] = Date.now() + gift.cooldown * 1000;
  refresh();
  await sendEvent({ type: "gift", name: myName, gift: gift.id }, gift.icon + " " + gift.name[lang]);
}

async function sendEvent(event, label) {
  const log = addLog(label);
  try {
    await link.send(event);
    log.done();
  } catch (err) {
    console.warn("发送失败", err);
    log.fail();
  }
}


// ---------- 启动 ----------

$("danmu-input").maxLength = A.DANMU_MAX_LENGTH;
$("my-name").textContent = myName;
$("danmu-form").addEventListener("submit", (e) => { e.preventDefault(); sendDanmu(); });
$("lang-button").addEventListener("click", () => { toggleLang(); applyLanguage(); });
applyLanguage();
setInterval(refresh, 250);

async function start() {
  if (!realtimeConfigured()) {
    statusKey = "PHONE_NOT_CONFIGURED";
    return;
  }
  try {
    link = await connectRealtime((ok) => {
      connected = ok;
      statusKey = ok ? "PHONE_CONNECTED" : "PHONE_CONNECTING";
      refresh();                // 马上解锁按钮，不等下一次定时刷新
    });
  } catch (err) {
    console.warn("Firebase 连接失败", err);
    statusKey = "PHONE_OFFLINE";
  }
}
start();
