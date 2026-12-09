// ============================================================
//  dance.js —— 跟跳玩法：选歌、音乐时钟、动作卡片轨道、示范主播、判定结果
//  判定算法在 judge.js，参数在 config.js 的 DANCE 和 JUDGE
// ============================================================

// ---------- 选歌 ----------

let songList = [];            // songs/index.json 里的关卡
let songIndex = 0;
let song = null;              // 当前关卡（加载完成后才有）
let songError = false;
let playerFrames = [];        // 玩家这一局的动作序列
let normalizePlayer = null;

const songPath = (folder, file) => "songs/" + encodeURIComponent(folder) + "/" + encodeURIComponent(file);

async function loadSongList() {
  try {
    const res = await fetch("songs/index.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("songs/index.json " + res.status);
    songList = (await res.json()).songs;
    if (!songList.length) throw new Error("songs/index.json 里没有关卡");
    selectSong(0);                                    // 每次打开都从列表第一首开始（顺序见 songs/index.json）
  } catch (err) {
    console.error("关卡列表读取失败", err);
    songError = true;
    refreshSongPicker();
  }
}

async function selectSong(index) {
  songIndex = (index + songList.length) % songList.length;
  const entry = songList[songIndex];
  song = null;
  songError = false;
  refreshSongPicker();
  try {
    const res = await fetch(songPath(entry.folder, "chart.json"), { cache: "no-cache" });
    if (!res.ok) throw new Error("chart.json " + res.status);
    const chart = await res.json();
    const [music, video] = await Promise.all([
      loadMusic(songPath(entry.folder, chart.music)),
      chart.video && CONFIG.DANCE.COACH_VIDEO ? loadCoachVideo(songPath(entry.folder, chart.video)) : null,
    ]);
    if (songList[songIndex] !== entry) return;        // 加载途中又换了歌
    stopCoachVideo();
    song = prepareSong(chart, music);
    if (video) song.video = { el: video, crop: chart.videoCrop || { x: 0, y: 0, w: 1, h: 1 }, flip: !!chart.videoFlip };
  } catch (err) {
    if (songList[songIndex] !== entry) return;
    console.error("关卡加载失败：" + entry.folder, err);
    songError = true;
  }
  refreshSongPicker();
}

function prepareSong(chart, music) {
  const full = music ? music.duration : chart.duration;
  const limit = CONFIG.DANCE.MAX_SONG_SECONDS;
  const seconds = limit > 0 ? Math.min(full, limit) : full;
  const frames = unpackFrames(chart.frames);
  const xs = frames.map((f) => f.r[0]).sort((a, b) => a - b);
  return {
    title: chart.title, bpm: chart.bpm, music, seconds, frames,
    centerX: xs[xs.length >> 1] || 0,                 // 示范主播平时站的位置
    moves: chart.moves.filter((m) => m.end <= seconds + 0.05).sort((a, b) => a.start - b.start),
  };
}

// 名字可以是 { zh, en }，没填英文就用中文
function localText(value) {
  return value ? value[lang] || value.zh || value.en || "" : "";
}

function refreshSongPicker() {
  const entry = songList[songIndex];
  $("song-title").textContent = entry ? localText(entry.title) : "";
  $("song-info").textContent = songError ? textOf("SONG_ERROR")
    : !song ? textOf("SONG_LOADING")
    : "";   // 时长 · 动作数 · BPM 这一行不显示了
  $("song-prev").hidden = $("song-next").hidden = songList.length < 2;
}

$("song-prev").addEventListener("click", () => { selectSong(songIndex - 1); $("song-prev").blur(); });
$("song-next").addEventListener("click", () => { selectSong(songIndex + 1); $("song-next").blur(); });


// 参考视频：静音播放，声音只走音乐时钟；加载失败就退回骨架
function loadCoachVideo(url) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  return new Promise((resolve) => {
    const give = (ok) => {
      clearTimeout(timer);
      video.onloadeddata = video.onerror = null;
      if (!ok) console.warn("参考视频加载失败，示范框改画骨架：" + url);
      resolve(ok ? video : null);
    };
    const timer = setTimeout(() => give(false), 15000);
    video.onloadeddata = () => give(true);
    video.onerror = () => give(false);
  });
}

function stopCoachVideo() {
  const v = song && song.video && song.video.el;
  if (!v) return;
  v.pause();
  v.playbackRate = 1;
  if (v.currentTime > 0) v.currentTime = 0;
}

// 让视频跟着 songTime() 走：差得少就微调播放速度追上，差太多直接跳过去
function syncCoachVideo(t) {
  const v = song.video.el;
  const target = lapTime(t) + CONFIG.DANCE.COACH_VIDEO_DELAY;
  const end = Math.min(song.seconds, (v.duration || Infinity) - 0.05);
  if (target < 0 || target >= end) {
    if (!v.paused) v.pause();
    const rest = Math.min(Math.max(target, 0), end);
    if (Math.abs(v.currentTime - rest) > 0.3 && !v.seeking) v.currentTime = rest;
    return;
  }
  const drift = v.currentTime - target;
  if (Math.abs(drift) > 0.3) {
    if (!v.seeking) v.currentTime = target;
    v.playbackRate = 1;
  } else {
    v.playbackRate = Math.min(Math.max(1 - drift * 0.8, 0.9), 1.1);
  }
  if (v.paused) v.play().catch(() => {});
}


// ---------- 音乐和时钟 ----------
// 整个玩法只认 songTime()：它跟着声卡走，所以卡片、示范和判定不会和音乐越走越偏。

const audioContext = new AudioContext();
let musicNode = null;
let musicGain = null;
let clockStart = 0;           // 歌曲第 0 秒对应的时钟读数

async function loadMusic(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + " " + res.status);
    return await audioContext.decodeAudioData(await res.arrayBuffer());
  } catch (err) {
    console.warn("音乐加载失败，这首歌会静音进行", err);
    return null;
  }
}

const rawClock = () => (audioContext.state === "running" ? audioContext.currentTime : performance.now() / 1000);
let clockIsAudio = true;

// 倒计时开始时就排好音乐，delay 秒后正好响起
async function scheduleMusic(delay) {
  stopMusic();
  const thisRound = game;
  clockIsAudio = true;
  clockStart = Infinity;
  // 个别浏览器不让出声：等半秒还没启动，就改用系统时钟，流程照走
  await Promise.race([audioContext.resume(), new Promise((r) => setTimeout(r, 500))]);
  if (game !== thisRound) return;                     // 等待期间被重置了
  clockIsAudio = audioContext.state === "running";
  clockStart = rawClock() + delay;
  if (!song.music || !clockIsAudio) return;
  musicGain = audioContext.createGain();
  const volume = CONFIG.DANCE.MUSIC_VOLUME;
  musicGain.gain.value = volume;
  if (CONFIG.DANCE.LOOP) {
    // 循环播放：放到 song.seconds 就跳回开头，和 lapTime() 一致
  } else if (song.seconds < song.music.duration - 0.1) {     // 歌被截断：最后 2 秒淡出
    musicGain.gain.setValueAtTime(volume, clockStart + Math.max(song.seconds - 2, 0));
    musicGain.gain.linearRampToValueAtTime(0, clockStart + song.seconds);
  }
  musicNode = audioContext.createBufferSource();
  musicNode.buffer = song.music;
  if (CONFIG.DANCE.LOOP) {
    musicNode.loop = true;
    musicNode.loopStart = 0;
    musicNode.loopEnd = Math.min(song.seconds, song.music.duration);
  }
  musicNode.connect(musicGain).connect(audioContext.destination);
  musicNode.start(clockStart);
}

function stopMusic() {
  if (musicNode) { musicNode.stop(); musicNode.disconnect(); musicNode = null; }
  stopCoachVideo();
}

// 现在听到的是歌曲第几秒。倒计时期间是负数
function songTime() {
  if (clockStart === Infinity) return -CONFIG.COUNTDOWN_SECONDS;
  const now = clockIsAudio ? audioContext.currentTime - (audioContext.outputLatency || 0) : performance.now() / 1000;
  return now - clockStart - CONFIG.DANCE.AUDIO_DELAY;
}

// 循环播放时，现在是这一遍歌的第几秒（不循环时就是 songTime 本身）
function lapTime(t) {
  if (!CONFIG.DANCE.LOOP || t < 0) return t;
  return t % song.seconds;
}

// 循环播放：卡片和判定用的动作表按需往后接下一遍
function extendMoves(t) {
  const L = song.seconds;
  const horizon = t + CONFIG.DANCE.CARD_LEAD + 1;
  while ((game.laps * L) <= horizon && (CONFIG.DANCE.LOOP || game.laps === 0)) {
    const offset = game.laps * L;
    for (const base of song.moves) {
      game.moves.push({ ...base, start: base.start + offset, end: base.end + offset, base, offset });
      game.cards.push(null);
    }
    game.laps++;
  }
}


// ---------- 记录玩家动作 ----------

// 每次识别到人就调用。t 是拍下这一帧时的歌曲时间
function recordPlayerFrame(pose, t) {
  if (gameState !== "live" && gameState !== "countdown") return;
  if (!normalizePlayer) {
    normalizePlayer = createNormalizer({ width: webcam.videoWidth, isCamera: true, minConfidence: CONFIG.MOTION.MIN_CONFIDENCE });
  }
  const frame = normalizePlayer(pose, t - CONFIG.DANCE.CAMERA_DELAY);
  const last = playerFrames.at(-1);
  if (!frame || (last && frame.t <= last.t)) return;
  // 手甩得快时画面糊，手腕手肘常常丢几帧：短暂丢失就沿用最后看到的位置，不算"没做动作"
  frame.seen = frame.p.map((pt, i) => (pt ? frame.t : last && last.seen ? last.seen[i] : -Infinity));
  if (last) {
    frame.p = frame.p.map((pt, i) => pt
      || (last.p[i] && frame.t - frame.seen[i] < CONFIG.DANCE.HOLD_LOST_SECONDS
        ? [last.p[i][0] + last.r[0] - frame.r[0], last.p[i][1] + last.r[1] - frame.r[1]]
        : null));
  }
  playerFrames.push(frame);
}


// ---------- 每局开始、每帧更新 ----------

function startDance() {
  playerFrames = [];
  normalizePlayer = null;
  $("track-cards").replaceChildren();
  $("judge-layer").replaceChildren();
  $("combo").classList.remove("show");
  game.moves = [];             // 这一局实际要跳的动作（循环时会一遍遍往后接）
  game.cards = [];
  game.laps = 0;
  game.nextMove = 0;
  extendMoves(0);
}

function updateDance() {
  const t = songTime();
  extendMoves(t);
  while (game.nextMove < game.moves.length && t >= game.moves[game.nextMove].end + CONFIG.JUDGE.TIME_TOLERANCE + CONFIG.DANCE.CAMERA_DELAY) {
    judgeNext();
  }
  updateTrack(t);
}

// 下播时，把已经跳完、还没来得及判的动作判掉；跳到一半的不算
function finishDance() {
  const t = songTime();
  while (game.nextMove < game.moves.length && game.moves[game.nextMove].end <= t) judgeNext();
}

function judgeNext() {
  const move = game.moves[game.nextMove];
  const result = judgeMove(song.frames, playerFrames, move.base, move.offset);
  // 新鲜感衰退：门槛按"整体 + 这个动作重复了几次"抬高
  const penalty = penaltyFor(move.base);
  result.rawRating = result.rating;
  result.rating = ratingFor(result.score, penalty);
  result.penalty = penalty;
  result.repeats = repeatsOf(move.base);
  game.seenMoves[moveKey(move.base)] = result.repeats + 1;
  if (game.firstPenalty === null) game.firstPenalty = penalty;
  game.lastPenalty = penalty;
  // 按过 G：识别出问题时的补救，这一个动作至少算 Good
  if (game.rescue) {
    const floor = CONFIG.JUDGE.RATINGS.find((r) => r.id === "GOOD");
    if (CONFIG.JUDGE.RATINGS.indexOf(result.rating) > CONFIG.JUDGE.RATINGS.indexOf(floor)) result.rating = floor;
    game.rescue = false;
  }
  game.nextMove++;
  applyJudgement(move, result);
}


// ---------- 判定 → 直播间 ----------

function applyJudgement(move, { score, rating, lag, distance, activity, rawRating, penalty, repeats }) {
  const J = CONFIG.JUDGE;
  const isGood = rating.keepsCombo;
  const isMiss = rating.id === "X";
  const decay = currentDecay();

  game.counts[rating.id]++;
  game.combo = isGood ? game.combo + 1 : 0;
  game.maxCombo = Math.max(game.maxCombo, game.combo);
  game.missStreak = isMiss ? game.missStreak + 1 : 0;
  game.points += rating.points * (move.gold ? J.GOLD_POINTS : 1);
  game.fullPoints += J.RATINGS[0].points * (move.gold ? J.GOLD_POINTS : 1);
  game.lastJudge = { name: localText(move.name), score, rating: rating.id, rawRating: rawRating && rawRating.id, penalty, repeats, lag, distance, activity };

  // 每次判定换算成流量。除以动作总数，所以歌长歌短、切得粗细，总量都差不多
  addTraffic(CONFIG.TRAFFIC.PER_SONG / song.moves.length * rating.traffic * (move.gold ? J.GOLD_TRAFFIC : 1) * decay);

  // 热度决定在线人数往哪走；连续 X 时观众直接流失
  game.heat += (rating.traffic - game.heat) * 0.5;
  if (game.missStreak >= J.MISS_STREAK) game.online *= 1 - CONFIG.TRAFFIC.MISS_LEAVE;

  // 弹幕马上反应
  game.mood = isGood ? "hard" : isMiss ? "lazy" : game.mood;
  let tier = null;
  if (move.gold && rating.id === "PERFECT") tier = "gold";
  else if (game.missStreak >= J.MISS_STREAK) tier = "streak";
  else if (isGood && game.combo >= J.COMBO_STEP && game.combo % J.COMBO_STEP === 0) tier = "combo";
  else if (rating.id === "PERFECT") tier = "perfect";
  else if (repeats > 0 && Math.random() < boredChance() + 0.15) tier = "bored";   // 又是这个动作
  else if (isMiss) tier = "lazy";
  else if (isGood) tier = "hard";
  // 后期观众看腻了：普通的好评也会变成冷淡
  if (["perfect", "hard"].includes(tier) && isLatePhase() && Math.random() < CONFIG.DANMU.LATE_RATIO) tier = "late";
  if (tier) {
    showDanmu(pickDanmu(tier).replace("{n}", game.combo || game.missStreak));
    game.danmuWait = Math.max(game.danmuWait, 0.8);
  }

  // 礼物
  if (move.gold && rating.id === "PERFECT") goldCelebration(decay);
  else if (Math.random() < rating.gift) tryGift(decay);

  showRating(rating, move);
  markCard(game.nextMove - 1, rating);
}

// 星级：得分占满分的比例
function starCount() {
  const ratio = game.fullPoints ? game.points / game.fullPoints : 0;   // 只算真正判过的动作
  return CONFIG.JUDGE.STARS.filter((need) => ratio >= need).length;
}


// ---------- 判定大字和特效 ----------

// 弹在玩家头顶；看不到人就弹在画面中间
function showRating(rating, move) {
  let x = 50;
  let y = 34;
  const head = currentPose && seesPlayer() && currentPose.nose;
  if (isReliable(head)) {
    const at = toCanvas(head, coverFit());
    x = Math.min(Math.max(at.x / CANVAS_W * 100, 36), 54);   // 不挡示范主播
    y = Math.min(Math.max(at.y / CANVAS_H * 100 - 6, 22), 50);
  }
  const el = document.createElement("div");
  el.className = "rating rating-" + rating.id + (move.gold ? " gold" : "");
  el.style.left = x + "%";
  el.style.top = y + "%";
  el.style.color = rating.color;
  el.textContent = rating.label;
  if (move.gold && rating.keepsCombo) {
    const tag = document.createElement("small");
    tag.textContent = "GOLD MOVE";
    el.append(tag);
  }
  $("judge-layer").replaceChildren();
  addTemporary($("judge-layer"), el);

  $("combo").classList.toggle("show", game.combo >= 2);
  $("combo-count").textContent = game.combo;
  if (game.combo >= 2) $("combo").animate([{ transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 250, easing: "ease-out" });

  if (move.gold && rating.keepsCombo) {
    const burst = document.createElement("div");
    burst.className = "gold-burst";
    addTemporary($("judge-layer"), burst);
  }
}

// Gold Move 拿到 Perfect：全屏礼物雨
function goldCelebration(decay) {
  const gifts = CONFIG.GIFTS.LIST;
  for (let i = 0; i < CONFIG.DANCE.GOLD_RAIN_COUNT; i++) {
    const drop = document.createElement("div");
    drop.className = "drop";
    drop.textContent = gifts[i % gifts.length].icon;
    drop.style.left = Math.random() * 96 + "%";
    drop.style.fontSize = `calc(var(--u) * ${3 + Math.random() * 4})`;
    drop.style.animationDelay = Math.random() * 1.6 + "s";
    addTemporary($("effects"), drop);
  }
  sendGift(decay);
}


// ---------- 卡片轨道 ----------
// 卡片从右边滑向判定线，到线上的那一刻就是动作开始的时刻；动作进行中停在线上。

function updateTrack(t) {
  const lead = CONFIG.DANCE.CARD_LEAD;
  let current = null;
  game.moves.forEach((move, i) => {
    if (i < game.nextMove - 20) return;               // 很早以前的动作，卡片早就移走了
    const visible = t > move.start - lead && t < move.end + 0.6;
    let el = game.cards[i];
    if (!visible) {
      if (el) { el.remove(); game.cards[i] = null; }
      return;
    }
    if (!el) el = game.cards[i] = createCard(move);
    const ahead = Math.max(move.start - t, 0) / lead;  // 1 = 刚从边缘出现，0 = 到线
    el.style.transform = `translateX(calc(var(--track) * ${ahead}))`;
    const playing = t >= move.start && t < move.end;
    el.classList.toggle("playing", playing);
    el.classList.toggle("passed", t >= move.end);
    if (playing) {
      current = move;
      el.style.setProperty("--done", (t - move.start) / (move.end - move.start));
    }
  });
  const shown = current || game.moves.find((m) => m.start > t && m.start - t < lead);
  $("move-name").textContent = shown ? localText(shown.name) : "";
  $("move-hint").textContent = shown ? localText(shown.hint) : "";
  $("move-now").classList.toggle("gold", Boolean(shown && shown.gold));
  game.goldNow = Boolean(current && current.gold);
}

function createCard(move) {
  const el = document.createElement("div");
  el.className = move.gold ? "card gold" : "card";
  if (move.card) {
    const img = document.createElement("img");
    img.src = move.card;
    img.alt = "";
    el.append(img);
  }
  const name = document.createElement("span");
  name.textContent = localText(move.name);
  el.append(name);
  $("track-cards").append(el);
  return el;
}

function markCard(i, rating) {
  if (game.cards[i]) game.cards[i].style.borderColor = rating.color;
}


// ---------- 霓虹骨架：玩家和示范主播 ----------

const jointSpeed = JOINTS.map(() => 0);   // 各关节刚测到的速度（肩宽/秒）
const jointHeat = JOINTS.map(() => 0);    // 平滑后的热度 0 ~ 1，画图用它
let lastJoints = [];

// 每次识别后调用，算每个关节的速度。seconds 是距上次识别多久
function measureJointSpeeds(pose, seconds) {
  const now = JOINTS.map((name) => (pose && isReliable(pose[name]) ? [pose[name].x, pose[name].y] : null));
  now.forEach((pt, i) => {
    const before = lastJoints[i];
    const speed = pt && before && bodyScale && seconds < 0.5 ? gap(pt, before) / bodyScale / seconds : 0;
    jointSpeed[i] = speed < CONFIG.MOTION.MAX_SPEED ? speed : 0;   // 太快的是识别跳点
  });
  lastJoints = now;
}

// 每帧调用：亮得快、暗得慢，所以猛甩一下会有余辉
function updateJointHeat(dt) {
  const N = CONFIG.NEON;
  jointSpeed.forEach((speed, i) => {
    const moving = seesPlayer() ? speed : 0;
    const target = Math.min(Math.max((moving - N.SLOW_SPEED) / (N.FAST_SPEED - N.SLOW_SPEED), 0), 1);
    const time = target > jointHeat[i] ? N.RISE_SECONDS : N.FADE_SECONDS;
    jointHeat[i] += (target - jointHeat[i]) * (1 - Math.exp(-dt / Math.max(time, 0.001)));
  });
}

function drawPlayerNeon(fit) {
  if (!currentPose || !seesPlayer()) return;
  // 直接用识别到的像素位置画，保证贴在玩家身上
  const points = JOINTS.map((name) => {
    const k = currentPose[name];
    if (!isReliable(k)) return null;
    const at = toCanvas(k, fit);
    return [at.x, at.y];
  });
  drawHeatFigure(drawingContext, points, jointHeat, {
    unit: Math.max(bodyScale * fit.scaleBy, 20), color: CONFIG.DANCE.PLAYER_COLOR, style: CONFIG.NEON,
  });
}

function drawCoach() {
  const box = CONFIG.DANCE.COACH_BOX;                   // 在 1280×720 画布里的位置
  const ctx = drawingContext;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 22);
  ctx.fillStyle = "rgba(18, 4, 34, 0.74)";
  ctx.fill();
  ctx.clip();
  const now = songTime();
  const t = Math.min(Math.max(lapTime(now), 0), song.seconds);
  const video = song.video;
  if (video) {
    syncCoachVideo(now);
    drawCoachVideo(ctx, box, video);
  }
  const frame = (!video || CONFIG.DANCE.COACH_VIDEO_SKELETON) && poseAt(song.frames, t, 3);   // 识别断档时，3 秒以内自动补间
  if (frame) {
    const unit = 54 * box.h / 392;
    const shift = Math.min(Math.max(frame.r[0] - song.centerX, -0.45), 0.45);
    drawNeonFigure(ctx, frame, {
      x: box.x + box.w / 2 + shift * unit, y: box.y + box.h * 0.585, unit,
      color: game.goldNow ? CONFIG.DANCE.GOLD_COLOR : CONFIG.DANCE.COACH_COLOR,
    });
  }
  ctx.restore();
  // 边框最后画，不会被视频盖住；Gold Move 期间变金色
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 22);
  ctx.lineWidth = 3;
  ctx.strokeStyle = game.goldNow ? CONFIG.DANCE.GOLD_COLOR : CONFIG.DANCE.COACH_COLOR;
  ctx.stroke();
}


// 视频在框里的摆放：返回 { x, y, w, h } = 裁剪区域画到画布上的位置
function coachVideoRect(box, video) {
  const { el, crop } = video;
  const sw = crop.w * el.videoWidth, sh = crop.h * el.videoHeight;
  const scale = (CONFIG.DANCE.COACH_VIDEO_FIT === "cover" ? Math.max : Math.min)(box.w / sw, box.h / sh);
  const w = sw * scale, h = sh * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h, sx: crop.x * el.videoWidth, sy: crop.y * el.videoHeight, sw, sh };
}

function drawCoachVideo(ctx, box, video) {
  if (video.el.readyState < 2) return;
  const r = coachVideoRect(box, video);
  ctx.save();
  if (video.flip) {                                    // 录制时勾了"示范左右翻转"
    ctx.translate(box.x * 2 + box.w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video.el, r.sx, r.sy, r.sw, r.sh, r.x, r.y, r.w, r.h);
  ctx.restore();
}

// ---------- 结算 ----------

function showResults() {
  const stars = starCount();
  $("end-stars").replaceChildren(...CONFIG.JUDGE.STARS.map((_, i) => {
    const el = document.createElement("i");
    el.className = i < stars ? "on" : "";
    el.style.animationDelay = 0.4 + i * 0.18 + "s";
    el.textContent = "★";
    return el;
  }));
  const cell = (label, value, color) => {
    const box = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = value;
    const s = document.createElement("span");
    s.textContent = label;
    s.style.color = color;
    box.append(s, b);
    return box;
  };
  $("end-ratings").replaceChildren(
    ...CONFIG.JUDGE.RATINGS.map((r) => cell(r.label, game.counts[r.id], r.color)),
    cell(textOf("MAX_COMBO"), game.maxCombo, "#ffffff"),
  );
}

loadSongList();
