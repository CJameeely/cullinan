// ============================================================
//  生成【占位关卡】songs/placeholder/ —— 只是为了在录真实关卡之前跑通流程
//  音乐是节拍器，动作是数学公式算出来的，不是真实的社会摇。
//  重新生成：node tools/make-placeholder.mjs
// ============================================================
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
vm.runInThisContext(fs.readFileSync(root + "moves.js", "utf8"));
const lib = vm.runInThisContext("({ JOINTS, buildCard, packFrames })");

const BPM = 120;
const BEAT = 60 / BPM;
const FPS = 20;
const INTRO_BEATS = 8;
const MOVE_BEATS = 4;
const { sin, cos, PI, abs } = Math;

// ---------- 用角度搭一个小人 ----------
// 手臂角度：0 = 垂直向下，90 = 向身体外侧水平，180 = 举过头顶；负数 = 往身体内侧
function figure({ left = [12, 12], right = [12, 12], sway = 0, bob = 0, lean = 0, lift = [0, 0], knee = [0, 0] }) {
  const deg = PI / 180;
  const arm = (side, shoulder, [upper, fore]) => {
    const elbow = [shoulder[0] + side * sin(upper * deg) * 0.8, shoulder[1] + cos(upper * deg) * 0.8];
    return [elbow, [elbow[0] + side * sin(fore * deg) * 0.75, elbow[1] + cos(fore * deg) * 0.75]];
  };
  const neck = [lean - sway * 0.7, -1.45];          // 胯往一边去，肩膀相对就往另一边
  const ls = [neck[0] - 0.5, neck[1] - lift[0]];
  const rs = [neck[0] + 0.5, neck[1] - lift[1]];
  const [le, lw] = arm(-1, ls, left);
  const [re, rw] = arm(1, rs, right);
  const leg = (side, k) => [[side * 0.34 - sway * 0.4, 1.1 - k * 0.45], [side * 0.38 - sway, 2.15 - k * 0.7]];
  const [lk, la] = leg(-1, knee[0]);
  const [rk, ra] = leg(1, knee[1]);
  const at = { nose: [neck[0] * 1.15, -2.1], left_shoulder: ls, right_shoulder: rs, left_elbow: le, right_elbow: re, left_wrist: lw, right_wrist: rw,
    left_hip: [-0.3, 0], right_hip: [0.3, 0], left_knee: lk, right_knee: rk, left_ankle: la, right_ankle: ra };
  return { r: [6 + sway, 4 + bob], p: lib.JOINTS.map((name) => at[name]) };
}

// ---------- 动作：b = 这一段里的第几拍 ----------
const wave = (b, beats) => sin((b / beats) * 2 * PI);
const MOVES = {
  swing: { name: { zh: "左右甩手", en: "Side Swing" }, hint: { zh: "两只手一起往同一边甩", en: "Throw both arms to one side" },
    pose: (b) => { const s = wave(b, 2); return figure({ left: [-45 * s + 10, -60 * s + 10], right: [45 * s + 10, 60 * s + 10], sway: 0.15 * s }); } },
  pump: { name: { zh: "双手交替上下摆", en: "Arm Pump" }, hint: { zh: "一只手上，一只手下", en: "One arm up, one arm down" },
    pose: (b) => { const s = wave(b, 2); return figure({ left: [75 + 60 * s, 110 + 60 * s], right: [75 - 60 * s, 110 - 60 * s], bob: 0.06 * abs(s) }); } },
  hips: { name: { zh: "扭胯", en: "Hip Twist" }, hint: { zh: "手叉腰，胯往两边顶", en: "Hands on hips, push side to side" },
    pose: (b) => { const s = wave(b, 2); return figure({ left: [50, -45], right: [50, -45], sway: 0.42 * s }); } },
  march: { name: { zh: "原地踏步", en: "March" }, hint: { zh: "抬膝盖，手跟着摆起来", en: "Knees up, swing your arms" },
    pose: (b) => { const s = wave(b, 2); const up = [Math.max(s, 0), Math.max(-s, 0)];
      return figure({ left: [20, 20 + 125 * up[1]], right: [20, 20 + 125 * up[0]], knee: up, bob: -0.12 * abs(s), sway: 0.1 * s }); } },
  shoulders: { name: { zh: "抖肩", en: "Shoulder Shake" }, hint: { zh: "肩膀一高一低，快！", en: "Shoulders up and down, fast!" },
    pose: (b) => { const s = wave(b, 1); return figure({ left: [28, 8], right: [28, 8], lift: [0.2 * s, -0.2 * s], lean: 0.1 * s }); } },
  sky: { name: { zh: "举手摇摆", en: "Sky Sway" }, hint: { zh: "双手举过头顶，左右大摆", en: "Arms high, sway wide" }, gold: true,
    pose: (b) => { const s = wave(b, 2); return figure({ left: [160 - 35 * s, 170 - 45 * s], right: [160 + 35 * s, 170 + 45 * s], sway: 0.25 * s, lean: 0.12 * s }); } },
};
const ORDER = ["swing", "pump", "hips", "march", "shoulders", "swing", "pump", "sky",
  "hips", "swing", "march", "pump", "shoulders", "hips", "swing", "sky",
  "pump", "march", "hips", "shoulders", "swing", "pump", "march", "sky"];

// ---------- 拼出整首歌 ----------
const totalBeats = INTRO_BEATS + ORDER.length * MOVE_BEATS + 4;
const duration = totalBeats * BEAT;
const idle = (b) => figure({ left: [14, 10], right: [14, 10], bob: 0.05 * abs(sin(b * PI)) });
const blend = (a, b, k) => {
  const mix = (u, v) => u.map((x, i) => x + (v[i] - x) * k);
  return { r: mix(a.r, b.r), p: a.p.map((pt, i) => mix(pt, b.p[i])) };
};
const poseOf = (slot, b) => (ORDER[slot] ? MOVES[ORDER[slot]].pose(b) : idle(b));

const frames = [];
for (let i = 0; i <= duration * FPS; i++) {
  const beat = i / FPS / BEAT - INTRO_BEATS;
  const slot = Math.floor(beat / MOVE_BEATS);
  const b = beat - slot * MOVE_BEATS;
  let f = poseOf(slot, b);
  if (b < 0.4) f = blend(poseOf(slot - 1, b + MOVE_BEATS), f, b / 0.4);   // 动作之间平滑过渡
  frames.push({ t: i / FPS, ...f });
}
const moves = ORDER.map((id, i) => {
  const start = (INTRO_BEATS + i * MOVE_BEATS) * BEAT;
  const { name, hint, gold = false } = MOVES[id];
  const move = { start, end: start + MOVE_BEATS * BEAT, name, hint, gold };
  return { ...move, card: lib.buildCard(frames, move) };
});

const title = { zh: "【占位】节拍器练习", en: "[Placeholder] Metronome" };
const chart = { version: 1, placeholder: true, title, music: "music.wav", duration, bpm: BPM,
  beats: Array.from({ length: totalBeats }, (_, i) => i * BEAT), joints: lib.JOINTS, moves, frames: lib.packFrames(frames) };

// ---------- 节拍器音频 ----------
const RATE = 16000;
const pcm = new Float32Array(Math.round(duration * RATE));
const add = (at, length, fn) => { for (let i = 0; i < length * RATE && at * RATE + i < pcm.length; i++) pcm[Math.round(at * RATE) + i] += fn(i / RATE); };
for (let b = 0; b < totalBeats; b++) {
  const high = b % 4 === 0;
  add(b * BEAT, 0.07, (t) => 0.45 * sin(2 * PI * (high ? 1760 : 1175) * t) * Math.exp(-t * 55));
  if (b >= INTRO_BEATS) add(b * BEAT, 0.2, (t) => 0.5 * sin(2 * PI * (48 * t + 4 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 14));
}
const wav = Buffer.alloc(44 + pcm.length * 2);
wav.write("RIFF", 0); wav.writeUInt32LE(36 + pcm.length * 2, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(RATE, 24);
wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(pcm.length * 2, 40);
pcm.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), 44 + i * 2));

// ---------- 写文件 ----------
const dir = root + "songs/placeholder/";
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(dir + "chart.json", JSON.stringify(chart));
fs.writeFileSync(dir + "music.wav", wav);
const indexFile = root + "songs/index.json";
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, "utf8")) : { songs: [] };
index.songs = [...index.songs.filter((s) => s.folder !== "placeholder"), { folder: "placeholder", title, placeholder: true }];
fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + "\n");
console.log(`占位关卡已生成：${duration} 秒，${moves.length} 个动作片段`);
