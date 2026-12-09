// ============================================================
//  record.js —— 编舞录制工具。用法见「录制说明.md」
//    1. 通用        2. 识别：视频    3. 识别：摄像头   4. 编辑器数据
//    5. 播放和预览  6. 时间轴        7. 面板和按键     8. 保存
// ============================================================

// ---------- 1. 通用 ----------

const $ = (id) => document.getElementById(id);
const CHART_FPS = 20;                // 关卡文件里每秒存几帧动作
const MIN_MOVE = 0.4;                // 一段动作最短几秒
let detector = null;
let job = null;                      // 正在准备或进行的识别任务
let project = null;                  // 正在编辑的关卡
let dirty = false;                   // 有没有还没保存的修改

function say(text, isError = false) {
  $("message").textContent = text;
  $("message").className = isError ? "error" : "";
}

function showSection(id) {
  for (const name of ["source", "capture", "editor"]) $(name).hidden = name !== id;
}

const cleanName = (file) => file.name.replace(/\.[^.]+$/, "");
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

// 录制不赶时间，用最准的单人模型；平滑在录完后统一做，所以这里关掉
async function loadDetector() {
  if (detector) return;
  if (typeof ml5 === "undefined") throw new Error("ml5.js 没有加载成功，请检查网络后刷新");
  say("正在加载动作识别模型，第一次会久一点…");
  detector = await ml5.bodyPose("MoveNet", { modelType: "SINGLEPOSE_THUNDER", enableSmoothing: false });
  say("");
}

// 在识别画面上叠骨架，方便确认认对了人
function drawDetected(ctx, pose, offsetX = 0, offsetY = 0, ratio = 1, mirrorWidth = 0) {
  if (!pose) return;
  const unit = 40 * ctx.canvas.width / 640;
  const p = JOINTS.map((name) => {
    const k = pose[name];
    if (!k || k.confidence < CONFIG.MOTION.MIN_CONFIDENCE) return null;
    const x = offsetX + k.x * ratio;
    return [(mirrorWidth ? mirrorWidth - x : x) / unit, (offsetY + k.y * ratio) / unit];
  });
  drawNeonFigure(ctx, { p }, { x: 0, y: 0, unit, color: CONFIG.DANCE.COACH_COLOR });
}


// ---------- 2. 识别：视频 ----------

$("video-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  say("正在读取视频…");
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  video.src = URL.createObjectURL(file);
  try {
    await new Promise((ok, fail) => {
      video.onloadeddata = ok;
      video.onerror = () => fail(new Error("这个视频浏览器打不开，请转成 MP4（H.264）再试"));
    });
    let mono;
    try {
      mono = await decodeMono(file);
    } catch {
      throw new Error("读不到视频里的声音。请换一个带声音的 MP4，或改用「对着摄像头跳」");
    }
    job = { kind: "video", video, file, mono, duration: mono.length / AUDIO_RATE, title: cleanName(file), box: null, cancelled: false };
    $("capture-title").textContent = "提取动作";
    $("capture-help").textContent = "画面里不止一个人？先在画面上拖一个框，框住要学的那个人（包括手臂伸开的范围），只识别框里的部分。";
    openCapture(video.videoWidth, video.videoHeight);
    drawVideoStill();
    say("");
  } catch (err) {
    say(err.message, true);
  }
});

function openCapture(width, height) {
  const canvas = $("capture-canvas");
  const ratio = Math.min(960 / Math.max(width, height), 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  $("capture-progress").value = 0;
  $("capture-state").textContent = "";
  $("capture-count").textContent = "";
  $("capture-start").hidden = false;
  $("capture-start").disabled = false;
  $("capture-stop").hidden = true;
  showSection("capture");
}

function drawVideoStill(pose, area, ratio) {
  const canvas = $("capture-canvas");
  const ctx = canvas.getContext("2d");
  ctx.drawImage(job.video, 0, 0, canvas.width, canvas.height);
  const k = canvas.width / job.video.videoWidth;
  if (pose) drawDetected(ctx, pose, area.x * k, area.y * k, k / ratio);
  if (job.box) {
    const b = job.box;
    ctx.fillStyle = "rgba(0, 0, 0, .55)";
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.rect(b.x, b.y, b.w, b.h);
    ctx.fill("evenodd");
    ctx.strokeStyle = "#ffd21f";
    ctx.lineWidth = 3;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
  }
}

// 在画面上拖出识别框（坐标是画布像素）
$("capture-canvas").addEventListener("pointerdown", (e) => {
  if (!job || job.kind !== "video" || job.running) return;
  const canvas = $("capture-canvas");
  const at = (ev) => {
    const r = canvas.getBoundingClientRect();
    return { x: clamp((ev.clientX - r.left) / r.width, 0, 1) * canvas.width, y: clamp((ev.clientY - r.top) / r.height, 0, 1) * canvas.height };
  };
  const a = at(e);
  canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (ev) => {
    const b = at(ev);
    job.box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
    drawVideoStill();
  };
  canvas.onpointerup = () => {
    canvas.onpointermove = canvas.onpointerup = null;
    if (!job.box || job.box.w < 30 || job.box.h < 30) job.box = null;    // 单击 = 取消框选
    drawVideoStill();
  };
});

// 逐帧跳着识别，不受电脑快慢影响，时间戳就是视频时间
async function extractFromVideo() {
  const { video } = job;
  const thisJob = job;
  const k = video.videoWidth / $("capture-canvas").width;
  const area = job.box
    ? { x: job.box.x * k, y: job.box.y * k, w: job.box.w * k, h: job.box.h * k }
    : { x: 0, y: 0, w: video.videoWidth, h: video.videoHeight };
  const ratio = Math.min(640 / Math.max(area.w, area.h), 1);
  const input = document.createElement("canvas");
  input.width = Math.round(area.w * ratio);
  input.height = Math.round(area.h * ratio);
  const inputCtx = input.getContext("2d", { willReadFrequently: true });
  const normalize = createNormalizer({ width: input.width, isCamera: false, minConfidence: CONFIG.MOTION.MIN_CONFIDENCE });
  const frames = [];
  const total = Math.floor(job.duration * CHART_FPS);
  const startedAt = performance.now();

  for (let i = 0; i <= total; i++) {
    if (thisJob.cancelled) return;
    if (thisJob.stopped) break;
    const t = i / CHART_FPS;
    if (!await seekTo(video, t + 0.001)) break;        // 声音比画面长：到头了
    inputCtx.drawImage(video, area.x, area.y, area.w, area.h, 0, 0, input.width, input.height);
    const [pose] = await detector.detect(input);
    const frame = pose && normalize(pose, t);
    if (frame) frames.push(frame);
    if (i % 3 === 0) {
      drawVideoStill(pose, area, ratio);
      $("capture-progress").value = i / total;
      const left = (performance.now() - startedAt) / (i + 1) * (total - i) / 1000;
      $("capture-state").textContent = `${t.toFixed(1)} / ${job.duration.toFixed(1)} 秒，大约还要 ${Math.ceil(left)} 秒。认到人的画面：${Math.round(frames.length / (i + 1) * 100)}%`;
    }
  }
  if (thisJob.cancelled) return;
  // 原视频也存进关卡，游戏里的示范框直接播放它；框选过就只显示框里那一块
  const crop = { x: area.x / video.videoWidth, y: area.y / video.videoHeight, w: area.w / video.videoWidth, h: area.h / video.videoHeight };
  finishCapture(frames, video, encodeWav(job.mono), "music.wav", referenceVideo(job.file, crop));
}

function seekTo(video, t) {
  if (Number.isFinite(video.duration) && t > video.duration) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => done(false), 4000);
    const done = (ok) => { clearTimeout(timer); video.onseeked = null; resolve(ok); };
    video.onseeked = () => done(true);
    video.currentTime = t;
  });
}


// ---------- 3. 识别：摄像头 ----------

$("music-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  say("正在打开音乐和摄像头…");
  try {
    let mono;
    try { mono = await decodeMono(file); } catch { throw new Error("这个音乐文件打不开，请换成 MP3、M4A 或 WAV"); }
    const audio = new Audio(URL.createObjectURL(file));
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
    } catch { throw new Error("摄像头打不开：请允许权限，并关掉其他正在用摄像头的程序"); }
    const cam = $("webcam");
    cam.srcObject = stream;
    await cam.play();
    cam.width = cam.videoWidth;                        // ml5 按这两个属性换算坐标
    cam.height = cam.videoHeight;
    const extension = (file.name.match(/\.(\w+)$/) || [, "mp3"])[1].toLowerCase();
    job = { kind: "camera", audio, mono, duration: mono.length / AUDIO_RATE, title: cleanName(file), file, musicName: "music." + extension, stream, cancelled: false };
    $("capture-title").textContent = "对着摄像头跳";
    $("capture-help").textContent = "站到能看见膝盖以上的位置。点开始后倒数 3 秒，音乐响起就跳，歌放完自动结束。建议戴耳机或把音响放近一点。";
    openCapture(cam.videoWidth, cam.videoHeight);
    say("");
    await loadDetector();
    cameraLoop(job);
  } catch (err) {
    say(err.message, true);
  }
});

// 打开摄像头后就一直识别，方便找站位；开始录制后才记录
async function cameraLoop(thisJob) {
  const cam = $("webcam");
  const canvas = $("capture-canvas");
  const ctx = canvas.getContext("2d");
  const normalize = createNormalizer({ width: cam.videoWidth, isCamera: true, minConfidence: CONFIG.MOTION.MIN_CONFIDENCE });
  thisJob.frames = [];
  let lastVideoTime = -1;
  while (!thisJob.cancelled && !thisJob.done) {
    await new Promise(requestAnimationFrame);
    if (cam.currentTime === lastVideoTime) continue;
    lastVideoTime = cam.currentTime;
    const t = thisJob.audio.currentTime - CONFIG.DANCE.CAMERA_DELAY;     // 摄像头画面比声音慢一点
    let pose = null;
    try { [pose] = await detector.detect(cam); } catch (err) { console.warn("识别出错，跳过这一帧", err); }
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(cam, 0, 0, canvas.width, canvas.height);
    ctx.restore();
    drawDetected(ctx, pose, 0, 0, canvas.width / cam.videoWidth, canvas.width);
    if (!thisJob.running || thisJob.audio.paused) continue;
    const frame = pose && t >= 0 && normalize(pose, t);
    if (frame && (!thisJob.frames.length || t > thisJob.frames.at(-1).t)) thisJob.frames.push(frame);
    $("capture-progress").value = thisJob.audio.currentTime / thisJob.duration;
    $("capture-state").textContent = `${thisJob.audio.currentTime.toFixed(1)} / ${thisJob.duration.toFixed(1)} 秒`;
  }
}

async function recordFromCamera() {
  const thisJob = job;
  for (let n = 3; n > 0; n--) {
    $("capture-count").textContent = n;
    await new Promise((r) => setTimeout(r, 1000));
    if (thisJob.cancelled) return;
  }
  $("capture-count").textContent = "";
  thisJob.audio.currentTime = 0;
  await thisJob.audio.play();
  await new Promise((resolve) => {
    thisJob.audio.onended = resolve;
    thisJob.stopNow = resolve;
  });
  if (thisJob.cancelled) return;
  thisJob.audio.pause();
  thisJob.done = true;
  thisJob.stream.getTracks().forEach((track) => track.stop());
  finishCapture(thisJob.frames, thisJob.audio, thisJob.file, thisJob.musicName);
}

$("capture-start").addEventListener("click", async () => {
  $("capture-start").disabled = true;
  try {
    await loadDetector();
    job.running = true;
    $("capture-start").hidden = true;
    $("capture-stop").hidden = false;
    await (job.kind === "video" ? extractFromVideo() : recordFromCamera());
  } catch (err) {
    console.error(err);
    say("识别中断：" + err.message, true);
    if (job) { job.running = false; $("capture-start").hidden = $("capture-start").disabled = false; $("capture-stop").hidden = true; }
  }
});
$("capture-stop").addEventListener("click", () => { job.stopped = true; if (job.stopNow) job.stopNow(); });
$("capture-cancel").addEventListener("click", () => {
  job.cancelled = true;
  if (job.stopNow) job.stopNow();
  if (job.audio) job.audio.pause();
  if (job.stream) job.stream.getTracks().forEach((track) => track.stop());
  job = null;
  say("");
  showSection("source");
});

// 参考视频：原文件 + 显示范围（0~1 的比例）
function referenceVideo(file, crop) {
  const ext = (file.name.match(/\.(mp4|m4v|mov|webm)$/i) || [".mp4"])[0].toLowerCase();
  return { blob: file, name: "video" + ext, crop };
}

function finishCapture(rawFrames, media, musicBlob, musicName, video = null) {
  const frames = cleanFrames(rawFrames, job.duration, CHART_FPS);
  if (frames.length < CHART_FPS) {
    say("几乎没有识别到人。请换一段更清楚的视频，或者框选出要学的那个人", true);
    $("capture-start").hidden = $("capture-start").disabled = false;
    $("capture-stop").hidden = true;
    job.running = job.stopped = false;
    return;
  }
  openEditor({ title: { zh: job.title, en: "" }, media, mono: job.mono, duration: job.duration, frames, beats: [], bpm: 0, moves: [], musicBlob, musicName, video });
  job = null;
  dirty = true;
  say("动作提取完成。先定好节拍，再切动作");
}


// ---------- 4. 编辑器数据 ----------

function openEditor(data) {
  project = { video: null, ...data, peaks: wavePeaks(data.mono), selected: null, loop: null, flipped: !!data.flipped };
  const xs = project.frames.map((f) => f.r[0]).sort((a, b) => a - b);
  project.centerX = xs[xs.length >> 1];
  $("media-holder").replaceChildren(project.media);
  project.media.controls = false;
  project.media.currentTime = 0;
  $("song-zh").value = data.title.zh || "";
  $("song-en").value = data.title.en || "";
  $("flip").checked = project.flipped;
  refreshVideoState();
  $("bpm").value = data.bpm ? +data.bpm.toFixed(2) : "";
  view.scroll = 0;
  showSection("editor");
  selectMove(null);
}

function touch() { dirty = true; refreshSummary(); }

function refreshSummary() {
  const { moves } = project;
  const gold = moves.filter((m) => m.gold).length;
  const unnamed = moves.filter((m) => !m.name.zh).length;
  $("summary").textContent = `${moves.length} 段动作，${gold} 个 Gold Move` + (unnamed ? `，${unnamed} 段还没起名` : "");
}

function newMove(start, end) {
  const move = { start, end, name: { zh: "", en: "" }, hint: { zh: "", en: "" }, gold: false };
  project.moves.push(move);
  project.moves.sort((a, b) => a.start - b.start);
  return move;
}

function updateCard(move) {
  move.card = buildCard(project.frames, move);
}

// 吸附到最近的节拍；没有节拍或关掉吸附时原样返回
function snap(t) {
  if (!$("snap").checked || !project.beats.length) return t;
  const near = project.beats.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
  const beat = project.bpm ? 60 / project.bpm : 0.5;
  return Math.abs(near - t) <= beat * 0.6 ? near : t;
}

// 均匀节拍：从 first 往前往后铺满整首歌
function fillBeats(bpm, first) {
  const beat = 60 / bpm;
  const beats = [];
  for (let t = first % beat; t <= project.duration; t += beat) beats.push(t);
  project.beats = beats;
  project.bpm = bpm;
  $("bpm").value = +bpm.toFixed(2);
  touch();
}


// ---------- 5. 播放和预览 ----------

const isPlaying = () => project && !project.media.paused;

function play() {
  if (project.media.currentTime >= project.duration - 0.05) project.media.currentTime = 0;
  project.media.playbackRate = Number($("speed").value);
  project.media.play();
}

function pause() { project.media.pause(); project.loop = null; }

function seek(t) { project.media.currentTime = clamp(t, 0, project.duration - 0.01); }

function drawPreview() {
  const canvas = $("preview-canvas");
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0c0710";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const t = project.media.currentTime;
  const frame = poseAt(project.frames, t, 1);
  const move = project.moves.find((m) => t >= m.start && t < m.end);
  if (frame) {
    const shift = clamp(frame.r[0] - project.centerX, -1.5, 1.5);
    drawNeonFigure(ctx, frame, { x: canvas.width / 2 + shift * 85, y: canvas.height * 0.6, unit: 85, color: move && move.gold ? CONFIG.DANCE.GOLD_COLOR : CONFIG.DANCE.COACH_COLOR });
  }
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 26px 'PingFang SC', sans-serif";
  ctx.fillText(move ? move.name.zh || "（未命名）" : frame ? "" : "这一刻没有识别到人", 46, 38);
  // 示范主播是照镜子的：屏幕右边 = 玩家的右手
  ctx.font = "18px 'PingFang SC', sans-serif";
  ctx.fillStyle = "#b9a9c8";
  ctx.fillText("玩家左手边", 46, canvas.height - 16);
  ctx.textAlign = "right";
  ctx.fillText("玩家右手边", canvas.width - 46, canvas.height - 16);
  ctx.textAlign = "left";
}

function tick() {
  requestAnimationFrame(tick);
  if (!project || $("editor").hidden) return;
  const { media, loop } = project;
  if (loop && media.currentTime >= loop.end) media.currentTime = loop.start;
  if (!media.paused && media.currentTime >= project.duration) pause();
  const t = media.currentTime;
  $("time").textContent = `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
  $("play").textContent = media.paused ? "播放" : "暂停";
  if (!media.paused) {                                 // 播放头快出屏幕时自动翻页
    const x = timeToX(t);
    if (x > view.width - 60 || x < 0) view.scroll = Math.max(t - 60 / view.zoom, 0);
  }
  drawPreview();
  drawTimeline();
}


// ---------- 6. 时间轴 ----------

const view = { scroll: 0, zoom: 60, width: 0 };        // scroll：最左边是第几秒；zoom：每秒多少像素
const LANE = { wave: 24, waveEnd: 124, moves: 134, end: 206 };
const timeToX = (t) => (t - view.scroll) * view.zoom;
const xToTime = (x) => clamp(view.scroll + x / view.zoom, 0, project.duration);

function scrollTo(t) {
  view.scroll = clamp(t, 0, Math.max(project.duration - view.width / view.zoom, 0));
}

const cardImages = new Map();
function cardImage(src) {
  if (!cardImages.has(src)) { const img = new Image(); img.src = src; cardImages.set(src, img); }
  return cardImages.get(src);
}

function drawTimeline() {
  const canvas = $("timeline");
  const dpr = devicePixelRatio || 1;
  view.width = canvas.clientWidth;
  if (canvas.width !== Math.round(view.width * dpr)) { canvas.width = Math.round(view.width * dpr); canvas.height = Math.round(canvas.clientHeight * dpr); }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, view.width, 216);
  const from = view.scroll;
  const to = view.scroll + view.width / view.zoom;

  // 秒数刻度
  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#b9a9c8";
  const step = view.zoom > 90 ? 1 : view.zoom > 30 ? 2 : 5;
  for (let s = Math.ceil(from / step) * step; s <= Math.min(to, project.duration); s += step) {
    ctx.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, timeToX(s) + 3, 15);
    ctx.fillRect(timeToX(s), 4, 1, 14);
  }
  // 没识别到人的区间标红
  ctx.fillStyle = "rgba(255, 60, 80, .28)";
  let last = -1 / CHART_FPS;
  for (const f of [...project.frames, { t: project.duration }]) {
    if (f.t - last > 0.35 && f.t > from && last < to) ctx.fillRect(timeToX(last), LANE.wave, (f.t - last) * view.zoom, LANE.waveEnd - LANE.wave);
    last = f.t;
  }
  // 波形
  ctx.fillStyle = "#2fb7c4";
  const mid = (LANE.wave + LANE.waveEnd) / 2;
  for (let x = 0; x < view.width; x++) {
    const a = Math.floor((view.scroll + x / view.zoom) * 200);
    const b = Math.max(Math.floor((view.scroll + (x + 1) / view.zoom) * 200), a + 1);
    let v = 0;
    for (let i = a; i < b && i < project.peaks.length; i++) v = Math.max(v, project.peaks[i]);
    ctx.fillRect(x, mid - v * 48, 1, Math.max(v * 96, 1));
  }
  // 节拍线：每 4 拍一条亮的
  project.beats.forEach((t, i) => {
    if (t < from || t > to) return;
    ctx.fillStyle = i % 4 === 0 ? "rgba(255, 210, 31, .9)" : "rgba(255, 210, 31, .35)";
    ctx.fillRect(timeToX(t), LANE.wave, 1, LANE.end - LANE.wave);
  });
  // 动作
  for (const m of [...project.moves, ...(drag && drag.draft ? [drag.draft] : [])]) {
    if (m.end < from || m.start > to) continue;
    const x = timeToX(m.start);
    const w = (m.end - m.start) * view.zoom;
    ctx.fillStyle = m.gold ? "#c99700" : "#6a2bd9";
    ctx.beginPath();
    ctx.roundRect(x + 1, LANE.moves, w - 2, LANE.end - LANE.moves, 7);
    ctx.fill();
    ctx.lineWidth = m === project.selected ? 3 : 1;
    ctx.strokeStyle = m === project.selected ? "#ffffff" : "#b792ff";
    ctx.stroke();
    ctx.save();
    ctx.clip();
    if (m.card && w > 60) {
      const img = cardImage(m.card);
      if (img.complete && img.naturalWidth) ctx.drawImage(img, x + 3, LANE.moves + 5, 58, 62);
    }
    ctx.fillStyle = "#fff";
    ctx.font = "700 13px 'PingFang SC', sans-serif";
    ctx.fillText(m.name.zh || "未命名", x + (w > 60 ? 62 : 5), LANE.moves + 20);
    ctx.restore();
  }
  // 播放头
  ctx.fillStyle = "#ff4b5c";
  ctx.fillRect(timeToX(project.media.currentTime) - 1, 0, 2, 216);
}

let drag = null;

// 这一段前后能伸展到哪（不和邻居重叠）
function limitsFor(move, at) {
  const others = project.moves.filter((m) => m !== move);
  return {
    lo: Math.max(0, ...others.filter((m) => m.end <= at + 0.001).map((m) => m.end)),
    hi: Math.min(project.duration, ...others.filter((m) => m.start >= at - 0.001).map((m) => m.start)),
  };
}

$("timeline").addEventListener("pointerdown", (e) => {
  const canvas = $("timeline");
  canvas.setPointerCapture(e.pointerId);
  const t = xToTime(e.offsetX);
  if (e.offsetY < LANE.moves - 4) {
    project.loop = null;
    drag = { kind: "seek" };
    seek(t);
    return;
  }
  const hit = project.moves.find((m) => t >= m.start - 4 / view.zoom && t <= m.end + 4 / view.zoom);
  if (!hit) {
    const limits = limitsFor(null, t);
    drag = { kind: "create", from: clamp(snap(t), limits.lo, limits.hi), limits };
    selectMove(null);
    return;
  }
  selectMove(hit);
  const edge = Math.min(9 / view.zoom, (hit.end - hit.start) / 3);
  const kind = t < hit.start + edge ? "start" : t > hit.end - edge ? "end" : "move";
  drag = { kind, move: hit, grab: t - hit.start, limits: limitsFor(hit, (hit.start + hit.end) / 2), changed: false };
});

$("timeline").addEventListener("pointermove", (e) => {
  if (!project) return;
  if (!drag) {
    const t = xToTime(e.offsetX);
    const edge = project.moves.some((m) => Math.min(Math.abs(t - m.start), Math.abs(t - m.end)) < 8 / view.zoom);
    $("timeline").style.cursor = e.offsetY < LANE.moves - 4 ? "text" : edge ? "ew-resize" : "default";
    return;
  }
  const t = xToTime(e.offsetX);
  const { limits, move } = drag;
  if (drag.kind === "seek") { seek(t); return; }
  if (drag.kind === "create") {
    const a = drag.from;
    const b = clamp(snap(t), limits.lo, limits.hi);
    drag.draft = Math.abs(a - b) >= MIN_MOVE ? { start: Math.min(a, b), end: Math.max(a, b), name: { zh: "新动作" } } : null;
    return;
  }
  const before = move.start + "/" + move.end;
  if (drag.kind === "start") move.start = clamp(snap(t), limits.lo, move.end - MIN_MOVE);
  if (drag.kind === "end") move.end = clamp(snap(t), move.start + MIN_MOVE, limits.hi);
  if (drag.kind === "move") {
    const length = move.end - move.start;
    move.start = clamp(snap(t - drag.grab), limits.lo, limits.hi - length);
    move.end = move.start + length;
  }
  if (move.start + "/" + move.end !== before) drag.changed = true;
});

$("timeline").addEventListener("pointerup", () => {
  if (!drag) return;
  if (drag.kind === "create" && drag.draft) {
    const move = newMove(drag.draft.start, drag.draft.end);
    updateCard(move);
    selectMove(move);
    touch();
    $("move-zh").focus();
  }
  if (drag.changed) {
    const m = drag.move;
    if (m.cardTime !== undefined && (m.cardTime < m.start || m.cardTime > m.end)) delete m.cardTime;
    updateCard(m);
    selectMove(m);
    touch();
  }
  drag = null;
});

$("timeline").addEventListener("wheel", (e) => {
  e.preventDefault();
  scrollTo(view.scroll + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / view.zoom);
}, { passive: false });


// ---------- 7. 面板和按键 ----------

function selectMove(move) {
  project.selected = move;
  $("move-panel").disabled = !move;
  $("move-legend").textContent = move ? `动作：${move.start.toFixed(2)} – ${move.end.toFixed(2)} 秒` : "动作：先在下面的轨道上选一段";
  $("move-zh").value = move ? move.name.zh || "" : "";
  $("move-en").value = move ? move.name.en || "" : "";
  $("move-hint-zh").value = move ? move.hint.zh || "" : "";
  $("move-hint-en").value = move ? move.hint.en || "" : "";
  $("move-gold").checked = Boolean(move && move.gold);
  $("card-preview").className = move && move.gold ? "gold" : "";
  $("card-preview").replaceChildren();
  if (move && move.card) {
    const img = new Image();
    img.src = move.card;
    img.alt = "动作卡片";
    $("card-preview").append(img);
  }
  refreshSummary();
}

for (const [id, group, key] of [["move-zh", "name", "zh"], ["move-en", "name", "en"], ["move-hint-zh", "hint", "zh"], ["move-hint-en", "hint", "en"]]) {
  $(id).addEventListener("input", () => { project.selected[group][key] = $(id).value; touch(); });
}
$("move-gold").addEventListener("change", () => {
  project.selected.gold = $("move-gold").checked;
  updateCard(project.selected);
  selectMove(project.selected);
  touch();
});
$("card-here").addEventListener("click", () => {
  const m = project.selected;
  const t = project.media.currentTime;
  if (t < m.start || t > m.end) { say("先把播放位置移到这一段里面，再点「用当前画面做卡片」", true); return; }
  m.cardTime = t;
  updateCard(m);
  selectMove(m);
  touch();
  say("");
});
$("card-auto").addEventListener("click", () => { delete project.selected.cardTime; updateCard(project.selected); selectMove(project.selected); touch(); });
$("play-move").addEventListener("click", () => { seek(project.selected.start); play(); project.loop = project.selected; });
$("delete-move").addEventListener("click", deleteSelected);

function deleteSelected() {
  if (!project.selected) return;
  if (project.loop === project.selected) project.loop = null;
  project.moves = project.moves.filter((m) => m !== project.selected);
  selectMove(null);
  touch();
}

$("song-zh").addEventListener("input", () => { project.title.zh = $("song-zh").value; touch(); });
$("song-en").addEventListener("input", () => { project.title.en = $("song-en").value; touch(); });

// 左右翻转：x 取反，左右关键点对调
$("flip").addEventListener("change", () => {
  const partner = JOINTS.map((name) => JOINT_ID[name.replace(/left|right/, (s) => (s === "left" ? "right" : "left"))]);
  const negate = (pt) => pt && [-pt[0], pt[1]];
  project.frames = project.frames.map((f) => ({ t: f.t, r: negate(f.r), p: partner.map((j) => negate(f.p[j])) }));
  project.centerX = -project.centerX;
  project.flipped = $("flip").checked;                 // 参考视频跟着一起翻
  project.moves.forEach(updateCard);
  selectMove(project.selected);
  touch();
});

$("detect-bpm").addEventListener("click", () => {
  say("正在检测…");
  setTimeout(() => {                                   // 让提示先显示出来
    const { bpm, first } = detectBeats(project.mono, project.duration);
    fillBeats(bpm, first);
    say(`检测到 ${bpm.toFixed(2)} BPM。播放时看黄线和鼓点对不对得上，差一倍就点 ÷2 或 ×2`);
  }, 30);
});
$("bpm").addEventListener("change", () => {
  const bpm = Number($("bpm").value);
  if (bpm >= 40 && bpm <= 240) fillBeats(bpm, project.beats[0] || 0);
});
$("bpm-half").addEventListener("click", () => { if (project.bpm / 2 >= 40) fillBeats(project.bpm / 2, project.beats[0] || 0); });
$("bpm-double").addEventListener("click", () => { if (project.bpm && project.bpm * 2 <= 240) fillBeats(project.bpm * 2, project.beats[0] || 0); });
const shiftBeats = (d) => { project.beats = project.beats.map((t) => t + d).filter((t) => t >= 0 && t <= project.duration); touch(); };
$("beats-earlier").addEventListener("click", () => shiftBeats(-0.01));
$("beats-later").addEventListener("click", () => shiftBeats(0.01));
$("clear-beats").addEventListener("click", () => { project.beats = []; project.bpm = 0; $("bpm").value = ""; touch(); });

// 手打的点有快有慢：用最小二乘找出最接近的均匀节拍。中间漏打几拍也没关系
$("fit-taps").addEventListener("click", () => {
  const taps = project.beats;
  if (taps.length < 8) { say("至少打 8 个点再整理", true); return; }
  const gaps = taps.slice(1).map((t, i) => t - taps[i]).sort((a, b) => a - b);
  const typical = gaps[gaps.length >> 1];
  let n = 0;
  const index = taps.map((t, i) => (i ? (n += Math.max(Math.round((t - taps[i - 1]) / typical), 1)) : 0));
  const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length;
  const mi = mean(index);
  const mt = mean(taps);
  const beat = index.reduce((s, v, i) => s + (v - mi) * (taps[i] - mt), 0) / index.reduce((s, v) => s + (v - mi) ** 2, 0);
  const first = mt - beat * mi;
  fillBeats(60 / beat, first + Math.ceil(-first / beat) * beat);
  say(`整理成 ${(60 / beat).toFixed(2)} BPM`);
});

// 把没切过的地方按固定拍数切满；没识别到人的地方跳过
$("auto-slice").addEventListener("click", () => {
  const every = Math.round(Number($("slice-beats").value));
  if (!project.beats.length) { say("先检测或打好节拍，才能自动切分", true); return; }
  if (!(every >= 1)) return;
  let added = 0;
  for (let i = 0; i + every < project.beats.length; i += every) {
    const start = project.beats[i];
    const end = project.beats[i + every];
    if (end - start < MIN_MOVE || project.moves.some((m) => m.start < end - 0.01 && m.end > start + 0.01)) continue;
    const poses = sampleFrames(project.frames, start, end, 10);
    if (poses.filter(Boolean).length < poses.length * 0.8) continue;
    updateCard(newMove(start, end));
    added++;
  }
  touch();
  say(`切出 ${added} 段。接下来删掉不需要的，再逐段起名`);
});

$("play").addEventListener("click", () => { if (isPlaying()) pause(); else play(); });
$("speed").addEventListener("change", () => { project.media.playbackRate = Number($("speed").value); });
$("zoom").addEventListener("input", () => {
  const t = project.media.currentTime;
  const x = timeToX(t);
  view.zoom = Number($("zoom").value);
  scrollTo(t - clamp(x, 0, view.width) / view.zoom);
});
$("back").addEventListener("click", () => {
  if (dirty && !confirm("还没保存，确定放弃吗？")) return;
  pause();
  project = null;
  dirty = false;
  say("");
  showSection("source");
});

window.addEventListener("keydown", (e) => {
  if (!project || $("editor").hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  // 正在填文字时不抢按键；数字框、勾选框、按钮上的空格仍然拿来打点
  const typing = e.target.matches("input:not([type]), input[type=number]");
  if (e.code === "Escape") { e.target.blur(); pause(); return; }
  if (typing) return;
  if (e.code === "Space") {
    e.preventDefault();
    if (e.repeat) return;
    if (!isPlaying()) { play(); return; }
    const t = project.media.currentTime;
    if (!project.beats.some((b) => Math.abs(b - t) < 0.12)) {
      project.beats.push(t);
      project.beats.sort((a, b) => a - b);
      touch();
    }
  }
  if (e.target.matches("select, input[type=range]")) return;
  if (e.code === "ArrowLeft") { e.preventDefault(); seek(project.media.currentTime - 1 / CHART_FPS); }
  if (e.code === "ArrowRight") { e.preventDefault(); seek(project.media.currentTime + 1 / CHART_FPS); }
  if (e.code === "Delete" || e.code === "Backspace") deleteSelected();
});
// 空格在按钮上默认会"点一下"，这里拦住
window.addEventListener("keyup", (e) => { if (project && !$("editor").hidden && e.code === "Space" && e.target.matches("button, input[type=checkbox]")) e.preventDefault(); });
window.addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });


// ---------- 参考视频 ----------
// 游戏里示范框播放的真人视频。默认就是导入的那段；对着摄像头录的关卡也能在这里补一段。
// 视频的第 0 秒必须对上音乐的第 0 秒（同一个视频文件就天然对齐）。

function refreshVideoState() {
  $("video-state").textContent = project.video
    ? `示范框播放：${project.video.blob.name || project.video.name}（${(project.video.blob.size / 1048576).toFixed(1)} MB）`
    : "示范框播放：骨架动画（没有参考视频）";
  $("video-remove").hidden = !project.video;
}

$("ref-video").addEventListener("change", (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || !project) return;
  project.video = referenceVideo(file, { x: 0, y: 0, w: 1, h: 1 });
  refreshVideoState();
  touch();
  say("已换上参考视频。它要和音乐从同一秒开始，否则游戏里会对不上");
});

$("video-remove").addEventListener("click", () => {
  project.video = null;
  refreshVideoState();
  touch();
});


// ---------- 8. 保存 ----------

const folderName = (title) => title.trim().replace(/[\\/:*?"<>|#%]/g, "").replace(/^\.+/, "").trim();

function buildChart() {
  const round = (v) => Math.round(v * 1000) / 1000;
  const roundBox = (b) => ({ x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h) });
  const { title, duration, bpm, beats, moves, frames, musicName } = project;
  return {
    version: 1, placeholder: false, title: { zh: title.zh.trim(), en: title.en.trim() }, music: musicName,
    duration: round(duration), bpm: Math.round(bpm * 100) / 100, beats: beats.map(round), joints: JOINTS,
    ...(project.video ? { video: project.video.name, videoCrop: roundBox(project.video.crop), videoFlip: project.flipped } : {}),
    moves: moves.map((m, i) => ({ ...m, start: round(m.start), end: round(m.end), name: { ...m.name, zh: m.name.zh || `动作 ${i + 1}` } })),
    frames: packFrames(frames),
  };
}

function checkBeforeSave() {
  if (!folderName($("song-zh").value)) { say("请先填歌名", true); $("song-zh").focus(); return false; }
  if (!project.moves.length) { say("还没有切任何动作", true); return false; }
  pause();
  return true;
}

// 把这首歌加进关卡列表，新歌排最前面
function mergeIndex(index, folder, chart) {
  const entry = { folder, title: chart.title };
  const at = index.songs.findIndex((s) => s.folder === folder);
  if (at >= 0) index.songs[at] = entry; else index.songs.unshift(entry);
  return JSON.stringify(index, null, 2) + "\n";
}

$("save-folder").addEventListener("click", async () => {
  if (!checkBeforeSave()) return;
  if (!window.showDirectoryPicker) { say("这个浏览器不能直接写文件夹，请用 Chrome，或点「改为下载文件」", true); return; }
  try {
    let songs = await window.showDirectoryPicker({ id: "songs", mode: "readwrite" });
    if (songs.name !== "songs") {                      // 选了项目文件夹也行，自动找里面的 songs
      try { songs = await songs.getDirectoryHandle("songs"); } catch { say("选错文件夹了：请选择项目里的 songs 文件夹", true); return; }
    }
    const folder = folderName(project.title.zh);
    let exists = true;
    try { await songs.getDirectoryHandle(folder); } catch { exists = false; }
    if (exists && project.folder !== folder && !confirm(`songs/${folder} 已经存在，要覆盖吗？`)) return;

    const chart = buildChart();
    const dir = await songs.getDirectoryHandle(folder, { create: true });
    const write = async (where, name, data) => {
      const stream = await (await where.getFileHandle(name, { create: true })).createWritable();
      await stream.write(data);
      await stream.close();
    };
    await write(dir, chart.music, project.musicBlob);
    if (project.video) {
      say("正在写入参考视频…");
      await write(dir, chart.video, project.video.blob);
    }
    await write(dir, "chart.json", JSON.stringify(chart));
    let index = { songs: [] };
    let handle = null;
    try { handle = await songs.getFileHandle("index.json"); } catch { /* 第一次保存，还没有列表 */ }
    if (handle) index = JSON.parse(await (await handle.getFile()).text());
    await write(songs, "index.json", mergeIndex(index, folder, chart));
    project.folder = folder;
    dirty = false;
    say(`已保存到 songs/${folder}，回到游戏刷新就能选到`);
    loadExistingList();
  } catch (err) {
    if (err.name === "AbortError") return;             // 用户取消了选择
    console.error(err);
    say("保存失败：" + err.message, true);
  }
});

$("save-download").addEventListener("click", async () => {
  if (!checkBeforeSave()) return;
  const folder = folderName(project.title.zh);
  const chart = buildChart();
  let index = { songs: [] };
  try { index = await (await fetch("songs/index.json", { cache: "no-store" })).json(); } catch { /* 还没有列表 */ }
  const files = [["chart.json", new Blob([JSON.stringify(chart)])], [chart.music, project.musicBlob], ["index.json", new Blob([mergeIndex(index, folder, chart)])]];
  if (project.video) files.splice(2, 0, [chart.video, project.video.blob]);
  for (const [name, blob] of files) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    await new Promise((r) => setTimeout(r, 400));
  }
  dirty = false;
  const inFolder = ["chart.json", chart.music, ...(project.video ? [chart.video] : [])].join("、");
  say(`已下载 ${files.length} 个文件：${inFolder} 放进 songs/${folder}/，index.json 覆盖 songs/index.json`);
});

async function loadExistingList() {
  try {
    const { songs } = await (await fetch("songs/index.json", { cache: "no-store" })).json();
    $("existing").replaceChildren(...songs.map((s) => new Option(s.title.zh || s.folder, s.folder)));
  } catch {
    $("existing").replaceChildren(new Option("还没有关卡", ""));
  }
  $("open-existing").disabled = !$("existing").value;
}

$("open-existing").addEventListener("click", async () => {
  const folder = $("existing").value;
  const path = "songs/" + encodeURIComponent(folder) + "/";
  say("正在打开…");
  try {
    const chart = await (await fetch(path + "chart.json", { cache: "no-store" })).json();
    const res = await fetch(path + encodeURIComponent(chart.music), { cache: "no-store" });
    if (!res.ok) throw new Error("找不到音乐文件 " + chart.music);
    const musicBlob = await res.blob();
    const mono = await decodeMono(musicBlob);
    let video = null;
    if (chart.video) {
      const vres = await fetch(path + encodeURIComponent(chart.video), { cache: "no-store" });
      if (vres.ok) video = { blob: await vres.blob(), name: chart.video, crop: chart.videoCrop || { x: 0, y: 0, w: 1, h: 1 } };
    }
    openEditor({
      title: { zh: chart.title.zh || "", en: chart.title.en || "" }, media: new Audio(URL.createObjectURL(musicBlob)), mono, duration: mono.length / AUDIO_RATE,
      frames: unpackFrames(chart.frames), beats: chart.beats, bpm: chart.bpm, moves: chart.moves, musicBlob, musicName: chart.music, folder,
      video, flipped: !!chart.videoFlip,
    });
    dirty = false;
    say("");
  } catch (err) {
    console.error(err);
    say("打不开这个关卡：" + err.message, true);
  }
});

loadExistingList();
tick();
