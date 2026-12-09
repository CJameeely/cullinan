// ============================================================
//  moves.js —— 动作数据的通用工具，游戏、录制工具、占位关卡生成脚本共用
//
//  一帧动作 = { t: 第几秒, r: [x, y], p: [[x, y] 或 null, ...] }
//    p：13 个关键点的位置，以髋部中点为原点、肩宽为单位
//    r：髋部中点自己在画面里的位置（也以肩宽为单位），用来判断扭胯、左右移动
//
//  左右约定：一律按"照镜子"记录。画面右边的手 = 玩家自己的右手，
//  所以示范主播往哪边甩，玩家就往同一边甩，和 Just Dance 一样。
// ============================================================

const JOINTS = [
  "nose",
  "left_shoulder", "right_shoulder", "left_elbow", "right_elbow", "left_wrist", "right_wrist",
  "left_hip", "right_hip", "left_knee", "right_knee", "left_ankle", "right_ankle",
];
const JOINT_ID = Object.fromEntries(JOINTS.map((name, i) => [name, i]));

// 画小人用的骨骼连线
const BONES = [
  ["left_shoulder", "right_shoulder"], ["left_hip", "right_hip"],
  ["left_shoulder", "left_hip"], ["right_shoulder", "right_hip"],
  ["left_shoulder", "left_elbow"], ["left_elbow", "left_wrist"],
  ["right_shoulder", "right_elbow"], ["right_elbow", "right_wrist"],
  ["left_hip", "left_knee"], ["left_knee", "left_ankle"],
  ["right_hip", "right_knee"], ["right_knee", "right_ankle"],
].map((pair) => pair.map((name) => JOINT_ID[name]));

const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);


// ---------- 归一化 ----------

// 把 ml5 的识别结果变成上面说的"一帧"。每个视频源建一个，它会记住这个人的肩宽。
//   width   ：画面宽度（像素）
//   isCamera：true = 摄像头里的自己（左右翻转画面）；false = 视频里面对镜头的人（左右手对调）
function createNormalizer({ width, isCamera, minConfidence }) {
  let scale = 0;              // 平滑后的肩宽（像素）
  let torso = [0, -1.45];     // 髋部中点 → 肩膀中点，看不到髋部时用它推算
  let lastT = null;

  return function normalize(pose, t) {
    const points = JOINTS.map((name) => {
      const source = isCamera ? name : name.replace(/left|right/, (side) => (side === "left" ? "right" : "left"));
      const k = pose[source];
      if (!k || k.confidence < minConfidence) return null;
      return [isCamera ? width - k.x : k.x, k.y];
    });
    const at = (name) => points[JOINT_ID[name]];
    const shoulders = at("left_shoulder") && at("right_shoulder") && midpoint(at("left_shoulder"), at("right_shoulder"));
    const hips = at("left_hip") && at("right_hip") && midpoint(at("left_hip"), at("right_hip"));

    // 侧身时肩膀在画面里会变窄，用躯干长度兜底，再做平滑，免得整个人忽大忽小
    let measured = shoulders ? gap(at("left_shoulder"), at("right_shoulder")) : 0;
    if (shoulders && hips) measured = Math.max(measured, gap(shoulders, hips) * 0.6);
    if (measured) {
      const dt = lastT === null ? Infinity : Math.abs(t - lastT);
      scale = scale && dt < 1 ? scale + (measured - scale) * (1 - Math.exp(-dt / 0.4)) : measured;
      lastT = t;
    }
    if (!scale) return null;

    let origin = hips;
    if (hips && shoulders) {
      torso = [(shoulders[0] - hips[0]) / scale, (shoulders[1] - hips[1]) / scale];
    } else if (!hips && shoulders) {
      origin = [shoulders[0] - torso[0] * scale, shoulders[1] - torso[1] * scale];
    }
    if (!origin) return null;

    return {
      t,
      r: [origin[0] / scale, origin[1] / scale],
      p: points.map((pt) => pt && [(pt[0] - origin[0]) / scale, (pt[1] - origin[1]) / scale]),
    };
  };
}


// ---------- 动作序列 ----------

const mixPoint = (a, b, k) => (a && b ? [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] : null);

// 取第 t 秒的姿势，前后两帧之间自动补间。空档超过 maxGap 秒返回 null
function poseAt(frames, t, maxGap = 0.35) {
  let lo = 0;
  let hi = frames.length - 1;
  if (hi < 0) return null;
  while (lo < hi) {                                    // 二分查找第一个不早于 t 的帧
    const mid = (lo + hi) >> 1;
    if (frames[mid].t < t) lo = mid + 1; else hi = mid;
  }
  const b = frames[lo];
  const a = b.t < t ? b : frames[lo - 1] || b;
  if (a === b || a.t === b.t) return Math.abs(b.t - t) <= maxGap ? b : null;
  if (b.t - a.t > maxGap) return null;
  const k = (t - a.t) / (b.t - a.t);
  // 某个关键点只在一边看得到时，就近取用
  const near = k < 0.5 ? a : b;
  return { t, r: mixPoint(a.r, b.r, k), p: a.p.map((pt, i) => mixPoint(pt, b.p[i], k) || near.p[i]) };
}

// 按固定帧率取出 [start, end] 之间的姿势，没有数据的位置是 null
function sampleFrames(frames, start, end, fps) {
  const out = [];
  const count = Math.round((end - start) * fps);
  for (let i = 0; i <= count; i++) out.push(poseAt(frames, start + i / fps));
  return out;
}

// 录制后整理：统一帧率，再用前后各一帧做轻微平滑（不会产生延迟）
function cleanFrames(frames, duration, fps) {
  const even = sampleFrames(frames, 0, duration, fps).map((f, i) => f && { ...f, t: i / fps });
  const soften = (a, b, c) => (b && a && c ? [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4] : b);
  return even.map((f, i) => {
    const a = even[i - 1];
    const c = even[i + 1];
    if (!f || !a || !c) return f;
    return { t: f.t, r: soften(a.r, f.r, c.r), p: f.p.map((pt, j) => soften(a.p[j], pt, c.p[j])) };
  }).filter(Boolean);
}

// 存文件用的紧凑格式：[毫秒, rx, ry, x0, y0, x1, y1, ...]，坐标放大 100 倍取整，看不到的点是 null
function packFrames(frames) {
  const n = (v) => Math.round(v * 100);
  return frames.map((f) => [Math.round(f.t * 1000), n(f.r[0]), n(f.r[1]), ...f.p.flatMap((pt) => (pt ? [n(pt[0]), n(pt[1])] : [null, null]))]);
}

function unpackFrames(rows) {
  return rows.map((row) => ({
    t: row[0] / 1000,
    r: [row[1] / 100, row[2] / 100],
    p: JOINTS.map((_, i) => (row[3 + i * 2] === null ? null : [row[3 + i * 2] / 100, row[4 + i * 2] / 100])),
  }));
}


// ---------- 霓虹小人 ----------

// 画在 canvas 上。(x, y) 是髋部中点的位置，unit 是一个肩宽多少像素
function drawNeonFigure(ctx, frame, { x, y, unit, color }) {
  const pts = frame.p.map((pt) => pt && [x + pt[0] * unit, y + pt[1] * unit]);
  const head = pts[JOINT_ID.nose];
  const path = new Path2D();
  for (const [a, b] of BONES) {
    if (!pts[a] || !pts[b]) continue;
    path.moveTo(...pts[a]);
    path.lineTo(...pts[b]);
  }
  if (head) {
    path.moveTo(head[0] + unit * 0.34, head[1]);
    path.arc(head[0], head[1], unit * 0.34, 0, Math.PI * 2);
  }
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // 从外到内叠几层：越外越宽越透明，最里面是白色灯芯
  for (const [width, alpha, stroke] of [[0.42, 0.14, color], [0.26, 0.28, color], [0.13, 1, color], [0.045, 1, "#ffffff"]]) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = unit * width;
    ctx.stroke(path);
  }
  ctx.restore();
}

// 玩家专用：每个关节有自己的热度 heat（0 = 没动，1 = 最猛），越热越亮越粗。
// points 是画布上的像素位置，style 是 config.js 的 NEON
function drawHeatFigure(ctx, points, heat, { unit, color, style }) {
  const bright = (h) => style.MIN_BRIGHTNESS + (1 - style.MIN_BRIGHTNESS) * h;
  const width = (h) => style.MIN_WIDTH + (style.MAX_WIDTH - style.MIN_WIDTH) * h;
  const layers = [[0.42, 0.16, color], [0.26, 0.3, color], [0.13, 1, color], [0.045, 1, "#ffffff"]];
  ctx.save();
  ctx.lineCap = "round";
  for (const [size, alpha, paint] of layers) {
    ctx.strokeStyle = ctx.fillStyle = paint;
    for (const [a, b] of BONES) {
      if (!points[a] || !points[b]) continue;
      // 一根骨头切成几小段，从一端的热度渐变到另一端
      const steps = Math.abs(heat[a] - heat[b]) > 0.04 ? 6 : 1;
      ctx.lineCap = steps > 1 ? "butt" : "round";
      for (let i = 0; i < steps; i++) {
        const h = heat[a] + (heat[b] - heat[a]) * (i + 0.5) / steps;
        ctx.globalAlpha = alpha * bright(h);
        ctx.lineWidth = unit * size * width(h);
        ctx.beginPath();
        ctx.moveTo(...mixPoint(points[a], points[b], i / steps));
        ctx.lineTo(...mixPoint(points[a], points[b], (i + 1) / steps));
        ctx.stroke();
      }
    }
    points.forEach((pt, i) => {
      if (!pt) return;
      ctx.globalAlpha = alpha * bright(heat[i]);
      ctx.beginPath();
      if (i === JOINT_ID.nose) {                       // 头画成圆圈
        ctx.lineWidth = unit * size * width(heat[i]);
        ctx.arc(pt[0], pt[1], unit * 0.34, 0, Math.PI * 2);
        ctx.stroke();
      } else {                                         // 关节画成光点
        ctx.arc(pt[0], pt[1], unit * size * 0.85 * width(heat[i]), 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }
  ctx.restore();
}


// ---------- 动作卡片 ----------

const CARD_POINTS = ["left_wrist", "right_wrist", "left_elbow", "right_elbow", "left_shoulder", "right_shoulder"];

// 找片段里动作幅度最大的一帧：离平均姿势最远的那一刻
function mostExpressiveTime(frames, start, end) {
  const fps = 20;
  // 开头结尾各去掉 15%：那里往往还在和前后动作衔接，不能代表这个动作
  const trim = (end - start) * 0.15;
  start += trim;
  end -= trim;
  const poses = sampleFrames(frames, start, end, fps);
  const ids = CARD_POINTS.map((name) => JOINT_ID[name]);
  const average = (pick) => {
    const list = poses.map((f) => f && pick(f)).filter(Boolean);
    return list.length ? [list.reduce((s, v) => s + v[0], 0) / list.length, list.reduce((s, v) => s + v[1], 0) / list.length] : null;
  };
  const centers = ids.map((id) => average((f) => f.p[id]));
  const rootCenter = average((f) => f.r);
  let best = (start + end) / 2;
  let bestScore = -1;
  poses.forEach((f, i) => {
    if (!f) return;
    let score = gap(f.r, rootCenter);
    ids.forEach((id, k) => { if (f.p[id] && centers[k]) score += gap(f.p[id], centers[k]); });
    if (score > bestScore) { bestScore = score; best = start + i / fps; }
  });
  return best;
}

// 箭头：动得最厉害的部位，是从哪里来到这个姿势的
function mainDirection(frames, start, end, time) {
  const now = poseAt(frames, time);
  if (!now) return null;
  const tracks = [
    ...["left_wrist", "right_wrist", "left_shoulder", "right_shoulder"].map((name) => ({ name, get: (f) => f.p[JOINT_ID[name]] })),
    { name: "body", get: (f) => f.r },
  ];
  let best = null;
  for (const { name, get } of tracks) {
    const to = get(now);
    if (!to) continue;
    // 往前看 0.7 秒；如果代表帧在片段开头，就改看接下来往哪走
    for (const side of [-1, 1]) {
      let far = null;
      for (let d = 0.05; d <= 0.7; d += 0.05) {
        const t = time + side * d;
        if (t < start || t > end) break;
        const f = poseAt(frames, t);
        const from = f && get(f);
        if (from && (!far || gap(from, to) > gap(far, to))) far = from;
      }
      if (!far) continue;
      const v = side < 0 ? [to[0] - far[0], to[1] - far[1]] : [far[0] - to[0], far[1] - to[1]];
      const size = Math.hypot(...v) * (side < 0 ? 1 : 0.6);   // 优先用"来的方向"
      if (!best || size > best.size) best = { name, size, v, at: name === "body" ? [0, 0] : to };
    }
  }
  return best && best.size > 0.08 ? best : null;
}

// 生成卡片图：小人剪影 + 箭头，SVG 格式，放多大都清楚。返回可以直接给 <img> 用的地址
function buildCard(frames, move) {
  const time = move.cardTime ?? mostExpressiveTime(frames, move.start, move.end);
  const pose = poseAt(frames, time);
  if (!pose) return "";
  const S = 20;                                        // 一个肩宽 = 20 个 SVG 单位
  const n = (v) => Math.round(v * 10) / 10;
  const P = (pt) => `${n(pt[0] * S)},${n(pt[1] * S)}`;
  const at = (name, backup) => pose.p[JOINT_ID[name]] || backup;

  const ls = at("left_shoulder", [-0.5, -1.45]);
  const rs = at("right_shoulder", [0.5, -1.45]);
  const lh = at("left_hip", [-0.3, 0]);
  const rh = at("right_hip", [0.3, 0]);
  const neck = midpoint(ls, rs);
  const head = at("nose", [neck[0], neck[1] - 0.6]);
  const limb = (points, width) => `<polyline points="${points.filter(Boolean).map(P).join(" ")}" stroke-width="${width}"/>`;

  // 看不到腿（只拍到上半身）时补一双站直的腿，小人才完整
  const legs = [["left", lh, -0.4], ["right", rh, 0.4]].map(([side, hip, x]) =>
    limb([hip, at(side + "_knee", [x, 1.1]), at(side + "_ankle", [x * 1.1, 2.15])], 9)).join("");
  const arms = limb([ls, at("left_elbow"), at("left_wrist")], 7.5) + limb([rs, at("right_elbow"), at("right_wrist")], 7.5);

  let arrow = "";
  const dir = mainDirection(frames, move.start, move.end, time);
  if (dir) {
    const len = Math.hypot(...dir.v);
    const u = [dir.v[0] / len, dir.v[1] / len];
    const size = Math.min(Math.max(len, 0.9), 1.5);
    // 箭头放在身体外侧，不压住小人
    let c = [dir.at[0] + (dir.at[0] >= neck[0] ? 0.55 : -0.55), dir.at[1]];
    if (dir.name === "body") c = [u[0] >= 0 ? 1.35 : -1.35, 0];
    if (dir.name.includes("shoulder")) c = [dir.at[0] + (dir.at[0] >= neck[0] ? 0.75 : -0.75), dir.at[1]];
    else if (Math.abs(u[0]) > Math.abs(u[1]) && dir.name.includes("wrist")) c = [dir.at[0] + u[0] * 0.9, dir.at[1] + 0.45];   // 横向：放在手的前方
    // 整个箭头都要留在卡片里面
    const room = (v, i, lo, hi) => Math.max(lo + Math.abs(u[i]) * size / 2, Math.min(hi - Math.abs(u[i]) * size / 2, v));
    c = [room(c[0], 0, -2.4, 2.4), room(c[1], 1, -3, 2.2)];
    const tip = [c[0] + u[0] * size / 2, c[1] + u[1] * size / 2];
    const tail = [c[0] - u[0] * size / 2, c[1] - u[1] * size / 2];
    const wing = (s) => [tip[0] - u[0] * 0.42 - u[1] * 0.36 * s, tip[1] - u[1] * 0.42 + u[0] * 0.36 * s];
    const shape = `M${P(tail)}L${P(tip)}M${P(wing(1))}L${P(tip)}L${P(wing(-1))}`;
    const color = move.gold ? "#e0002f" : "#ffe14a";
    arrow = `<path d="${shape}" stroke="#1a0a1f" stroke-width="9"/><path d="${shape}" stroke="${color}" stroke-width="5"/>`;
  }

  const body = move.gold ? "#4a1800" : "#ffffff";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-54 -66 108 116" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + `<g stroke="${body}">${legs}${arms}<polygon points="${[ls, rs, rh, lh].map(P).join(" ")}" fill="${body}" stroke-width="7"/>`
    + `<circle cx="${n(head[0] * S)}" cy="${n(head[1] * S)}" r="8" fill="${body}" stroke-width="1"/></g>${arrow}</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
