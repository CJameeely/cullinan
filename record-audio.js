// ============================================================
//  record-audio.js —— 录制工具的音频部分：解码、波形、BPM 检测、存成 WAV
// ============================================================

const AUDIO_RATE = 32000;

// 音频或视频文件 → 单声道采样。视频没有声音时会抛错
async function decodeMono(blob) {
  const context = new OfflineAudioContext(1, 1, AUDIO_RATE);
  const buffer = await context.decodeAudioData(await blob.arrayBuffer());
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return mono;
}

// 波形：每秒 200 格，每格取最大音量，并按最响处放大到 1
function wavePeaks(mono) {
  const size = AUDIO_RATE / 200;
  const peaks = new Float32Array(Math.ceil(mono.length / size));
  let top = 0.001;
  for (let i = 0; i < mono.length; i++) {
    const k = Math.floor(i / size);
    const v = Math.abs(mono[i]);
    if (v > peaks[k]) peaks[k] = v;
    if (v > top) top = v;
  }
  return peaks.map((v) => v / top);
}

// 自动检测 BPM：找"音量突然变大"的时刻，再看哪种均匀间隔最能踩中它们。
// 适合节奏稳定的舞曲；中途变速的歌请手动打点。
function detectBeats(mono, duration) {
  const hop = 320;                                     // 10 毫秒一格
  const count = Math.floor(mono.length / hop);
  const onset = new Float32Array(count);
  let low = 0;
  let before = [0, 0];
  for (let k = 0; k < count; k++) {
    let all = 0;
    let bass = 0;
    for (let i = k * hop; i < (k + 1) * hop; i++) {
      low += (mono[i] - low) * 0.03;                   // 只留低音（鼓点）
      all += mono[i] ** 2;
      bass += low ** 2;
    }
    const now = [Math.log(1 + 500 * all / hop), Math.log(1 + 2000 * bass / hop)];
    onset[k] = Math.max(now[0] - before[0], 0) + 1.5 * Math.max(now[1] - before[1], 0);
    before = now;
  }
  // 减去附近的平均值，安静段和吵闹段才能一起比
  const clean = new Float32Array(count);
  const prefix = new Float64Array(count + 1);
  for (let k = 0; k < count; k++) prefix[k + 1] = prefix[k] + onset[k];
  for (let k = 0; k < count; k++) {
    const a = Math.max(k - 40, 0);
    const b = Math.min(k + 40, count);
    clean[k] = Math.max(onset[k] - (prefix[b] - prefix[a]) / (b - a), 0);
  }
  const value = (t) => {                               // 正中最好，差一格也给一半分
    const k = Math.round(t * 100);
    return (clean[k] || 0) + 0.5 * ((clean[k - 1] || 0) + (clean[k + 1] || 0));
  };
  const tryTempo = (bpm, phaseStep) => {
    const beat = 60 / bpm;
    let best = { score: -1 };
    for (let phase = 0; phase < beat; phase += phaseStep) {
      let sum = 0;
      let n = 0;
      for (let t = phase; t < duration; t += beat) { sum += value(t); n++; }
      // 太慢、太快的速度不太像舞曲，稍微扣分
      const score = sum / Math.max(n, 1) * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.7) ** 2);
      if (score > best.score) best = { score, bpm, phase };
    }
    return best;
  };
  const better = (a, b) => (b.score > a.score ? b : a);
  let best = { score: -1 };
  // 歌越长，速度差一点点就会越走越偏，所以先用前 30 秒粗找，再用整首歌细调
  const whole = duration;
  duration = Math.min(whole, 30);
  for (let bpm = 70; bpm <= 180; bpm += 0.5) best = better(best, tryTempo(bpm, 0.01));
  const rough = best.bpm;
  duration = whole;
  best = { score: -1 };
  for (let bpm = rough - 0.6; bpm <= rough + 0.6; bpm += 0.02) best = better(best, tryTempo(bpm, 0.01));
  // 绝大多数舞曲是整数 BPM：只要整数的得分差不多，就用整数
  const rounded = tryTempo(Math.round(best.bpm), 0.005);
  if (rounded.score > best.score * 0.95) best = rounded;
  return { bpm: best.bpm, first: best.phase };
}

function encodeWav(mono) {
  const view = new DataView(new ArrayBuffer(44 + mono.length * 2));
  const text = (at, s) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + mono.length * 2, true); text(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, AUDIO_RATE, true); view.setUint32(28, AUDIO_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, mono.length * 2, true);
  for (let i = 0; i < mono.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mono[i])) * 32767, true);
  return new Blob([view], { type: "audio/wav" });
}
