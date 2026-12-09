// ============================================================
//  judge.js —— 判定：玩家这一段跳得像不像示范
//  所有参数在 config.js 的 JUDGE 里
//
//  得分（0 ~ 100）= 姿势像不像 × 有没有真的动起来
//    姿势：用 DTW 把玩家和示范的动作序列对齐，再算平均差多远（单位：肩宽）
//    动起来：示范里动得多的部位，玩家也得动够幅度。站着不动的人姿势可能不离谱，但这里拿不到分
// ============================================================

const BODY = "body";   // 特殊的"关键点"：整个人的左右上下移动（扭胯、踏步靠它判断）

// offset：循环播放时，这是第几遍歌 × 歌长。示范按原时间取，玩家按 offset 之后的时间取
function judgeMove(chartFrames, playerFrames, move, offset = 0) {
  const C = CONFIG.JUDGE;
  const fps = C.SAMPLE_FPS;
  const slack = Math.max(Math.round(C.TIME_TOLERANCE * fps), 1);   // 允许错开多少格
  const ref = sampleFrames(chartFrames, move.start, move.end, fps);
  const ply = sampleFrames(playerFrames, offset + move.start - slack / fps, offset + move.end + slack / fps, fps);
  const nothing = { score: 0, rating: ratingFor(0), distance: null, activity: 0, lag: 0 };
  if (ply.filter(Boolean).length < ply.length * 0.25) return nothing;  // 大部分时间没看到人

  // 整理出每个关键点的轨迹，以及它在这一段里的权重
  const tracks = Object.entries(C.WEIGHTS).filter(([, weight]) => weight > 0).map(([name, weight]) => {
    const get = (f) => (f ? (name === BODY ? f.r : f.p[JOINT_ID[name]]) : null);
    const a = ref.map(get);
    let b = ply.map(get);
    // 每个人胳膊长短、站姿不同：把玩家的整体偏差修正掉一部分。身体移动只看变化，全部修正
    const ca = centerOf(a);
    const cb = centerOf(b);
    const fix = name === BODY ? 1 : C.BODY_SHAPE_FIX;
    if (ca && cb) b = b.map((pt) => pt && [pt[0] + (ca[0] - cb[0]) * fix, pt[1] + (ca[1] - cb[1]) * fix]);
    return { a, b, weight, speed: travel(a, 0, a.length - 1, fps) };
  });
  // 示范里动得越多的部位越重要
  const fastest = Math.max(...tracks.map((k) => k.speed), 0.001);
  for (const k of tracks) k.weight *= 1 - C.FOCUS + C.FOCUS * (k.speed / fastest);
  const fullWeight = tracks.reduce((s, k) => s + k.weight, 0);

  // 示范第 j 格和玩家第 i 格差多远
  const cost = (j, i) => {
    let sum = 0;
    let seen = 0;
    for (const k of tracks) {
      if (!k.a[j] || !k.b[i]) continue;
      sum += k.weight * gap(k.a[j], k.b[i]);
      seen += k.weight;
    }
    return seen < fullWeight * 0.3 ? C.ZERO_DISTANCE : sum / seen;
  };

  // DTW：玩家可以忽快忽慢，但任何时刻都不能和示范错开超过容差；起点和终点不要求对齐
  let row = [];
  for (let j = 0; j < ref.length; j++) {
    const next = [];
    for (let i = j; i <= j + slack * 2 && i < ply.length; i++) {
      const c = cost(j, i);
      const shift = i - slack - j;                    // 正数 = 玩家慢了
      let from = null;
      for (const prev of [row[i - 1], row[i], next[i - 1]]) if (prev && (!from || prev.sum < from.sum)) from = prev;
      if (j === 0) from = null;                       // 起点自由
      next[i] = from
        ? { sum: from.sum + c, steps: from.steps + 1, shift: from.shift + shift, first: from.first }
        : { sum: c, steps: 1, shift, first: i };
    }
    row = next;
  }
  let end = null;
  let last = 0;
  row.forEach((cell, i) => {
    if (cell && (!end || cell.sum / cell.steps < end.sum / end.steps)) { end = cell; last = i; }
  });
  if (!end) return nothing;
  const distance = end.sum / end.steps;

  // 幅度：只看示范里确实在动的部位
  let need = 0;
  let done = 0;
  for (const k of tracks) {
    if (k.speed < C.MIN_REF_SPEED) continue;
    const importance = k.weight * k.speed;
    need += importance;
    done += importance * Math.min(travel(k.b, end.first, last, fps) / (k.speed * C.ENOUGH_MOTION), 1);
  }
  const activity = need ? done / need : 1;            // 示范本来就是定住的姿势：不要求动

  // 小动作（抖肩）天生差不了多远，所以幅度越小，要求的距离也越近
  const size = tracks.reduce((s, k) => s + k.weight * spread(k.a), 0) / fullWeight;
  const ease = C.SMALL_MOVE_EASE + (1 - C.SMALL_MOVE_EASE) * Math.min(size / 0.4, 1);
  const zero = C.ZERO_DISTANCE * ease;
  const full = C.FULL_DISTANCE * ease;
  const likeness = Math.min(Math.max((zero - distance) / (zero - full), 0), 1);
  const score = 100 * likeness * activity;
  return { score, rating: ratingFor(score), distance, activity, lag: end.shift / end.steps / fps };
}

// penalty：新鲜感衰退的加严分，每一档门槛都抬高这么多（见 config.js 的 FRESHNESS）
function ratingFor(score, penalty = 0) {
  return CONFIG.JUDGE.RATINGS.find((r) => score >= thresholdOf(r, penalty)) || CONFIG.JUDGE.RATINGS.at(-1);
}

function thresholdOf(rating, penalty = 0) {
  if (rating.min <= 0) return rating.min;           // X 没有门槛
  return Math.min(rating.min + penalty, Math.max(CONFIG.FRESHNESS.MAX_THRESHOLD, rating.min));
}

function centerOf(track) {
  const list = track.filter(Boolean);
  if (!list.length) return null;
  return [list.reduce((s, v) => s + v[0], 0) / list.length, list.reduce((s, v) => s + v[1], 0) / list.length];
}

// 一条轨迹平均偏离自己中心多远 = 动作幅度
function spread(track) {
  const c = centerOf(track);
  const list = track.filter(Boolean);
  return c ? list.reduce((s, pt) => s + gap(pt, c), 0) / list.length : 0;
}

// 平均每秒移动多少个肩宽。隔一格比较，并扣掉识别抖动
function travel(track, from, to, fps) {
  let total = 0;
  let count = 0;
  for (let i = from + 2; i <= to; i++) {
    if (!track[i] || !track[i - 2]) continue;
    total += Math.max(gap(track[i], track[i - 2]) * fps / 2 - CONFIG.JUDGE.JITTER_SPEED, 0);
    count++;
  }
  return count ? total / count : 0;
}
