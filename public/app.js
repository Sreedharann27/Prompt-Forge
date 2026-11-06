const $ = id => document.getElementById(id);
let type = "god", ctl = null, last = "";
const words = s => (s.trim().match(/\S+/g) || []).length;

/* ---------- Server capabilities (is an audio "listener" switched on?) ---------- */
const capsReady = fetch("/api/caps").then(r => (r.ok ? r.json() : {})).catch(() => ({}));

/* ---------- Output type chips ---------- */
document.querySelectorAll("#types .chip").forEach(b => b.onclick = () => {
  document.querySelectorAll("#types .chip").forEach(x => x.setAttribute("aria-pressed", "false"));
  b.setAttribute("aria-pressed", "true"); type = b.dataset.v;
  if (type === "image") $("target").value = "Midjourney";
  $("studio").hidden = type !== "scenes";
  $("targetField").hidden = type === "scenes";
});
/* Scene Studio option chips: single-choice groups (aspect) and multi-choice groups */
document.querySelectorAll("#studio [data-group]").forEach(g => g.querySelectorAll(".chip").forEach(c => c.onclick = () => {
  if (g.dataset.single) { g.querySelectorAll(".chip").forEach(x => x.setAttribute("aria-pressed", "false")); c.setAttribute("aria-pressed", "true"); }
  else c.setAttribute("aria-pressed", c.getAttribute("aria-pressed") === "true" ? "false" : "true");
}));
function readStudio() {
  const pick = name => [...document.querySelectorAll(`#studio [data-group="${name}"] .chip[aria-pressed="true"]`)].map(c => c.dataset.v);
  return { aspect: pick("aspect")[0] || "16:9", imageStyles: pick("imageStyles"), videoQuality: pick("videoQuality"), toolkit: pick("toolkit"), count: $("scCount").value, imageModel: $("imgModel").value, videoModel: $("vidModel").value };
}

/* ---------- Small helpers ---------- */
const ext = n => (n.split(".").pop() || "").toLowerCase();
const fmtSize = b => b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(1)} MB`;
const fmtTime = s => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const ratio = (w, h) => { const d = gcd(w, h); return (w / d <= 32 && h / d <= 32) ? `${w / d}:${h / d}` : `${(w / h).toFixed(2)}:1`; };
const tick = () => new Promise(r => setTimeout(r, 0));
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = () => rej(new Error("Could not read the file.")); r.readAsDataURL(blob); });
const scripts = {};
const loadScript = src => scripts[src] || (scripts[src] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { delete scripts[src]; rej(new Error("A helper library could not load. Check your connection and try again.")); }; document.head.append(s); }));
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const MAMMOTH = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js";
function waitEvent(el, ev, ms = 15000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { cleanup(); rej(new Error("timeout")); }, ms);
    const ok = () => { cleanup(); res(); }, bad = () => { cleanup(); rej(new Error("error")); };
    const cleanup = () => { clearTimeout(t); el.removeEventListener(ev, ok); el.removeEventListener("error", bad); };
    el.addEventListener(ev, ok, { once: true }); el.addEventListener("error", bad, { once: true });
  });
}
function canvasJpeg(src, w, h, max, q) {
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", q).split(",")[1];
}

/* ---------- File type detection ---------- */
const TEXT_EXT = ["txt", "md", "csv", "json", "srt", "vtt", "lrc", "html", "htm", "xml", "rtf", "tsv", "log", "yaml", "yml"];
const AUDIO_EXT = ["mp3", "wav", "m4a", "aac", "ogg", "oga", "flac", "opus", "weba", "wma", "aif", "aiff"];
const VIDEO_EXT = ["mp4", "mov", "webm", "mkv", "m4v", "avi", "3gp"];
const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "gif", "bmp", "svg", "avif", "heic", "heif"];
function kindOf(f) {
  const e = ext(f.name), t = f.type || "";
  if (t === "application/pdf" || e === "pdf") return "pdf";
  if (e === "docx") return "docx";
  if (e === "doc") return "doc";
  if (t.startsWith("audio/")) return "audio";
  if (t.startsWith("image/") || IMAGE_EXT.includes(e)) return "image";
  if (t.startsWith("video/") || VIDEO_EXT.includes(e)) return "video";
  if (AUDIO_EXT.includes(e)) return "audio";
  if (t.startsWith("text/") || t === "application/json" || TEXT_EXT.includes(e)) return "text";
  return "other";
}
const KIND_LABEL = { pdf: "PDF", docx: "Word", doc: "Word", audio: "Audio", image: "Image", video: "Video", text: "Text", other: "File" };

/* ---------- Audio analysis (runs in the browser) ---------- */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

function parseId3(ab) {
  const u = new Uint8Array(ab), tags = {};
  if (u.length < 10 || u[0] !== 73 || u[1] !== 68 || u[2] !== 51) return tags;
  const ver = u[3], size = (u[6] << 21) | (u[7] << 14) | (u[8] << 7) | u[9];
  const want = { TIT2: "Title", TPE1: "Artist", TALB: "Album", TCON: "Genre", TYER: "Year", TDRC: "Year", TBPM: "BPM tag", TKEY: "Key tag", COMM: "Comment" };
  let o = 10; const end = Math.min(u.length, 10 + size);
  const decode = (bytes, enc) => {
    try {
      if (enc === 0) return new TextDecoder("latin1").decode(bytes);
      if (enc === 1) return new TextDecoder("utf-16").decode(bytes);
      if (enc === 2) return new TextDecoder("utf-16be").decode(bytes);
      return new TextDecoder("utf-8").decode(bytes);
    } catch { return ""; }
  };
  while (o + 10 <= end) {
    const id = String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const fs = ver === 4 ? (u[o + 4] << 21) | (u[o + 5] << 14) | (u[o + 6] << 7) | u[o + 7] : ((u[o + 4] << 24) | (u[o + 5] << 16) | (u[o + 6] << 8) | u[o + 7]) >>> 0;
    if (!fs || o + 10 + fs > end) break;
    if (want[id]) {
      const enc = u[o + 10]; let body = u.subarray(o + 11, o + 10 + fs);
      if (id === "COMM") body = body.subarray(3);
      let v = decode(body, enc).replace(/\u0000+/g, " ").trim();
      if (v && !tags[want[id]]) tags[want[id]] = v.slice(0, 200);
    }
    o += 10 + fs;
  }
  return tags;
}

function truncWav(ab, limit) {
  const v = new DataView(ab); let off = 12, align = 4;
  while (off + 8 <= ab.byteLength) {
    const id = String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));
    const sz = v.getUint32(off + 4, true);
    if (id === "fmt ") align = v.getUint16(off + 20, true) || 4;
    if (id === "data") {
      const start = off + 8; let len = Math.min(sz, limit - start); len -= len % align;
      const out = ab.slice(0, start + len), ov = new DataView(out);
      ov.setUint32(4, out.byteLength - 8, true); ov.setUint32(off + 4, len, true);
      return out;
    }
    off += 8 + sz + (sz & 1);
  }
  throw new Error("This WAV file could not be read.");
}

async function decodeMono16k(ab) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) throw new Error("This browser can't read audio. Try Chrome, Edge or Firefox.");
  let buf = null;
  for (const rate of [16000, 22050, 44100]) {
    try {
      const ctx = new OAC(1, rate, rate);
      buf = await new Promise((res, rej) => { const p = ctx.decodeAudioData(ab.slice(0), res, rej); if (p && p.then) p.then(res, rej); });
      if (buf) break;
    } catch { buf = null; }
  }
  if (!buf) throw new Error("This audio format can't be read in the browser. Convert it to MP3 or WAV.");
  const n = buf.length, ch = buf.numberOfChannels, mono = new Float32Array(n);
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ch; }
  if (buf.sampleRate === 16000) return { x: mono, channels: ch };
  const r = buf.sampleRate / 16000, m = Math.floor(n / r), out = new Float32Array(m);
  for (let i = 0; i < m; i++) { const s = Math.floor(i * r), e = Math.max(s + 1, Math.floor((i + 1) * r)); let a = 0; for (let k = s; k < e && k < n; k++) a += mono[k]; out[i] = a / (e - s); }
  return { x: out, channels: ch };
}

function wav16(x, sr) {
  const b = new ArrayBuffer(44 + x.length * 2), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + x.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, x.length * 2, true);
  let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const g = peak > 0 && peak < 0.5 ? 0.9 / peak : 1;
  for (let i = 0; i < x.length; i++) { const s = Math.max(-1, Math.min(1, x[i] * g)); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([b], { type: "audio/wav" });
}

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) { const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n; let num = 0, da = 0, db = 0; for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return num / Math.sqrt(da * db || 1); }

async function analyseSignal(x, sr) {
  const N = 1024, H = 512, nb = N / 2;
  if (x.length < N) { const p = new Float32Array(N); p.set(x); x = p; }
  const nF = Math.floor((x.length - N) / H) + 1;
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const re = new Float32Array(N), im = new Float32Array(N), prev = new Float32Array(nb);
  const W = 640, R = 170, fmin = 50, fmax = sr / 2;
  const lo = new Int32Array(R), hi = new Int32Array(R);
  for (let r = 0; r < R; r++) {
    const f0 = fmin * Math.pow(fmax / fmin, r / R), f1 = fmin * Math.pow(fmax / fmin, (r + 1) / R);
    lo[r] = Math.max(1, Math.floor(f0 * N / sr)); hi[r] = Math.min(nb - 1, Math.max(lo[r], Math.ceil(f1 * N / sr)));
  }
  const binPc = new Int8Array(nb).fill(-1);
  for (let k = 1; k < nb; k++) { const f = k * sr / N; if (f >= 55 && f <= 2000) binPc[k] = ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; }
  const spec = new Float32Array(W * R).fill(-120), flux = new Float32Array(nF), rmsDb = new Float32Array(nF);
  const chroma = new Float64Array(12); let cenSum = 0, cenW = 0;
  for (let f = 0; f < nF; f++) {
    const o = f * H; let e = 0;
    for (let i = 0; i < N; i++) { const v = x[o + i] || 0; re[i] = v * win[i]; im[i] = 0; e += v * v; }
    const rms = Math.sqrt(e / N); rmsDb[f] = 20 * Math.log10(rms + 1e-9);
    fft(re, im);
    let fl = 0, num = 0, den = 0;
    const col = Math.min(W - 1, Math.floor(f * W / nF));
    for (let k = 1; k < nb; k++) {
      const m = Math.hypot(re[k], im[k]); const d = m - prev[k]; if (d > 0) fl += d; prev[k] = m;
      num += k * m; den += m; if (binPc[k] >= 0) chroma[binPc[k]] += m;
    }
    flux[f] = fl;
    if (den > 0) { cenSum += (num / den) * sr / N * rms; cenW += rms; }
    for (let r = 0; r < R; r++) {
      let m = 0; for (let k = lo[r]; k <= hi[r]; k++) { const v = re[k] * re[k] + im[k] * im[k]; if (v > m) m = v; }
      const db = 10 * Math.log10(m + 1e-12); const idx = r * W + col; if (db > spec[idx]) spec[idx] = db;
    }
    if (f % 1500 === 0) await tick();
  }
  // Tempo from onset-strength autocorrelation
  const fps = sr / H; let tempo = null, clarity = 0;
  if (nF > fps * 8) {
    const env = new Float32Array(nF), w = 16;
    let acc = 0; for (let i = 0; i < nF; i++) { acc += flux[i]; if (i >= w) acc -= flux[i - w]; env[i] = Math.max(0, flux[i] - acc / Math.min(i + 1, w)); }
    let e0 = 0; for (let i = 0; i < nF; i++) e0 += env[i] * env[i]; e0 /= nF;
    const minL = Math.floor(fps * 60 / 200), maxL = Math.ceil(fps * 60 / 50), ac = new Float64Array(maxL + 2);
    let best = -1, bestL = 0;
    for (let L = minL; L <= maxL + 1; L++) {
      let s = 0; for (let i = 0; i + L < nF; i++) s += env[i] * env[i + L]; ac[L] = s / (nF - L);
      if (L > maxL) break;
      const bpm = fps * 60 / L, wgt = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 110), 2));
      if (ac[L] * wgt > best) { best = ac[L] * wgt; bestL = L; }
    }
    if (bestL > minL && bestL <= maxL) {
      const a = ac[bestL - 1], b = ac[bestL], c = ac[bestL + 1], den2 = a - 2 * b + c;
      const shift = den2 ? 0.5 * (a - c) / den2 : 0; tempo = Math.round(fps * 60 / (bestL + shift));
      clarity = e0 > 0 ? ac[bestL] / e0 : 0;
    }
  }
  // Key estimate
  const ch = Array.from(chroma), tot = ch.reduce((s, v) => s + v, 0) || 1;
  let key = null, keyScore = -2;
  for (let t = 0; t < 12; t++) {
    const rot = ch.map((_, i) => ch[(i + t) % 12]);
    const cM = corr(rot, MAJ), cm = corr(rot, MIN);
    if (cM > keyScore) { keyScore = cM; key = `${NOTES[t]} major`; }
    if (cm > keyScore) { keyScore = cm; key = `${NOTES[t]} minor`; }
  }
  const topPc = ch.map((v, i) => [NOTES[i], v / tot]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  // Loudness
  const active = Array.from(rmsDb).filter(v => v > -70).sort((a, b) => a - b);
  const pct = p => active.length ? active[Math.min(active.length - 1, Math.floor(p * active.length))] : -120;
  let sq = 0, peak = 0; for (let i = 0; i < x.length; i++) { sq += x[i] * x[i]; const a = Math.abs(x[i]); if (a > peak) peak = a; }
  const silence = rmsDb.reduce((s, v) => s + (v < -50 ? 1 : 0), 0) / nF;
  const seg = 24, timeline = [];
  for (let s = 0; s < seg; s++) { const a = Math.floor(s * nF / seg), b = Math.max(a + 1, Math.floor((s + 1) * nF / seg)); let m = 0; for (let i = a; i < b; i++) m += Math.pow(10, rmsDb[i] / 10); timeline.push(Math.round(10 * Math.log10(m / (b - a) + 1e-12))); }
  return {
    spec, W, R, timeline, tempo, clarity, key, keyScore, topPc,
    avgDb: 10 * Math.log10(sq / x.length + 1e-12), peakDb: 20 * Math.log10(peak + 1e-9),
    range: pct(0.95) - pct(0.10), silence, centroid: cenW ? cenSum / cenW : 0, seconds: x.length / sr, fmin, fmax,
  };
}

function drawSpectrogram(a, label) {
  const { spec, W, R, timeline } = a, padL = 44, padB = 20, eh = 46;
  const c = document.createElement("canvas"); c.width = W + padL; c.height = R + eh + padB + 8;
  const g = c.getContext("2d"); g.fillStyle = "#0b0f1c"; g.fillRect(0, 0, c.width, c.height);
  let mx = -120; for (const v of spec) if (v > mx) mx = v;
  const img = g.createImageData(W, R);
  for (let r = 0; r < R; r++) for (let x = 0; x < W; x++) {
    const v = Math.max(0, Math.min(1, (spec[r * W + x] - (mx - 80)) / 80));
    const o = ((R - 1 - r) * W + x) * 4;
    img.data[o] = Math.round(255 * Math.min(1, v * 1.6)); img.data[o + 1] = Math.round(255 * Math.max(0, v * 1.4 - 0.4)); img.data[o + 2] = Math.round(255 * Math.max(0, 0.45 - v) + 255 * Math.max(0, v - 0.85) * 4); img.data[o + 3] = 255;
  }
  g.putImageData(img, padL, 0);
  g.fillStyle = "#cfd6ea"; g.font = "11px monospace"; g.textBaseline = "middle";
  for (const f of [100, 500, 1000, 2000, 4000]) { const r = R * Math.log(f / a.fmin) / Math.log(a.fmax / a.fmin); if (r > 0 && r < R) g.fillText(f >= 1000 ? `${f / 1000}k` : `${f}`, 4, R - r); }
  // Loudness strip
  const top = R + 6, mn = Math.min(...timeline), mxT = Math.max(...timeline), span = Math.max(6, mxT - mn);
  g.strokeStyle = "#fb8a4c"; g.lineWidth = 2; g.beginPath();
  timeline.forEach((v, i) => { const x = padL + (i + 0.5) * W / timeline.length, y = top + eh - 4 - (v - mn) / span * (eh - 8); i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.stroke(); g.fillText("loud", 4, top + 6); g.fillText("soft", 4, top + eh - 6);
  g.textBaseline = "alphabetic"; const by = c.height - 6;
  g.fillText("0:00", padL, by); const end = fmtTime(a.seconds); g.fillText(end, padL + W - g.measureText(end).width, by);
  if (label) g.fillText(label, padL + W / 2 - g.measureText(label).width / 2, by);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}

async function analyseAudioFile(file, opts = {}) {
  const e = ext(file.name), LIMIT = 24e6, caps = await capsReady;
  let ab = await file.arrayBuffer(); const tags = e === "mp3" ? parseId3(ab) : {};
  let partial = false;
  if (ab.byteLength > LIMIT && !opts.video) {
    if (e === "mp3") { ab = ab.slice(0, LIMIT); partial = true; }
    else if (e === "wav") { ab = truncWav(ab, LIMIT); partial = true; }
    else throw new Error(`This ${e.toUpperCase()} file is too large to analyse here (max 24 MB). Convert it to MP3 or trim it.`);
  }
  const { x: full, channels } = await decodeMono16k(ab); ab = null;
  const sr = 16000, decodedSec = full.length / sr, total = opts.duration && isFinite(opts.duration) ? Math.max(opts.duration, decodedSec) : decodedSec;
  const maxSec = 360, x = full.subarray(0, Math.min(full.length, maxSec * sr));
  const a = await analyseSignal(x, sr);
  const spec = drawSpectrogram(a, `spectrogram + loudness · first ${fmtTime(a.seconds)}`);
  let clip = null;
  if (caps.listen) {
    const maxLen = opts.video ? 60 : 90;
    const start = decodedSec <= maxLen ? 0 : Math.min(30, decodedSec * 0.1);
    clip = await b64(wav16(full.subarray(Math.floor(start * sr), Math.floor(Math.min(decodedSec, start + maxLen) * sr)), sr));
  }
  const beat = a.tempo == null ? "not measurable (clip too short)" : `about ${a.tempo} BPM (estimate; beat is ${a.clarity > 0.35 ? "steady and clear" : a.clarity > 0.18 ? "present but soft" : "weak or absent, free-flowing or ambient"})`;
  const bright = a.centroid < 1200 ? "warm/dark" : a.centroid < 2500 ? "balanced" : "bright";
  const lines = [
    `Duration: ${fmtTime(total)}${partial || a.seconds + 1 < total ? ` (measurements below cover the first ${fmtTime(a.seconds)})` : ""}. Channels: ${channels === 1 ? "mono" : channels === 2 ? "stereo" : channels}.`,
    Object.keys(tags).length ? `Embedded tags: ${Object.entries(tags).map(([k, v]) => `${k} "${v}"`).join(", ")}.` : "",
    `Tempo: ${beat}.`,
    `Tonal centre: Western key estimate ${a.key} (confidence ${a.keyScore.toFixed(2)}); strongest pitch classes ${a.topPc.map(([n, s]) => `${n} ${Math.round(s * 100)}%`).join(", ")}. In Indian music the strongest pitch class is often the tonic or drone (Sa).`,
    `Loudness: average ${a.avgDb.toFixed(1)} dBFS, peak ${a.peakDb.toFixed(1)} dBFS, dynamic range about ${Math.round(a.range)} dB, near-silent ${Math.round(a.silence * 100)}% of the time.`,
    `Tone colour: spectral centroid about ${Math.round(a.centroid)} Hz (${bright}).`,
    `Loudness over time (24 equal slices, dBFS): ${a.timeline.join(" ")}.`,
    `The attached spectrogram image shows time left to right, pitch low to high (log scale, 50 Hz to 8 kHz), brighter = louder; the orange line under it is loudness over time.`,
  ].filter(Boolean);
  return { facts: lines.join("\n"), spec, clip, meta: `${fmtTime(total)}${a.tempo ? ` · ~${a.tempo} BPM` : ""}` };
}

/* ---------- Per-type preparation ---------- */
const PREP = {
  async image(a) {
    const url = URL.createObjectURL(a.file), img = new Image(); img.src = url;
    try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new Error("This image format can't be opened in the browser. Save it as JPG or PNG and attach again."); }
    const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
    a.thumb = url; a.meta = `${w}×${h}`;
    a.payload = { images: [{ media_type: "image/jpeg", data: canvasJpeg(img, w, h, 1568, 0.86) }], facts: `Image 1 is the attached picture. Original size ${w}×${h} px, aspect ratio ${ratio(w, h)}${h > w ? " (portrait)" : w > h ? " (landscape)" : " (square)"}.` };
  },
  async pdf(a) {
    if (a.file.size <= 3.3e6) { a.meta = ""; a.payload = { pdf: await b64(a.file), facts: "The full PDF is attached." }; return; }
    await loadScript(PDFJS); window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    const doc = await window.pdfjsLib.getDocument({ data: await a.file.arrayBuffer() }).promise;
    let text = "", chars = 0;
    for (let p = 1; p <= doc.numPages && text.length < 80000; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const pt = tc.items.map(i => i.str + (i.hasEOL ? "\n" : " ")).join(""); chars += pt.trim().length; text += `\n[Page ${p}]\n` + pt;
    }
    const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 1 }), sc = Math.min(2, 1400 / Math.max(vp.width, vp.height)), v2 = pg.getViewport({ scale: sc });
    const c = document.createElement("canvas"); c.width = v2.width; c.height = v2.height;
    await pg.render({ canvasContext: c.getContext("2d"), viewport: v2 }).promise;
    a.meta = `${doc.numPages} pages`;
    a.payload = { text: text.slice(0, 80000), images: [{ media_type: "image/jpeg", data: c.toDataURL("image/jpeg", 0.8).split(",")[1] }], facts: `Large PDF with ${doc.numPages} pages. Its text was extracted in the browser${text.length >= 80000 ? " and cut at 80,000 characters" : ""}${chars < 50 ? " but almost no text was found (it may be scanned images)" : ""}. Image 1 is page 1.` };
  },
  async docx(a) {
    await loadScript(MAMMOTH);
    const r = await window.mammoth.extractRawText({ arrayBuffer: await a.file.arrayBuffer() });
    const t = (r.value || "").trim(); if (!t) throw new Error("No text found in this Word file.");
    a.meta = `${words(t)} words`; a.payload = { text: t.slice(0, 80000), facts: `Word document; text extracted in the browser${t.length > 80000 ? " and cut at 80,000 characters" : ""}.` };
  },
  async text(a) {
    const t = (await a.file.text()).trim(); if (!t) throw new Error("This file is empty.");
    a.meta = `${words(t)} words`; a.payload = { text: t.slice(0, 80000), facts: `Text file (.${ext(a.file.name)})${t.length > 80000 ? ", cut at 80,000 characters" : ""}.` };
  },
  async audio(a) {
    let dur = null;
    try { const el = document.createElement("audio"); el.preload = "metadata"; const u = URL.createObjectURL(a.file); el.src = u; await waitEvent(el, "loadedmetadata", 8000); dur = isFinite(el.duration) ? el.duration : null; URL.revokeObjectURL(u); } catch {}
    const r = await analyseAudioFile(a.file, { duration: dur });
    a.thumb = "data:image/jpeg;base64," + r.spec; a.meta = r.meta;
    a.payload = { images: [{ media_type: "image/jpeg", data: r.spec }], facts: `Image 1 is a spectrogram of the audio.\n${r.facts}`, audioClip: r.clip };
  },
  async video(a) {
    const url = URL.createObjectURL(a.file), v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    try { await waitEvent(v, "loadedmetadata", 20000); } catch { URL.revokeObjectURL(url); throw new Error("This video format can't be opened in the browser. Convert it to MP4 (H.264) and attach again."); }
    if (!v.videoWidth) { URL.revokeObjectURL(url); a.kind = "audio"; return PREP.audio(a); }
    let dur = v.duration;
    if (!isFinite(dur)) { try { v.currentTime = 1e7; await waitEvent(v, "seeked", 8000); dur = v.duration; } catch {} }
    if (!isFinite(dur) || !dur) dur = 1;
    const W = v.videoWidth, H = v.videoHeight, n = Math.max(1, Math.min(8, Math.round(dur / 2)));
    const frames = [], times = [];
    for (let i = 0; i < n; i++) {
      const t = Math.min(Math.max(0, dur - 0.05), dur * (i + 0.5) / n);
      v.currentTime = t; try { await waitEvent(v, "seeked", 10000); } catch { continue; }
      frames.push(canvasJpeg(v, W, H, 768, 0.78)); times.push(t);
    }
    URL.revokeObjectURL(url);
    if (!frames.length) throw new Error("No frames could be read from this video. Convert it to MP4 (H.264).");
    a.thumb = "data:image/jpeg;base64," + frames[0];
    let facts = `Video ${fmtTime(dur)}, ${W}×${H} px, aspect ratio ${ratio(W, H)}${H > W ? " (vertical, Shorts/Reels format)" : " (horizontal)"}, ${fmtSize(a.file.size)}.\nImages 1 to ${frames.length} are frames sampled in order at ${times.map(fmtTime).join(", ")}.`;
    const images = frames.map(d => ({ media_type: "image/jpeg", data: d }));
    let clip = null;
    if (a.file.size <= 150e6 && dur <= 1200) {
      try { const r = await analyseAudioFile(a.file, { duration: dur, video: true }); images.push({ media_type: "image/jpeg", data: r.spec }); clip = r.clip; facts += `\n\nAUDIO TRACK (image ${images.length} is its spectrogram):\n${r.facts}`; }
      catch { facts += "\n\nThe audio track could not be read in the browser (it may have no sound or use an unsupported codec)."; }
    } else facts += "\n\nThe audio track was not analysed because the video is longer than 20 minutes or larger than 150 MB.";
    a.meta = `${fmtTime(dur)} · ${W}×${H}`;
    a.payload = { images, facts, audioClip: clip };
  },
  async doc() { throw new Error("Old .doc files can't be read. Save it as .docx or PDF and attach again."); },
  async other() { throw new Error("This file type isn't supported. Use an image, PDF, Word (.docx), text, audio or video file."); },
};

/* ---------- Attachment list ---------- */
const atts = []; let nextId = 1; const MAX_FILES = 8;
function addFiles(list, opts = {}) {
  for (const f of list) {
    if (atts.length >= MAX_FILES) { fail(`You can attach up to ${MAX_FILES} files.`); break; }
    const a = { id: nextId++, file: f, name: f.name, kind: kindOf(f), note: opts.voice ? "My voice note explaining what I want." : "", voice: !!opts.voice, status: "reading", payload: null, brief: null };
    atts.push(a); createItem(a);
    a.ready = (async () => {
      try { await PREP[a.kind](a); a.status = "ready"; }
      catch (e) { a.status = "error"; a.error = e.message || "This file could not be read."; if (!["doc", "other"].includes(a.kind)) console.warn(e); }
      updateItem(a);
    })();
  }
}
function createItem(a) {
  const li = document.createElement("li"); li.className = "file";
  li.innerHTML = `<div class="thumb"></div><div class="finfo"><div class="fname"></div><div class="fmeta"></div></div>
    <div class="fside"><span class="pill"></span><button type="button" class="x" aria-label="Remove file">×</button></div>
    <input class="fnote" type="text" maxlength="300" placeholder="What is this file for? (optional)">
    <div class="ferr" hidden></div>`;
  a.el = { li, thumb: li.querySelector(".thumb"), name: li.querySelector(".fname"), meta: li.querySelector(".fmeta"), pill: li.querySelector(".pill"), err: li.querySelector(".ferr"), note: li.querySelector(".fnote") };
  a.el.name.textContent = a.name; a.el.name.title = a.name;
  a.el.note.id = `note-${a.id}`; a.el.note.value = a.note; a.el.note.setAttribute("aria-label", `Note for ${a.name}`);
  a.el.note.oninput = () => { a.note = a.el.note.value; };
  li.querySelector(".x").onclick = () => {
    const i = atts.indexOf(a); if (i >= 0) atts.splice(i, 1);
    if (a.thumb && a.thumb.startsWith("blob:")) URL.revokeObjectURL(a.thumb);
    li.remove();
  };
  $("files").append(li); updateItem(a);
}
const PILL = { reading: ["Reading…", ""], ready: ["Ready", ""], analysing: ["Analysing…", ""], done: ["Analysed", "ok"], failed: ["Not analysed", "err"], error: ["Can't read", "err"] };
function updateItem(a) {
  if (!a.el) return;
  const label = a.voice ? "Voice" : KIND_LABEL[a.kind];
  a.el.meta.textContent = [label, fmtSize(a.file.size), a.meta].filter(Boolean).join(" · ");
  if (a.thumb && !a.el.thumb.querySelector("img")) { a.el.thumb.innerHTML = ""; const i = document.createElement("img"); i.alt = ""; i.src = a.thumb; a.el.thumb.append(i); }
  else if (!a.thumb) a.el.thumb.textContent = (ext(a.name) || label).slice(0, 4).toUpperCase();
  const [t, cls] = PILL[a.status] || ["", ""]; a.el.pill.textContent = t; a.el.pill.className = `pill ${cls}`;
  a.el.err.hidden = !a.error || (a.status !== "error" && a.status !== "failed"); a.el.err.textContent = a.error || "";
}

$("pick").onclick = () => $("file").click();
$("file").onchange = () => { addFiles([...$("file").files]); $("file").value = ""; };
const drop = $("drop");
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => { if (e.dataTransfer?.files?.length) addFiles([...e.dataTransfer.files]); });
document.addEventListener("paste", e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } });

/* ---------- Voice recording ---------- */
let rec = null, recTimer = null;
$("rec").onclick = async () => {
  if (rec) { rec.stop(); return; }
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return fail("Voice recording isn't supported in this browser. Attach an audio file instead.");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return fail("Microphone access was blocked. Allow it in your browser settings and try again."); }
  const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find(m => MediaRecorder.isTypeSupported?.(m)) || "";
  const chunks = [], started = Date.now();
  rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    stream.getTracks().forEach(t => t.stop()); clearInterval(recTimer);
    const t = (rec.mimeType || "audio/webm").split(";")[0], extn = t.includes("mp4") ? "m4a" : "webm";
    rec = null; $("rec").textContent = "● Record voice"; $("rec").classList.remove("on");
    if (!chunks.length) return;
    const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, "");
    addFiles([new File([new Blob(chunks, { type: t })], `voice-note-${stamp}.${extn}`, { type: t })], { voice: true });
  };
  rec.start(250); $("rec").classList.add("on");
  const show = () => { const s = (Date.now() - started) / 1000; $("rec").textContent = `■ Stop recording ${fmtTime(s)}`; if (s >= 180 && rec) rec.stop(); };
  show(); recTimer = setInterval(show, 250);
};

/* ---------- Talking to the server ---------- */
async function readStream(res, onText) {
  const reader = res.body.getReader(), dec = new TextDecoder(); let text = "";
  for (;;) { const { done, value } = await reader.read(); if (done) break; text += dec.decode(value, { stream: true }); onText && onText(text); }
  return text;
}
// The server stops each request before Netlify's 30-second limit and sends [[CONTINUE]];
// we then ask again with the text so far, and Claude carries on where it stopped.
// A continuation sometimes re-opens a code fence or repeats the last few words; trim that so the pieces join cleanly.
function joinSeam(prev, next) {
  let n = next.replace(/^\s*```(?:json)?\s*\n?/i, "");
  const tail = prev.slice(-300);
  for (let k = Math.min(tail.length, n.length, 300); k >= 12; k--) {
    if (tail.endsWith(n.slice(0, k))) { n = n.slice(k); break; }
  }
  return n;
}
async function postStream(url, bodyObj, signal, onText) {
  // Netlify stops each request at 30 seconds. The server marks a normal finish with [[DONE]];
  // a round that ends without it (stopped early, or cut by Netlify) is simply continued from where it got to.
  let full = "", empty = 0;
  const req = { ...bodyObj };
  const strip = t => t.replace(/\[\[LISTEN\]\][\s\S]*?(\[\[\/LISTEN\]\]|$)/, "").replace(/\[\[(START|CONTINUE|DONE)\]\]/g, "");
  for (let round = 0; round < 8; round++) {
    const res = await fetch(url, { method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify(full ? { ...req, partial: full } : req) });
    if (res.status === 429) throw new Error("Too many requests. Wait a minute and try again.");
    if (res.status === 413) throw new Error("This file is too large to send. Try a smaller or shorter file.");
    let text = "";
    if (res.ok) {
      const prefix = full;
      try { text = await readStream(res, t => onText && onText(prefix + strip(t))); }
      catch (e) { if (e.name === "AbortError") throw e; }  // connection dropped mid-way: keep what arrived
    } else if (![502, 504].includes(res.status)) {  // 502/504 = Netlify timed out: treat as an empty round and continue
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || "The server had a problem. Try again.");
    }
    if (text.includes("[[ERROR]]")) throw new Error("The AI stopped part-way. Try again.");
    const m = /\[\[LISTEN\]\]([\s\S]*?)\[\[\/LISTEN\]\]/.exec(text);
    if (m) { req.listenNotes = m[1]; req.listenTried = true; req.audioClip = null; }
    const piece = strip(text);
    full += full ? joinSeam(full, piece) : piece;
    if (text.includes("[[DONE]]")) return full;
    if (!piece.trim()) { if (++empty >= 3) throw new Error("The AI is busy and too slow to answer right now. Please try again in a minute, or choose Fast depth."); }
    else empty = 0;
  }
  return full;
}
async function analyseOne(a, idea, depth, signal) {
  const p = a.payload, req = { name: a.name, kind: a.voice ? "voice note" : a.kind, note: a.note.trim(), idea, depth, voice: a.voice, facts: p.facts || "", text: p.text || "", pdf: p.pdf || null, images: p.images || [], audioClip: p.audioClip || null };
  let body = JSON.stringify(req);
  const LIMIT = 5.6e6;
  if (body.length > LIMIT && req.audioClip) { req.audioClip = null; req.facts += "\n(The audio clip was too large to send, so no audio model listened to it.)"; body = JSON.stringify(req); }
  while (body.length > LIMIT && req.images.length > 2) { req.images = req.images.filter((_, i) => i % 2 === 0); req.facts += "\n(Some frames were dropped to fit the upload limit.)"; body = JSON.stringify(req); }
  if (body.length > LIMIT) throw new Error("This file is too large to send. Try a smaller or shorter file.");
  return (await postStream("/api/analyze", req, signal)).trim();
}
async function pool(items, size, fn) {
  let i = 0; const run = async () => { while (i < items.length) { const it = items[i++]; await fn(it); } };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
}

/* ---------- Rendering output ---------- */
function render(text) {
  const [prompt, notes] = text.split("===NOTES===");
  last = prompt.trim();
  $("out").textContent = last || "Forging...";
  $("out").classList.toggle("placeholder", !last);
  $("wOut").textContent = words(last);
  if (notes && notes.trim()) {
    $("notesList").innerHTML = "";
    notes.split("\n").map(l => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean).forEach(l => {
      const li = document.createElement("li"); li.textContent = l; $("notesList").append(li);
    });
    $("notes").hidden = false;
  }
}
function showBriefs(list) {
  $("briefs").innerHTML = "";
  list.forEach(b => {
    const h = document.createElement("h4"); h.textContent = `${b.name} · ${b.kind}`;
    const p = document.createElement("pre"); p.textContent = b.brief;
    $("briefs").append(h, p);
  });
  $("briefsSum").textContent = `What Claude found in your attachments (${list.length})`;
  $("briefsBox").hidden = !list.length;
}
function fail(msg) { $("status").className = "status err"; $("status").textContent = msg; }

/* ---------- Scene Studio: plan the film, then write image + video prompts per scene ---------- */
let scn = null; // { plan, options, results: {n: {...}}, errors: {n: msg} }
function showSceneMode(on) { $("scenesOut").hidden = !on; $("out").hidden = on; if (on) $("meter").hidden = true; }
function parseJSON(t) {
  let x = String(t).trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const a = x.indexOf("{"), b = x.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("No JSON found.");
  x = x.slice(a, b + 1);
  try { return JSON.parse(x); } catch { return JSON.parse(x.replace(/,\s*([}\]])/g, "$1")); }
}
// Claude answers in a labelled text format ([[TAG]] sections, "key: value" lines); JSON is built here so stray quotes can't break it.
function sections(t) {
  const parts = String(t).replace(/```[a-z]*\n?/gi, "").split(/\[\[([A-Z_]+)\]\]/), out = [];
  for (let i = 1; i < parts.length; i += 2) out.push([parts[i], (parts[i + 1] || "").trim()]);
  return out;
}
function fields(body) {
  const o = {}; let key = null;
  for (const raw of body.split("\n")) {
    const line = raw.trim(), m = /^([a-z_]+):\s*(.*)$/.exec(line);
    if (m) { key = m[1]; o[key] = m[2].trim(); } else if (key && line) o[key] += " " + line;
  }
  for (const k in o) if (/^(none|n\/a|-)$/i.test(o[k])) o[k] = "";
  return o;
}
const none = v => (!v || /^(none|n\/a|-)$/i.test(String(v).trim())) ? "" : String(v).trim();
function parsePlan(t) {
  const plan = { title: "", logline: "", style_bible: {}, characters: [], scenes: [], notes: "" };
  for (const [tag, body] of sections(t)) {
    if (tag === "TITLE") plan.title = body.split("\n")[0].trim();
    else if (tag === "LOGLINE") plan.logline = body;
    else if (tag === "STYLE") plan.style_bible = fields(body);
    else if (tag === "CHARACTER") { const f = fields(body); if (f.id || f.name) plan.characters.push(f); }
    else if (tag === "SCENE") {
      const f = fields(body); if (!f.title && !f.beat) continue;
      plan.scenes.push({ n: parseInt(f.n, 10) || plan.scenes.length + 1, title: f.title || "", beat: f.beat || "", duration_s: parseInt(f.duration_s, 10) || 6, shot: f.shot || "",
        characters: (f.characters || "").split(/[,\s]+/).filter(Boolean), dialogue: none(f.dialogue) || null });
    }
    else if (tag === "NOTES") plan.notes = none(body);
  }
  if (!plan.scenes.length) throw new Error("No scenes were found in the plan.");
  return plan;
}
function parseScene(t, n, aspect) {
  const sec = Object.fromEntries(sections(t));
  if (!sec.IMAGE_PROMPT || !sec.VIDEO_PROMPT) throw new Error("the answer was incomplete");
  const vf = fields(sec.VIDEO_FIELDS || ""), ls = fields(sec.LIP_SYNC || "");
  const { duration_s, ...vrest } = vf;
  return {
    n,
    image: { prompt: sec.IMAGE_PROMPT, negative_prompt: none(sec.IMAGE_NEGATIVE), ...fields(sec.IMAGE_FIELDS || ""), aspect_ratio: aspect },
    video: { prompt: sec.VIDEO_PROMPT, negative_prompt: none(sec.VIDEO_NEGATIVE), duration_s: parseInt(duration_s, 10) || 6, ...vrest, aspect_ratio: aspect,
      lip_sync: { needed: /^y/i.test(ls.needed || ""), base_mouth: ls.base_mouth || "", line: ls.line || "", how_to: ls.how_to || "" } },
    notes: none(sec.NOTES),
  };
}
const slug = t => String(t || "promptforge").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "promptforge";
const pad2 = n => String(n).padStart(2, "0");
function imageText(r) { return `${r.image.prompt}${r.image.negative_prompt ? `\n\nNegative prompt: ${r.image.negative_prompt}` : ""}`; }
function videoText(r) {
  const v = r.video, ls = v.lip_sync;
  return `${v.prompt}${v.negative_prompt ? `\n\nNegative prompt: ${v.negative_prompt}` : ""}\n\nDuration: ${v.duration_s || ""}s · Aspect ratio: ${v.aspect_ratio || scn.options.aspect}${ls && ls.needed ? `\n\nLip-sync: ${ls.base_mouth || ""}${ls.line ? `\nLine: ${ls.line}` : ""}${ls.how_to ? `\n${ls.how_to}` : ""}` : ""}`;
}
function imageJSON(r) { return { scene: r.n, title: r.title, ...r.image }; }
function videoJSON(r) { return { scene: r.n, title: r.title, start_frame: `scene-${pad2(r.n)} image`, ...r.video }; }
function done() { return (scn?.plan?.scenes || []).map(s => scn.results[s.n]).filter(Boolean); }
function exportImages() {
  const p = scn.plan;
  return { project: p.title, logline: p.logline, aspect_ratio: scn.options.aspect, image_ai: scn.options.imageModel, style_bible: p.style_bible, characters: p.characters, scenes: done().map(imageJSON) };
}
function exportVideos() {
  const p = scn.plan;
  return { project: p.title, aspect_ratio: scn.options.aspect, video_ai: scn.options.videoModel,
    workflow: "Generate each scene's image first, then use it as the start frame for the matching video prompt. For scenes with lip_sync.needed, run the finished clip through a lip-sync tool (SyncLabs, Hedra or Wav2Lip) with your voice track.",
    scenes: done().map(videoJSON) };
}
function exportAll() { return JSON.stringify({ images: exportImages(), videos: exportVideos() }, null, 2); }

async function copyText(btn, text) {
  const label = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; }
  catch { const ta = document.createElement("textarea"); ta.value = text; document.body.append(ta); ta.select(); try { document.execCommand("copy"); btn.textContent = "Copied"; } catch { btn.textContent = "Copy failed"; } ta.remove(); }
  setTimeout(() => (btn.textContent = label), 1500);
}
function download(name, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function btn(label, onclick) { const b = document.createElement("button"); b.type = "button"; b.className = "ghost sm"; b.textContent = label; b.onclick = onclick; return b; }
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

function renderScenes() {
  const box = $("scenesOut"); box.innerHTML = "";
  if (!scn) return;
  const p = scn.plan, head = el("div", "sc-head");
  head.append(el("h3", "", p.title || "Your film"), el("p", "", `${p.logline || ""} · ${scn.options.aspect} · ${p.scenes.length} scenes`));
  const actions = el("div", "row");
  actions.append(
    btn("Download image JSON", () => download(`${slug(p.title)}-image-prompts.json`, exportImages())),
    btn("Download video JSON", () => download(`${slug(p.title)}-video-prompts.json`, exportVideos())),
    btn("Copy all image JSON", e => copyText(e.target, JSON.stringify(exportImages(), null, 2))),
    btn("Copy all video JSON", e => copyText(e.target, JSON.stringify(exportVideos(), null, 2))),
  );
  head.append(actions);
  const bible = el("details", "bible"); bible.append(el("summary", "", "Style bible and characters"));
  bible.append(el("pre", "sc-pre", JSON.stringify({ style_bible: p.style_bible, characters: p.characters }, null, 2)));
  if (p.notes) bible.append(el("p", "sc-note", p.notes));
  head.append(bible);
  const list = el("ol", "sc-list");
  p.scenes.forEach(s => { const li = el("li", "scene"); li.id = `scene-${s.n}`; list.append(li); });
  box.append(head, list);
  p.scenes.forEach(s => renderSceneCard(s.n));
}
function renderSceneCard(n) {
  const li = document.getElementById(`scene-${n}`); if (!li) return;
  const s = scn.plan.scenes.find(x => x.n === n) || {}, r = scn.results[n], err = scn.errors?.[n];
  li.innerHTML = "";
  const top = el("div", "sc-top"); top.append(el("b", "", `Scene ${n} · ${s.title || ""}`), el("span", "pill", `${(r?.video?.duration_s) || s.duration_s || "?"}s`));
  li.append(top, el("p", "sc-beat", s.beat || ""));
  if (!r) {
    if (err) { li.append(el("p", "sc-err", `Couldn't write this scene: ${err}`), btn("Try this scene again", () => runOneScene(n, new AbortController().signal).then(finishStatus))); }
    else li.append(el("p", "sc-wait", "Writing image and video prompts…"));
    return;
  }
  const blk = (label, text, json) => {
    const b = el("div", "sc-block"), h = el("div", "sc-bh"), acts = el("div", "row");
    acts.append(btn("Copy", e => copyText(e.target, text)), btn("Copy JSON", e => copyText(e.target, JSON.stringify(json, null, 2))));
    h.append(el("span", "label", label), acts); b.append(h, el("pre", "sc-pre", text)); return b;
  };
  li.append(blk("Image prompt", imageText(r), imageJSON(r)), blk("Video prompt (image to video)", videoText(r), videoJSON(r)));
  if (r.notes) li.append(el("p", "sc-note", r.notes));
}

async function runOneScene(n, signal) {
  scn.errors = scn.errors || {}; delete scn.errors[n]; delete scn.results[n]; renderSceneCard(n);
  try {
    const body = { mode: "scene", n, plan: scn.plan, idea: scn.idea, ctx: scn.ctx, depth: scn.depth, briefs: scn.briefs, options: scn.options };
    let r;
    try { r = parseScene(await postStream("/api/scenes", body, signal), n, scn.options.aspect); }
    catch (e) { if (e.name === "AbortError") throw e; r = parseScene(await postStream("/api/scenes", body, signal), n, scn.options.aspect); }
    r.n = n; r.title = r.title || scn.plan.scenes.find(x => x.n === n)?.title || "";
    scn.results[n] = r;
  } catch (e) {
    if (e.name === "AbortError") throw e;
    scn.errors[n] = e.message || "unknown problem";
  }
  renderSceneCard(n);
  last = exportAll(); $("copy").disabled = false;
}
function finishStatus() {
  const total = scn.plan.scenes.length, ok = done().length;
  $("status").className = ok === total ? "status" : "status err";
  $("status").textContent = ok === total
    ? `Done. ${total} scenes ready. Make each image first, then animate it with its video prompt.`
    : `${ok} of ${total} scenes ready. Use "Try this scene again" on the others.`;
  saveHistory(scn.idea || "(attachments)", JSON.stringify({ ...scn, briefs: [] }), "scenes");
}
async function runScenes(idea, depth, briefs) {
  const options = readStudio();
  $("scenesOut").innerHTML = '<p class="sc-wait">Planning your film: story beats, characters and shots…</p>';
  $("status").textContent = "Planning scenes...";
  const planText = await postStream("/api/scenes", { mode: "plan", idea, ctx: $("ctx").value.trim(), depth, briefs, options }, ctl.signal,
    t => { $("status").textContent = `Planning scenes... (${Math.round(t.length / 100) / 10}k characters)`; });
  let plan;
  try { plan = parsePlan(planText); }
  catch {
    $("status").textContent = "Re-planning (the first plan came back in a broken format)...";
    const again = await postStream("/api/scenes", { mode: "plan", idea, ctx: $("ctx").value.trim(), depth, briefs, options }, ctl.signal);
    try { plan = parsePlan(again); } catch { throw new Error("The scene plan came back incomplete twice. Please try again, or pick fewer scenes."); }
  }
  plan.scenes = plan.scenes.slice(0, 12).map((s, i) => ({ ...s, n: i + 1 }));
  scn = { plan, options, results: {}, errors: {}, idea, ctx: $("ctx").value.trim(), depth, briefs };
  renderScenes();
  let count = 0; const total = plan.scenes.length;
  const say = () => { $("status").textContent = `Writing scene prompts (${count}/${total})... each scene takes about 30 to 60 seconds.`; };
  say();
  await pool(plan.scenes, 3, async s => { await runOneScene(s.n, ctl.signal); count++; say(); });
  finishStatus();
}

/* ---------- Forge ---------- */
$("go").onclick = async () => {
  const idea = $("idea").value.trim(), depth = $("depth").value;
  ctl = new AbortController();
  $("go").disabled = true; $("stop").hidden = false; $("copy").disabled = true;
  $("status").className = "status";
  try {
    if (atts.some(a => a.status === "reading")) { $("status").textContent = "Reading your attachments..."; await Promise.all(atts.map(a => a.ready)); }
    const usable = atts.filter(a => a.payload);
    if (!idea && !usable.length) throw new Error("Type a rough prompt or attach a file.");
    $("notes").hidden = true; $("briefsBox").hidden = true;
    showSceneMode(type === "scenes");
    $("out").textContent = "Forging..."; $("out").classList.add("placeholder");
    $("meter").hidden = type === "scenes"; $("wIn").textContent = words(idea); $("wOut").textContent = "0";

    const briefs = [];
    if (usable.length) {
      let doneCount = 0;
      const say = () => { $("status").textContent = `Analysing attachments (${doneCount}/${usable.length})... audio and video take a little longer.`; };
      say();
      await pool(usable, 3, async a => {
        const key = `${a.note.trim()}|${idea}|${depth === "quick" ? "q" : "d"}`;
        if (!(a.brief && a.briefKey === key)) {
          a.status = "analysing"; a.error = ""; updateItem(a);
          try { a.brief = await analyseOne(a, idea, depth, ctl.signal); a.briefKey = key; a.status = "done"; }
          catch (e) { if (e.name === "AbortError") throw e; a.brief = null; a.status = "failed"; a.error = e.message; }
          updateItem(a);
        }
        doneCount++; say();
      });
      usable.forEach(a => briefs.push({ name: a.name, kind: a.voice ? "voice note" : KIND_LABEL[a.kind], note: a.note.trim(), brief: a.brief || `(This file could not be analysed: ${a.error}. Rely on the user's note.)` }));
      showBriefs(briefs.filter(b => !b.brief.startsWith("(This file could not")));
    }

    if (type === "scenes") { await runScenes(idea, depth, briefs, usable); return; }

    $("status").textContent = "Thinking...";
    const text = await postStream("/api/forge", { idea, ctx: $("ctx").value.trim(), type, target: $("target").value, depth, briefs }, ctl.signal, t => { $("status").textContent = "Writing..."; render(t); });
    render(text);
    const failed = atts.filter(a => a.status === "failed" || a.status === "error").length;
    $("status").textContent = !text.includes("===NOTES===")
      ? "Done, but the answer may have been cut short. Try Balanced depth or a shorter request."
      : failed ? `Done. ${failed} attachment${failed > 1 ? "s" : ""} could not be used; see the red notes.` : "Done. Copy it into your AI.";
    if (last) saveHistory(idea || `(attachments: ${usable.map(a => a.name).join(", ")})`, last);
  } catch (e) {
    if (e.name === "AbortError") $("status").textContent = "Stopped.";
    else fail(e.message || "Something went wrong. Try again.");
  } finally {
    $("go").disabled = false; $("stop").hidden = true; $("copy").disabled = !last;
  }
};
$("stop").onclick = () => ctl && ctl.abort();

$("copy").onclick = async () => {
  if (!$("scenesOut").hidden && scn) last = exportAll();
  try { await navigator.clipboard.writeText(last); $("copy").textContent = "Copied"; }
  catch { const r = document.createRange(); r.selectNodeContents($("out")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); $("copy").textContent = "Press Ctrl+C"; }
  setTimeout(() => $("copy").textContent = "Copy", 1800);
};

/* ---------- History (this browser only) ---------- */
function loadHistory() { try { return JSON.parse(localStorage.getItem("pf-history") || "[]"); } catch { return []; } }
function saveHistory(idea, prompt, kind = "prompt") {
  const h = [{ idea, prompt, kind, t: Date.now() }, ...loadHistory()].slice(0, 8);
  try { localStorage.setItem("pf-history", JSON.stringify(h)); } catch {}
  drawHistory();
}
function drawHistory() {
  const h = loadHistory(); $("historyWrap").hidden = !h.length; $("history").innerHTML = "";
  h.forEach(item => {
    const b = document.createElement("button"); b.className = "hist-item";
    const s = document.createElement("span"); s.textContent = (item.kind === "scenes" ? "🎬 " : "") + item.idea;
    const sm = document.createElement("small"); sm.textContent = new Date(item.t).toLocaleDateString();
    b.append(s, sm);
    b.onclick = () => {
      $("idea").value = item.idea.startsWith("(attachments:") ? "" : item.idea; $("notes").hidden = true; $("copy").disabled = false;
      if (item.kind === "scenes") { try { scn = JSON.parse(item.prompt); showSceneMode(true); renderScenes(); last = exportAll(); return; } catch {} }
      showSceneMode(false); last = item.prompt; $("out").textContent = item.prompt; $("out").classList.remove("placeholder");
    };
    $("history").append(b);
  });
}
drawHistory();
