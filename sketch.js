// ============================================================
//  sketch.js —— 主逻辑
//  一般不需要改这里：数值和文案在 config.js，弹幕在 danmu.js
//
//  目录：
//    1. 变量        2. 启动（摄像头 + 模型）   3. 动作识别
//    4. 流程切换    5. 每帧更新（流量机制）    6. 弹幕
//    7. 礼物        8. 画面绘制与调试          9. 按键
//  跟跳玩法（选歌、卡片、示范、判定）在 dance.js，判定算法在 judge.js
//  观众手机互动在 audience-screen.js
// ============================================================


// ---------- 1. 变量 ----------

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const webcam = $("webcam");

// 画布内部分辨率固定 16:9，由 CSS 拉伸到舞台大小
const CANVAS_W = 1280;
const CANVAS_H = 720;

// 参与运动量计算的关键点（名字由 MoveNet 规定）
const TRACKED_POINTS = [
  "left_wrist", "right_wrist", "left_elbow", "right_elbow",
  "left_shoulder", "right_shoulder", "left_hip", "right_hip",
];

let gameState = "start";      // start → countdown → live → ending
let ready = false;            // 能不能按空格开播
let cameraOk = false;
let debugOn = false;

// 识别相关
let bodyPose = null;
let skeletonPairs = [];       // 骨骼连线（调试用）
let currentPose = null;       // 当前识别到的人
let lastPoints = {};          // 上一次识别时各关键点的位置
let lastPoseId = null;
let lastVideoTime = 0;        // 上一次识别用的是视频的第几秒
let lastPoseAt = 0;           // 上一次看到人的时刻（毫秒）
let bodyScale = 0;            // 平滑后的肩宽（像素）
let rawMotion = 0;            // 刚测到的运动量
let motion = 0;               // 平滑后的运动量，游戏里都用它
let detectFps = 0;

let game = newGame();         // 本局数据

function newGame() {
  return {
    stateTime: 0,             // 当前阶段已经过了几秒
    traffic: 0,               // 累计流量，进度条由它换算
    fans: 0,
    money: 0,
    online: CONFIG.TRAFFIC.ONLINE_BASE,
    activeSeconds: 0,         // 真正在摇的时间
    mood: "hard",             // 最近跳得怎样：hard 好 / lazy 差，决定闲聊弹幕的口气
    heat: 0.3,                // 直播间热度 0 ~ 1，决定在线人数往哪走
    points: 0,                // 舞蹈得分，只用来算星级
    combo: 0,
    maxCombo: 0,
    missStreak: 0,            // 连续几个 X
    counts: Object.fromEntries(CONFIG.JUDGE.RATINGS.map((r) => [r.id, 0])),
    rescue: false,            // 按过 G，下一个判定至少 Good
    nextMove: 0,
    moves: [], cards: [], laps: 0,
    fullPoints: 0,            // 已判动作的满分合计（算星级）
    absentSeconds: 0,         // 玩家连续不在镜头里多久
    seenMoves: {},            // 每个动作（按名字）已经判过几次，算重复加严
    freshness: 1,             // 新鲜度 0 ~ 1，界面显示用（平滑过）
    firstPenalty: null,       // 第一个和最后一个判定时的加严分，结算对比用
    lastPenalty: null,              // 下一个要判定的动作
    cards: [],                // 轨道上的卡片元素
    goldNow: false,           // 正在进行 Gold Move
    lastJudge: null,          // 上一次判定的细节（调试用）
    danmuWait: 0,             // 还有几秒发下一条弹幕
    giftWait: 0,              // 还有几秒才能触发下一个礼物
  };
}


// ---------- 语言 ----------

// 取文案、记住语言等通用部分在 lang.js

let statusKeys = [];            // 开始界面状态栏当前显示的文案条目

function setStatus(...keys) {
  statusKeys = keys;
  $("status").textContent = keys.map((k) => textOf(k)).join("");
}

// 把页面上所有文字换成当前语言
function applyLanguage() {
  applyPageText();
  setStatus(...statusKeys);
  $("end-time").textContent = formatDuration(game.activeSeconds);
  refreshSongPicker();
  if (gameState === "ending") showResults();
}

// 随时可以切，不影响正在进行的一局；已经飘出来的弹幕保持原样，新弹幕用新语言
function switchLanguage() {
  toggleLang();
  applyLanguage();
  if (realtimeConfigured()) {   // 二维码里带着语言，要重画
    refreshAudiencePanel();
    drawQrCode();
  }
}

$("lang-button").addEventListener("click", () => {
  switchLanguage();
  $("lang-button").blur();      // 交还焦点，否则接着按空格可能又点到按钮
});


// ---------- 2. 启动 ----------

applyPageText();
setStatus("LOADING");
stage.classList.add("not-ready");

if (typeof p5 === "undefined") setStatus("ERR_P5");

// p5 启动时自动调用一次
function setup() {
  pixelDensity(1);
  createCanvas(CANVAS_W, CANVAS_H).parent("camera");
  background(17);
  startRecognition();         // 不等它完成，让画面先出来
}

async function startRecognition() {
  try {
    setStatus("OPENING_CAMERA");
    await openCamera();
    cameraOk = true;

    setStatus("LOADING_MODEL");
    if (typeof ml5 === "undefined") throw new Error("ERR_ML5");
    const options = { modelType: CONFIG.MODEL.TYPE, enableSmoothing: true };
    if (CONFIG.MODEL.URL) options.modelUrl = CONFIG.MODEL.URL;
    // ml5 1.5 + p5 2.x：bodyPose() 返回 Promise，必须 await
    bodyPose = await ml5.bodyPose("MoveNet", options);
    skeletonPairs = bodyPose.getSkeleton();
    await bodyPose.detect(webcam);   // 先空跑一次，避免开播瞬间卡顿
    detectLoop();
  } catch (err) {
    console.error(err);
    bodyPose = null;
    setStatus(errorKey(err), "STILL_PLAYABLE");
  }
  // 出错也允许开播：现场可以靠 G 键撑完一局
  ready = true;
  stage.classList.remove("not-ready");
}

async function openCamera() {
  if (!navigator.mediaDevices) {
    throw new Error("ERR_NOT_LOCALHOST");
  }
  const size = { width: { ideal: CONFIG.CAMERA.WIDTH }, height: { ideal: CONFIG.CAMERA.HEIGHT } };
  let stream = await navigator.mediaDevices.getUserMedia({ video: size, audio: false });

  // 指定了外接摄像头：拿到权限后才能读到设备名称，所以要再打开一次
  if (CONFIG.CAMERA.DEVICE_NAME) {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const wanted = devices.find((d) => d.kind === "videoinput" && d.label.includes(CONFIG.CAMERA.DEVICE_NAME));
    if (wanted) {
      stream.getTracks().forEach((t) => t.stop());
      stream = await navigator.mediaDevices.getUserMedia({
        video: { ...size, deviceId: { exact: wanted.deviceId } }, audio: false,
      });
    } else {
      console.warn("没找到指定的摄像头，改用默认。可用的有：", devices.filter((d) => d.kind === "videoinput").map((d) => d.label));
    }
  }

  webcam.srcObject = stream;
  await webcam.play();
  // ml5 会按 video 的 width/height 属性换算坐标，所以必须设成真实尺寸
  webcam.width = webcam.videoWidth;
  webcam.height = webcam.videoHeight;
}

// 把错误换成 config.js 里对应的文案条目
function errorKey(err) {
  if (err.name === "NotAllowedError") return "ERR_DENIED";
  if (err.name === "NotFoundError") return "ERR_NO_CAMERA";
  if (err.name === "NotReadableError") return "ERR_CAMERA_BUSY";
  if (err.message in CONFIG.TEXT.zh) return err.message;   // 我们自己抛出的错误
  return cameraOk ? "ERR_MODEL" : "ERR_CAMERA";
}


// ---------- 3. 动作识别 ----------

// 不断识别。用 detect() 自己循环，而不是 detectStart()：
// 后者中途出一次错就会永远停住，这里出错会自动重试。
async function detectLoop() {
  while (true) {
    await new Promise(requestAnimationFrame);
    const videoTime = webcam.currentTime;
    if (videoTime === lastVideoTime) continue;   // 摄像头还没出新画面
    const capturedAt = songTime();               // 识别要花时间，先记下这一帧对应歌曲第几秒
    try {
      const poses = await bodyPose.detect(webcam);
      measureMotion(poses, videoTime - lastVideoTime);
      measureJointSpeeds(currentPose, videoTime - lastVideoTime);
      if (currentPose) recordPlayerFrame(currentPose, capturedAt);
    } catch (err) {
      console.warn("识别出错，稍后重试", err);
      await new Promise((r) => setTimeout(r, 500));
    }
    lastVideoTime = videoTime;
  }
}

// 运动量 = 各关键点位移之和 ÷ 肩宽 ÷ 间隔时间
// 除以时间，是为了让快电脑和慢电脑测出来的数值一样。
function measureMotion(poses, seconds) {
  detectFps += (1 / seconds - detectFps) * 0.1;

  currentPose = pickPlayer(poses);
  if (!currentPose) {
    rawMotion = 0;
    lastPoints = {};
    return;
  }
  lastPoseAt = performance.now();
  updateBodyScale(currentPose);

  // 换了一个人，或中间断了太久，旧位置就不能拿来比
  if (currentPose.id !== lastPoseId || seconds > 0.5) lastPoints = {};
  lastPoseId = currentPose.id;

  let total = 0;
  const points = {};
  for (const name of TRACKED_POINTS) {
    const p = currentPose[name];
    if (!isReliable(p)) continue;
    points[name] = { x: p.x, y: p.y };
    const before = lastPoints[name];
    if (!before || !bodyScale) continue;
    const speed = Math.hypot(p.x - before.x, p.y - before.y) / bodyScale / seconds;
    if (speed > CONFIG.MOTION.DEAD_ZONE && speed < CONFIG.MOTION.MAX_SPEED) total += speed;
  }
  lastPoints = points;
  rawMotion = total;
}

function isReliable(p) {
  return p && p.confidence >= CONFIG.MOTION.MIN_CONFIDENCE;
}

// 两点距离；任何一个点不可信就返回 0
function distanceBetween(a, b) {
  return isReliable(a) && isReliable(b) ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
}

// 画面里有多个人时，选肩膀最宽（离镜头最近）的那个
function pickPlayer(poses) {
  let best = null;
  let bestWidth = 0;
  for (const pose of poses) {
    const w = distanceBetween(pose.left_shoulder, pose.right_shoulder);
    if (w > bestWidth) { best = pose; bestWidth = w; }
  }
  // 侧身时可能看不到双肩：继续用原来那个人，没有就用识别到的任意一个可信的
  return best
    || poses.find((p) => p.id === lastPoseId && TRACKED_POINTS.some((n) => isReliable(p[n])))
    || poses.find((p) => TRACKED_POINTS.some((n) => isReliable(p[n])))
    || null;
}

// 归一化用的肩宽。扭腰侧身时肩膀在画面里会变得很窄，运动量会虚高，
// 所以用躯干长度兜底（正面肩宽通常不小于躯干长的 0.6 倍），再做平滑。
function updateBodyScale(pose) {
  const shoulder = distanceBetween(pose.left_shoulder, pose.right_shoulder);
  const torso = Math.max(
    distanceBetween(pose.left_shoulder, pose.left_hip),
    distanceBetween(pose.right_shoulder, pose.right_hip),
  );
  const measured = Math.max(shoulder, torso * 0.6);
  if (!measured) return;
  bodyScale = bodyScale && pose.id === lastPoseId ? bodyScale + (measured - bodyScale) * 0.1 : measured;
}


// ---------- 4. 流程切换 ----------

function goTo(next) {
  gameState = next;
  stage.dataset.state = next;
  game.stateTime = 0;
}

function resetToStart() {
  stopMusic();
  game = newGame();
  $("danmu").replaceChildren();
  $("gifts").replaceChildren();
  $("effects").replaceChildren();
  clearAudienceEffects();
  $("nobody").classList.remove("show");
  goTo("start");
}

function startCountdown() {
  game = newGame();
  startDance();
  goTo("countdown");
  updateHud();                  // 新鲜度等指示先回到满格
  scheduleMusic(CONFIG.COUNTDOWN_SECONDS);   // 倒计时结束的那一刻音乐正好响起
}

function startLive() {
  goTo("live");
  updateHud();
}

function endLive() {
  finishDance();
  stopMusic();
  updateHud();
  goTo("ending");               // draw() 在 ending 阶段不再更新画面，所以会定格
  $("nobody").classList.remove("show");
  $("effects").replaceChildren();
  clearAudienceEffects();
  // 不管摇得怎样，结局都停在 99%
  $("progress-fill").style.width = CONFIG.PROGRESS.MAX + "%";
  $("progress-text").textContent = CONFIG.PROGRESS.MAX + "%";
  $("end-time").textContent = formatDuration(game.activeSeconds);
  $("end-fans").textContent = formatNumber(game.fans);
  $("end-gifts").textContent = "¥" + formatNumber(game.money);
  // 开场 vs 下播时的判定严格度
  const perfect = CONFIG.JUDGE.RATINGS[0];
  $("end-strict").textContent = CONFIG.FRESHNESS.ENABLED && game.firstPenalty !== null
    ? textOf("END_STRICT", { a: thresholdOf(perfect, game.firstPenalty).toFixed(0), b: thresholdOf(perfect, game.lastPenalty).toFixed(0) })
    : "";
  $("judge-layer").replaceChildren();
  showResults();
}


// ---------- 5. 每帧更新 ----------

// p5 每帧自动调用
function draw() {
  const dt = Math.min(deltaTime / 1000, 0.25);   // 距上一帧几秒；切走标签页再回来时不会猛跳

  // 指数移动平均；超过半秒没看到人，就当作没在动
  const target = performance.now() - lastPoseAt < 500 ? rawMotion : 0;
  motion += (target - motion) * (1 - Math.exp(-dt / CONFIG.MOTION.SMOOTH_SECONDS));

  updateJointHeat(dt);

  game.stateTime += dt;
  if (gameState === "start") updateStart();
  if (gameState === "countdown") updateCountdown();
  if (gameState === "live") updateLive(dt);

  if (gameState !== "ending") {
    if (!cameraOk) background(17);             // 没有摄像头时也要擦掉上一帧的示范主播
    drawCamera();
    if (gameState === "live") drawCoach();
  }
  if (debugOn) drawDebugPanel();
}

function seesPlayer() {
  return performance.now() - lastPoseAt < 1500;
}

function updateStart() {
  if (ready && bodyPose) {
    setStatus(seesPlayer() ? "PLAYER_SEEN" : "PLAYER_MISSING");
  }
}

function updateCountdown() {
  const left = Math.ceil(-songTime());        // 歌曲时间在倒计时期间是负数
  $("countdown").textContent = Math.max(left, 1);
  if (songTime() >= 0) startLive();
}

function updateLive(dt) {
  const T = CONFIG.TRAFFIC;
  const decay = currentDecay();

  updateDance();                // 卡片轨道和判定；流量在每次判定时增加，见 dance.js

  // 在线人数跟着"热度 × 衰减系数"走：跳得好就涨，连续失误就掉，后期怎么跳都掉
  // 新鲜度低了，观众慢慢划走
  updateFreshness(dt);
  const F = CONFIG.FRESHNESS;
  const bored = F.ENABLED ? F.ONLINE_MIN + (1 - F.ONLINE_MIN) * game.freshness : 1;
  const onlineTarget = (T.ONLINE_BASE + T.ONLINE_PEAK * game.heat * decay) * bored;
  game.online += (onlineTarget - game.online) * (1 - Math.exp(-dt / T.ONLINE_SMOOTH_SECONDS));

  if (motion > CONFIG.MOTION.LOW) game.activeSeconds += dt;

  updateDanmu(dt, decay);
  game.giftWait -= dt;
  updateHud();
  $("nobody").classList.toggle("show", bodyPose !== null && !seesPlayer());

  // 不循环：歌放完就结束。循环：玩家离开镜头太久就自动下播
  const D = CONFIG.DANCE;
  game.absentSeconds = seesPlayer() ? 0 : game.absentSeconds + dt;
  if (!D.LOOP && songTime() >= song.seconds) endLive();
  else if (D.LOOP && D.LOOP_EXIT_ABSENT_SECONDS > 0 && game.absentSeconds >= D.LOOP_EXIT_ABSENT_SECONDS) endLive();
}

function addTraffic(amount) {
  game.traffic += amount;
  game.fans += amount * CONFIG.TRAFFIC.FANS_PER_UNIT;
  game.money += amount * CONFIG.TRAFFIC.MONEY_PER_UNIT;
}

// 这首歌进行到几成（0 ~ 1），以及此刻的衰减系数
function songProgress() {
  if (!song) return 0;
  const length = CONFIG.DANCE.LOOP ? CONFIG.DANCE.LOOP_DECAY_SECONDS : song.seconds;
  return Math.min(Math.max(songTime() / length, 0), 1);
}

// ---------- 新鲜感衰退 ----------

// 整体加严：随直播进度从 0 涨到 END_PENALTY（x 和流量衰减用同一个进度）
function globalPenaltyAt(x) {
  const F = CONFIG.FRESHNESS;
  if (!F.ENABLED) return 0;
  const shaped = F.SHAPE === "linear" ? x : F.SHAPE === "ease-out" ? 1 - (1 - x) ** 2 : x * x;
  return F.END_PENALTY * shaped;
}

// 同一个动作认名字：录制时把重复的动作起同一个名字，它们就算"同一个梗"
function moveKey(move) {
  return move.name.zh || move.name.en || String(move.start);
}

function repeatsOf(move) {
  return game.seenMoves[moveKey(move)] || 0;
}

// 这个动作此刻判定要加严多少分：整体 + 重复，再封顶
function penaltyFor(move, x = songProgress()) {
  const F = CONFIG.FRESHNESS;
  if (!F.ENABLED) return 0;
  const parts = globalPenaltyAt(x) + F.REPEAT_PENALTY * repeatsOf(move);
  return Math.min(parts, F.MAX_PENALTY);
}

// 新鲜度：1 = 刚开播，0 = 加严到顶。看的是下一个要判的动作
function updateFreshness(dt) {
  const F = CONFIG.FRESHNESS;
  const next = game.moves[game.nextMove];
  const target = F.ENABLED && next ? 1 - penaltyFor(next.base) / F.MAX_PENALTY : 1;
  game.freshness += (target - game.freshness) * (1 - Math.exp(-dt / F.DISPLAY_SMOOTH_SECONDS));
}

// 新鲜度越低，闲聊弹幕越多是"看腻了"
function boredChance() {
  const F = CONFIG.FRESHNESS;
  if (!F.ENABLED || game.freshness >= F.BORED_FROM) return 0;
  return F.BORED_RATIO * (F.BORED_FROM - game.freshness) / F.BORED_FROM;
}

function currentDecay() {
  return decayAt(songProgress());
}

// 衰减系数：x 从 0（开播）到 1（结束），返回值从 1 降到 FLOOR
function decayAt(x) {
  const D = CONFIG.DECAY;
  let v;
  if (D.SHAPE === "linear") {
    v = 1 - x;
  } else if (D.SHAPE === "sigmoid") {
    v = 1 / (1 + Math.exp(D.STEEPNESS * (x - D.MIDPOINT)));
  } else {
    v = Math.exp(-D.EXP_RATE * x);
  }
  return D.FLOOR + (1 - D.FLOOR) * Math.max(v, 0);
}

// 把累计流量换算成进度：越接近上限涨得越慢，但后期仍能看到它一点点爬，永远碰不到 MAX
function progressPercent() {
  const remaining = 1 / (1 + game.traffic / CONFIG.PROGRESS.TRAFFIC_SCALE) ** 2;
  return CONFIG.PROGRESS.MAX * (1 - remaining);
}

function updateHud() {
  const percent = progressPercent();
  $("progress-fill").style.width = percent + "%";
  $("progress-text").textContent = (Math.floor(percent * 100) / 100).toFixed(2) + "%";
  $("online").textContent = formatNumber(game.online);
  const pill = $("fresh-pill");
  pill.hidden = !CONFIG.FRESHNESS.ENABLED;
  pill.style.setProperty("--fresh", game.freshness.toFixed(3));
  pill.classList.toggle("low", game.freshness < 0.25);
  $("fans").textContent = formatNumber(game.fans);
  $("gift-value").textContent = "¥" + formatNumber(game.money);
  // 循环时显示已经播了多久，不循环时显示还剩多久
  $("time-left").textContent = CONFIG.DANCE.LOOP ? formatClock(Math.max(songTime(), 0))
    : formatClock(Math.max(song.seconds - Math.max(songTime(), 0), 0));
}

function formatClock(seconds) {
  const s = Math.ceil(seconds);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function formatNumber(n) {
  return Math.floor(n).toLocaleString("en-US");
}

function formatDuration(seconds) {
  const s = Math.round(seconds);
  return s < 60 ? textOf("SECONDS", { s }) : textOf("MINUTES", { m: Math.floor(s / 60), s: s % 60 });
}

// 流量好时返回 fast，流量见底时返回 slow，中间平滑过渡
function intervalFor(fast, slow, decay) {
  return slow + (fast - slow) * decay;
}

function pickOne(list) {
  return list[Math.floor(Math.random() * list.length)];
}


// ---------- 6. 弹幕 ----------

const danmuQueues = {};       // 每种语言的每一档各有一副"洗好的牌"，抽完再洗，减少重复

function updateDanmu(dt, decay) {
  game.danmuWait -= dt;
  if (game.danmuWait > 0) return;
  const D = CONFIG.DANMU;
  // 乘一个随机数，让弹幕不要像节拍器一样整齐
  game.danmuWait = intervalFor(D.INTERVAL_FAST, D.INTERVAL_SLOW, decay) * (0.6 + Math.random() * 0.8);
  showDanmu(pickDanmu(danmuTier()));
}

function danmuTier() {
  const D = CONFIG.DANMU;
  if (game.stateTime < D.OPENING_SECONDS) return "opening";
  if (Math.random() < boredChance()) return "bored";
  if (isLatePhase() && Math.random() < D.LATE_RATIO) return "late";
  return game.mood;
}

function isLatePhase() {
  return songProgress() >= CONFIG.DANMU.LATE_FROM;
}

function pickDanmu(tier) {
  const deck = lang + "-" + tier;
  if (!danmuQueues[deck] || danmuQueues[deck].length === 0) {
    const cards = [...DANMU[lang][tier]];
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    danmuQueues[deck] = cards;
  }
  return danmuQueues[deck].pop();
}

// realName：真人观众的网名；不传就是自动弹幕，随机配一个昵称
function showDanmu(text, realName) {
  const line = document.createElement("div");
  line.className = realName ? "msg real" : "msg";
  const user = document.createElement("span");
  user.textContent = realName || pickOne(DANMU_USERS[lang]);
  line.append(user, text);
  $("danmu").append(line);
  while ($("danmu").children.length > CONFIG.DANMU.MAX_LINES) $("danmu").firstChild.remove();
}


// ---------- 7. 礼物 ----------

// 跳得好时有机会触发（概率见 JUDGE.RATINGS 的 gift），两次之间要隔一会儿，后期隔得更久
function tryGift(decay) {
  if (game.giftWait > 0) return;
  game.giftWait = intervalFor(CONFIG.GIFTS.INTERVAL_FAST, CONFIG.GIFTS.INTERVAL_SLOW, decay);
  sendGift(decay);
}

function sendGift(decay) {
  // 按权重抽一个当前还能出现的礼物
  const options = CONFIG.GIFTS.LIST.filter((g) => decay >= g.minDecay);
  let dice = Math.random() * options.reduce((sum, g) => sum + g.weight, 0);
  const gift = options.find((g) => (dice -= g.weight) < 0) || options[0];
  if (!gift) return;

  game.money += gift.price;
  const user = pickOne(DANMU_USERS[lang]);
  const giftName = gift.name[lang];

  showGiftCard(user, gift, false);

  // 从右侧飘起来的表情
  for (let i = 0; i < (gift.big ? 12 : 5); i++) {
    const el = document.createElement("div");
    el.className = "float";
    el.textContent = gift.icon;
    el.style.left = (gift.big ? 15 + Math.random() * 75 : 70 + Math.random() * 22) + "%";
    el.style.animationDelay = Math.random() * 0.6 + "s";
    el.style.setProperty("--dx", `calc(var(--u) * ${Math.random() * 12 - 6})`);
    el.style.setProperty("--rot", Math.random() * 60 - 30 + "deg");
    addTemporary($("effects"), el);
  }

  // 大礼物的横幅
  if (gift.big) {
    const banner = document.createElement("div");
    banner.className = "banner";
    banner.textContent = gift.icon + " " + textOf("GIFT_BANNER", { user, gift: giftName });
    addTemporary($("effects"), banner);
  }
}

// 右侧礼物条，自动礼物和真人观众的礼物共用
function showGiftCard(user, gift, isReal) {
  const card = document.createElement("div");
  card.className = isReal ? "gift real" : "gift";
  const info = document.createElement("div");
  const who = document.createElement("strong");
  who.textContent = user;
  const what = document.createElement("small");
  what.textContent = textOf("GIFT_CARD", { gift: gift.name[lang] });
  info.append(who, what);
  const icon = document.createElement("em");
  icon.textContent = gift.icon;
  card.append(info, icon);
  addTemporary($("gifts"), card);
  while ($("gifts").children.length > 4) $("gifts").firstChild.remove();
}

// 加进页面，动画播完自动删掉
function addTemporary(parent, el) {
  el.addEventListener("animationend", () => el.remove());
  parent.append(el);
}


// ---------- 8. 画面绘制与调试 ----------

// 摄像头画面铺满画布的缩放和偏移（比例不是 16:9 时裁掉多余部分）
function coverFit() {
  const scaleBy = Math.max(CANVAS_W / webcam.videoWidth, CANVAS_H / webcam.videoHeight);
  return {
    scaleBy,
    left: (CANVAS_W - webcam.videoWidth * scaleBy) / 2,
    top: (CANVAS_H - webcam.videoHeight * scaleBy) / 2,
  };
}

function drawCamera() {
  if (!cameraOk || !webcam.videoWidth) return;
  const fit = coverFit();
  const ctx = drawingContext;
  ctx.save();
  ctx.translate(CANVAS_W, 0);
  ctx.scale(-1, 1);           // 镜像
  ctx.drawImage(webcam, fit.left, fit.top, webcam.videoWidth * fit.scaleBy, webcam.videoHeight * fit.scaleBy);
  ctx.restore();
  drawPlayerNeon(fit);                          // 一直显示
  if (debugOn && currentPose) drawSkeleton(fit); // 按 D 再叠一层识别点
}

// 关键点坐标 → 画布坐标（同样要镜像）
function toCanvas(p, fit) {
  return { x: CANVAS_W - (fit.left + p.x * fit.scaleBy), y: fit.top + p.y * fit.scaleBy };
}

function drawSkeleton(fit) {
  const toX = (p) => toCanvas(p, fit).x;
  const toY = (p) => toCanvas(p, fit).y;
  const pts = currentPose.keypoints;

  stroke(255);
  strokeWeight(3);
  for (const [a, b] of skeletonPairs) {
    if (isReliable(pts[a]) && isReliable(pts[b])) line(toX(pts[a]), toY(pts[a]), toX(pts[b]), toY(pts[b]));
  }
  noStroke();
  for (const p of pts) {
    if (!isReliable(p)) continue;
    const counted = TRACKED_POINTS.includes(p.name);
    fill(counted ? "#fe2c55" : "#999999");   // 红点参与计算，灰点不参与
    circle(toX(p), toY(p), counted ? 18 : 9);
  }
}

function freshnessDebug(x) {
  const F = CONFIG.FRESHNESS;
  if (!F.ENABLED) return ["新鲜感     已关闭"];
  const next = gameState === "live" && game.moves[game.nextMove];
  const repeats = next ? repeatsOf(next.base) : 0;
  const total = next ? penaltyFor(next.base, x) : Math.min(globalPenaltyAt(x), F.MAX_PENALTY);
  const lines = CONFIG.JUDGE.RATINGS.filter((r) => r.min > 0).map((r) => `${r.label} ${thresholdOf(r, total).toFixed(0)}`);
  return [
    `新鲜度     ${(game.freshness * 100).toFixed(0)}%`,
    `  整体加严 +${globalPenaltyAt(x).toFixed(1)} 分  (结尾 +${F.END_PENALTY}，曲线 ${F.SHAPE})`,
    `  当前动作 ${next ? localText(next.base.name) : "–"} 重复 ${repeats} 次 → 额外 +${(F.REPEAT_PENALTY * repeats).toFixed(0)} 分`,
    `  叠加     +${total.toFixed(1)} 分 (上限 ${F.MAX_PENALTY})  实际门槛 ${lines.join(" / ")}`,
  ];
}

function drawDebugPanel() {
  const M = CONFIG.MOTION;
  const seen = currentPose ? TRACKED_POINTS.filter((n) => isReliable(currentPose[n])).length : 0;
  const j = game.lastJudge;
  const fastest = jointSpeed.indexOf(Math.max(...jointSpeed));
  // 开播前歌曲还没开始，按 0% 显示；结局按 100%
  const x = gameState === "live" ? songProgress() : gameState === "ending" ? 1 : 0;
  const perfectNow = song ? CONFIG.TRAFFIC.PER_SONG / song.moves.length * decayAt(x) : 0;
  $("debug").textContent = [
    `衰减系数   ${decayAt(x).toFixed(3)}  (歌曲进度 ${(x * 100).toFixed(0)}%，曲线 ${CONFIG.DECAY.SHAPE})`,
    `  此刻一个 Perfect = ${perfectNow.toFixed(1)} 流量`,
    ...freshnessDebug(x),
    `歌曲时间   ${songTime().toFixed(2)} 秒`,
    `上个动作   ${j ? `${j.name} → ${j.rating}  ${j.score.toFixed(0)} 分` : "–"}${j && j.rawRating && j.rawRating !== j.rating ? `  (不加严本该是 ${j.rawRating}，加严 +${j.penalty.toFixed(1)})` : ""}`,
    `  姿势差距 ${j && j.distance !== null ? `${j.distance.toFixed(2)} 肩宽` : "–"}   动起来 ${j ? `${(j.activity * 100).toFixed(0)}%` : "–"}`,
    `  时间差   ${j ? `${j.lag > 0 ? "慢" : "快"} ${Math.abs(j.lag).toFixed(2)} 秒` : "–"}`,
    `运动量     ${motion.toFixed(1)}  (高于 ${M.LOW} 才算在摇)`,
    `最快关节   ${JOINTS[fastest]} ${jointSpeed[fastest].toFixed(1)}  (到 ${CONFIG.NEON.FAST_SPEED} 最亮)`,
    `累计流量   ${game.traffic.toFixed(1)}`,
    `可用关键点 ${seen}/${TRACKED_POINTS.length}`,
    `肩宽       ${bodyScale.toFixed(0)} px`,
    `识别帧率   ${detectFps.toFixed(0)} 次/秒`,
    `观众互动   ${!realtimeConfigured() ? "未配置" : audiencePaused ? "已暂停" : audienceConnected ? "已连接" : "未连接"}`,
  ].join("\n");
}


// ---------- 9. 按键 ----------

// 用 e.code（物理键位）判断，所以开着中文输入法也能用
window.addEventListener("keydown", (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;   // 不拦截 Cmd+R 之类的快捷键

  if (e.code === "Space") {
    e.preventDefault();
    if (gameState === "start" && ready && song) startCountdown();
    else if (gameState === "live" && game.stateTime > 1) endLive();          // 主动下播
    else if (gameState === "ending" && game.stateTime > CONFIG.ENDING_LOCK_SECONDS) resetToStart();
  }
  if (e.code === "Escape" && gameState === "live") endLive();
  if (e.code === "KeyD") {
    debugOn = !debugOn;
    stage.classList.toggle("debugging", debugOn);
  }
  if (e.code === "KeyG" && gameState === "live") {
    addTraffic(CONFIG.BOOST.TRAFFIC);
    game.online += CONFIG.BOOST.ONLINE;
    game.rescue = true;         // 下一个判定至少 Good
    sendGift(currentDecay());
  }
  if (gameState === "start" && songList.length > 1) {
    if (e.code === "ArrowLeft") selectSong(songIndex - 1);
    if (e.code === "ArrowRight") selectSong(songIndex + 1);
  }
  if (e.code === "KeyR") resetToStart();
  if (e.code === "KeyL") switchLanguage();
  if (e.code === "KeyM") toggleAudiencePaused();
});
