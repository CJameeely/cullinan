// ============================================================
//  audience-screen.js —— 主屏这边的观众互动：二维码、接收弹幕和礼物、大特效
//  这里任何一步失败都只影响观众互动，不影响游戏本身。
// ============================================================

const QR_LIBRARY = "https://cdn.jsdelivr.net/npm/qrcode-generator@2.0.4/dist/qrcode.mjs";

let audienceConnected = false;
let audiencePaused = false;     // 按 M 暂停 / 恢复
let megaQueue = [];             // 排队等着播放的大特效
let megaTimer = null;


// ---------- 连接 ----------

async function startAudience() {
  if (!realtimeConfigured()) return;   // 没填 Firebase：二维码区域保持隐藏
  $("qr-panel").hidden = false;
  refreshAudiencePanel();
  drawQrCode();
  try {
    const link = await connectRealtime((ok) => {
      audienceConnected = ok;
      refreshAudiencePanel();
    });
    await link.listen(receiveAudienceEvent);
  } catch (err) {
    console.warn("观众互动连接失败，游戏照常运行", err);
  }
}

// 手机页的完整网址；主屏在 localhost 又没填部署地址时返回 null
function audienceUrl() {
  let url;
  if (AUDIENCE_SITE_URL.trim()) {
    const site = AUDIENCE_SITE_URL.trim();
    url = new URL(/\.html$/.test(site) || site.endsWith("/") ? site : site + "/");
  } else {
    if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return null;
    url = new URL(location.href);
  }
  url = new URL("audience.html", url);
  url.searchParams.set("lang", lang);   // 手机页跟随主屏当前的语言
  return url.href;
}

async function drawQrCode() {
  let url = null;
  try { url = audienceUrl(); } catch { /* 网址填错了，按没填处理 */ }
  if (!url) {
    $("qr-code").textContent = textOf("QR_NEED_URL");
    return;
  }
  try {
    const { qrcode } = await import(QR_LIBRARY);
    const qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    $("qr-code").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
  } catch (err) {
    console.warn("二维码生成失败，改为显示网址", err);
    $("qr-code").textContent = url;
  }
}

function refreshAudiencePanel() {
  $("qr-status").textContent = textOf(
    audiencePaused ? "QR_PAUSED" : audienceConnected ? "QR_CONNECTED" : "QR_CONNECTING");
  $("paused-pill").hidden = !audiencePaused;
}

// 有人乱发时用：暂停后观众的弹幕和礼物都不再显示，屏幕上已有的也会清掉
function toggleAudiencePaused() {
  if (!realtimeConfigured()) return;
  audiencePaused = !audiencePaused;
  if (audiencePaused) {
    clearAudienceEffects();
    document.querySelectorAll(".msg.real, .gift.real").forEach((el) => el.remove());
  }
  refreshAudiencePanel();
}


// ---------- 接收 ----------

function receiveAudienceEvent(event) {
  if (audiencePaused) return;
  if (event.type === "danmu") receiveDanmu(event.name, event.text);
  if (event.type === "gift") {
    const gift = CONFIG.AUDIENCE.GIFTS.find((g) => g.id === event.gift);
    if (gift) receiveGift(event.name, gift);
  }
}

function receiveDanmu(name, text) {
  if (gameState === "live" || gameState === "ending") {
    showDanmu(text, name);
    game.danmuWait = Math.max(game.danmuWait, 1.2);   // 自动弹幕让一让，别马上把真人的顶走
  } else {
    flyDanmu(name + "：" + text);                     // 还没开播：从屏幕顶部飘过
  }
}

function receiveGift(name, gift) {
  const giftText = textOf("GIFT_CARD", { gift: gift.name[lang] }) + " " + gift.icon;
  if (gameState === "ending") {                       // 结局已定格：只在弹幕区留一行
    showDanmu(giftText, name);
    return;
  }
  if (gameState === "live") {
    const decay = currentDecay();
    addTraffic(gift.traffic * Math.max(decay, CONFIG.AUDIENCE.MIN_DECAY));
    game.money += gift.price;
    game.online += gift.online;
    showSurge(gift.online);
    showDanmu(giftText, name);
    showGiftCard(name, gift, true);
  }
  // 礼物太密集时只排有限个大特效，小礼物优先省略；流量上面已经加过了，不会少
  const limit = gift.level === 1 ? 2 : 6;
  if (megaQueue.length < limit) megaQueue.push({ name, gift });
  if (!megaTimer) playNextMega();
}


// ---------- 特效 ----------

function flyDanmu(text) {
  const el = document.createElement("div");
  el.className = "fly";
  el.textContent = text;
  el.style.top = 2 + Math.floor(Math.random() * 3) * 6 + "%";
  addTemporary($("audience-effects"), el);
}

// 在线人数旁边跳出 +8,000，同时数字放大一下
function showSurge(amount) {
  const el = document.createElement("div");
  el.className = "surge";
  el.textContent = "+" + formatNumber(amount);
  addTemporary($("online-pill"), el);
  $("online-pill").getAnimations().forEach((a) => a.cancel());
  $("online-pill").animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.3)", background: "#fe2c55" }, { transform: "scale(1)" }],
    { duration: 700, easing: "ease-out" });
}

// 大特效一个一个播，保证每位送礼人的网名都看得清
function playNextMega() {
  const next = megaQueue.shift();
  if (!next) { megaTimer = null; return; }
  const { name, gift } = next;
  const seconds = [1.6, 2.2, 2.8, 3.6][gift.level - 1];
  const layer = $("audience-effects");

  const mega = document.createElement("div");
  mega.className = "mega level-" + gift.level;
  mega.style.setProperty("--time", seconds + "s");
  const rays = document.createElement("div");
  rays.className = "rays";
  const icon = document.createElement("div");
  icon.className = "mega-icon";
  icon.textContent = gift.icon;
  const label = document.createElement("div");
  label.className = "mega-label";
  const who = document.createElement("strong");
  who.textContent = name;
  label.append(who, textOf("GIFT_CARD", { gift: gift.name[lang] }));
  mega.append(rays, icon, label);
  layer.append(mega);

  // 礼物雨
  for (let i = 0; i < [12, 24, 40, 70][gift.level - 1]; i++) {
    const drop = document.createElement("div");
    drop.className = "drop";
    drop.textContent = gift.icon;
    drop.style.left = Math.random() * 96 + "%";
    drop.style.fontSize = `calc(var(--u) * ${3 + Math.random() * 4})`;
    drop.style.animationDelay = Math.random() * seconds * 0.5 + "s";
    addTemporary(layer, drop);
  }

  // 贵的礼物让整个画面震一下
  if (gift.level >= 3) {
    const d = gift.level === 4 ? 1.2 : 0.6;
    const at = (x, y) => ({ transform: `translate(calc(var(--u) * ${x * d}), calc(var(--u) * ${y * d}))` });
    stage.animate([at(0, 0), at(-1, .6), at(1, -.6), at(-.8, -.5), at(.8, .5), at(0, 0)], { duration: 450, iterations: gift.level - 2 });
  }

  megaTimer = setTimeout(() => { mega.remove(); playNextMega(); }, seconds * 1000);
}

function clearAudienceEffects() {
  clearTimeout(megaTimer);
  megaTimer = null;
  megaQueue = [];
  $("audience-effects").replaceChildren();
}

startAudience();
