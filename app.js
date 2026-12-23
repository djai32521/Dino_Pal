/* 다이노 펫 — Google AI Studio(Gemini API)로 만든 픽셀아트 공룡 다마고치
 * 서버 없이 브라우저에서 Gemini REST API를 직접 호출합니다(키가 없어도 펫 키우기는 전부 가능).
 * 픽셀아트: 캔버스 도형을 64×64 저해상도에 그린 뒤 → 팔레트 양자화 → 1px 외곽선 → 화면에 정수배 확대. */
(() => {
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const API = "https://generativelanguage.googleapis.com/v1beta/models/";
const Q = new URLSearchParams(location.search);
const DEMO = Q.has("demo");
const state = {
  lang: Q.get("lang") || localStorage.getItem("dinopal.lang") || "ko",
  key: localStorage.getItem("dinopal.key") || "",
  model: localStorage.getItem("dinopal.model") || "gemini-4-neon",
  sound: localStorage.getItem("dinopal.sound") !== "off",
};
if (!I18N[state.lang]) state.lang = "ko";
const t = (k, v = {}) => String(I18N[state.lang][k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x] ?? "");
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 2800); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Gemini ---------- */
async function gemini(text, schema, temperature = 0.9) {
  if (!state.key) throw new Error(t("needKey"));
  const body = { contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature } };
  if (schema) Object.assign(body.generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  const r = await fetch(API + encodeURIComponent(state.model) + ":generateContent", {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": state.key }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  const out = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return schema ? JSON.parse(out) : out;
}
const CHAT_SCHEMA = {
  type: "OBJECT",
  properties: {
    reply: { type: "STRING", description: "공룡의 대답 1~2문장, 귀여운 아이 말투, 이모지 최대 1개" },
    emotion: { type: "STRING", enum: ["happy", "excited", "shy", "sleepy", "hungry", "grumpy", "curious"] },
    action: { type: "STRING", enum: ["none", "jump", "dance", "spin", "nap"], description: "대답과 함께 할 몸짓" },
    happyDelta: { type: "INTEGER", description: "이 대화로 바뀌는 행복도 -5~10" },
  },
  required: ["reply", "emotion", "action", "happyDelta"],
};
const SPRITE_SCHEMA = {
  type: "OBJECT",
  properties: {
    name: { type: "STRING", description: "아이템 이름(짧게)" },
    slot: { type: "STRING", enum: ["head", "face", "neck"] },
    palette: { type: "ARRAY", minItems: 2, maxItems: 6, items: { type: "STRING", description: "#rrggbb" } },
    rows: { type: "ARRAY", minItems: 4, maxItems: 16, items: { type: "STRING", description: "'.'=투명, '1'~'6'=palette 번호" } },
    comment: { type: "STRING", description: "공룡이 이 옷을 입고 하는 한마디" },
  },
  required: ["name", "slot", "palette", "rows", "comment"],
};
const DIARY_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    entry: { type: "STRING", description: "공룡 1인칭 그림일기 3~4문장" },
    sticker: { type: "STRING", description: "오늘을 나타내는 이모지 1개" },
    tomorrow: { type: "STRING", description: "내일 하고 싶은 일 한 문장" },
  },
  required: ["title", "entry", "sticker", "tomorrow"],
};

/* ---------- 사운드(WebAudio 합성) ---------- */
let AC = null;
function beep(notes, type = "triangle", vol = 0.16) {
  if (!state.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    let t0 = AC.currentTime;
    for (const [f, d] of notes) {
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.02); t0 += d * 0.8;
    }
  } catch { /* 오디오 미지원 */ }
}
const SFX = {
  pet: () => beep([[880, 0.06], [1175, 0.09]]), eat: () => beep([[330, 0.05], [262, 0.05], [330, 0.05], [262, 0.06]], "square", 0.08),
  catch: () => beep([[988, 0.05], [1319, 0.08]], "square", 0.08), star: () => beep([[784, 0.06], [1047, 0.06], [1568, 0.12]], "square", 0.08),
  bonk: () => beep([[160, 0.14]], "sawtooth", 0.12), bath: () => beep([[600, 0.05], [800, 0.05], [700, 0.05], [900, 0.06]], "sine", 0.12),
  sleep: () => beep([[523, 0.2], [392, 0.2], [330, 0.4]], "sine", 0.12), wake: () => beep([[392, 0.1], [523, 0.1], [659, 0.18]]),
  evolve: () => beep([[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]], "square", 0.1), tap: () => beep([[440, 0.05]], "square", 0.08),
  no: () => beep([[300, 0.1], [220, 0.16]], "square", 0.08), magic: () => beep([[1047, 0.06], [1319, 0.06], [1568, 0.06], [2093, 0.14]], "sine", 0.12),
};

/* ---------- 펫 데이터 ---------- */
const SPECIES = [
  { body: "#7fd8a6", belly: "#effbe6", spike: "#ff9f68", dark: "#5bb886" },
  { body: "#ff9a9a", belly: "#fff0e0", spike: "#ffd166", dark: "#e57a7f" },
  { body: "#82c8ff", belly: "#eef8ff", spike: "#c18cff", dark: "#5fa8e6" },
  { body: "#ffd84d", belly: "#fffbe2", spike: "#ff7aa2", dark: "#e9b92f" },
  { body: "#b9a1ff", belly: "#f4eeff", spike: "#4fe0c0", dark: "#977fe6" },
];
const STAGES = { egg: { s: 1 }, baby: { s: 0.72, next: 60 }, kid: { s: 0.86, next: 200 }, adult: { s: 1 } };
const grid = (w, h, f) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => f(x, y) || ".").join(""));
const heartLens = [".11.11.", "1311111", "1111111", ".11111.", "..111..", "...1..."];
const BUILTIN = [
  { id: "party", slot: "head", name: { ko: "파티 모자", en: "Party hat" }, palette: ["#ff6fa5", "#ffd23f", "#ffffff"],
    rows: grid(11, 13, (x, y) => { if (y <= 1) return Math.abs(x - 5) <= 1 - y ? "3" : Math.abs(x - 5) <= 1 && y === 1 ? "3" : null; if (y === 12) return "2"; const hw = Math.round((y - 1) * 0.5); if (Math.abs(x - 5) <= hw) return (x + y) % 4 === 0 ? "2" : "1"; }) },
  { id: "crown", slot: "head", name: { ko: "왕관", en: "Crown" }, palette: ["#ffcf3f", "#ff4d6d", "#4dabf7", "#fff3b0"],
    rows: grid(17, 9, (x, y) => { if (y >= 4) { if (y === 6 && (x === 4 || x === 12)) return "2"; if (y === 6 && x === 8) return "3"; if (y === 4 && x % 2 === 0) return "4"; return "1"; } for (const sx of [0, 4, 8, 12, 16]) if (Math.abs(x - sx) <= Math.floor(y / 1.4)) return y === 0 ? "2" : "1"; }) },
  { id: "bow", slot: "head", name: { ko: "리본", en: "Bow" }, palette: ["#ff5d8f", "#c9184a", "#ffc2d4"],
    rows: grid(15, 7, (x, y) => { if (Math.abs(x - 7) <= 1 && Math.abs(y - 3) <= 1) return "2"; for (const cx of [3, 11]) { const d = Math.hypot((x - cx) / 3.6, (y - 3) / 3.2); if (d <= 1) return d < 0.45 ? "3" : "1"; } }) },
  { id: "glasses", slot: "face", name: { ko: "동그란 안경", en: "Round glasses" }, palette: ["#3d2b56"],
    rows: grid(19, 7, (x, y) => { for (const cx of [3, 15]) if (Math.abs(Math.hypot(x - cx, y - 3) - 3) < 0.62) return "1"; if (y === 2 && x >= 6 && x <= 12) return "1"; }) },
  { id: "shades", slot: "face", name: { ko: "선글라스", en: "Sunglasses" }, palette: ["#1d1630", "#3a2f5c", "#ffffff"],
    rows: grid(19, 6, (x, y) => { if (y === 0) return "1"; for (const cx of [3, 15]) if (Math.abs(x - cx) <= 3 && y <= 4 && !(y === 4 && Math.abs(x - cx) > 2)) return x === cx - 1 && y === 2 ? "3" : "2"; if (y === 1 && x >= 6 && x <= 12) return "1"; }) },
  { id: "scarf", slot: "neck", name: { ko: "줄무늬 목도리", en: "Striped scarf" }, palette: ["#ff595e", "#ffffff", "#d63c43"],
    rows: grid(26, 9, (x, y) => { if (y <= 3) { if ((y === 0 || y === 3) && (x === 0 || x === 25)) return; return x % 5 === 2 ? "2" : y === 3 ? "3" : "1"; } if (x >= 17 && x <= 21) return y === 6 ? "2" : y === 8 ? (x % 2 ? "1" : null) : "1"; }) },
  { id: "bowtie", slot: "neck", name: { ko: "나비넥타이", en: "Bow tie" }, palette: ["#2b4a9a", "#ffd23f", "#4f74d6"],
    rows: grid(13, 7, (x, y) => { if (Math.abs(x - 6) <= 1 && Math.abs(y - 3) <= 1) return "2"; const dx = Math.abs(x - 6); if (dx >= 2 && Math.abs(y - 3) <= 0.5 + (dx - 1) * 0.55) return y === 2 && dx > 3 ? "3" : "1"; }) },
];
// ?demo에서 "Gemini가 만든 것처럼" 보여 주는 사전 생성 스프라이트(실제 Gemini 응답과 같은 형식)
const DEMO_ITEMS = [
  { id: "ai-wizard", slot: "head", ai: true, name: { ko: "별빛 마법사 모자", en: "Starlight wizard hat" }, palette: ["#7b5cff", "#ffe066", "#a48bff", "#4a2fbf"],
    rows: grid(21, 16, (x, y) => { if (y >= 14) return Math.abs(x - 10) <= (y === 14 ? 10 : 8) ? "4" : null; if (y === 13) return Math.abs(x - 10) <= 6 ? "2" : null; const cx = 10 + (12 - y) * 0.22, hw = y * 0.5; if (Math.abs(x - cx) <= hw + 0.3) { if ((x === 9 && y === 7) || (x === 12 && y === 10) || (x === 8 && y === 11) || (x === 11 && y === 4)) return "2"; if (y === 0) return "2"; return x < cx - hw * 0.4 ? "3" : "1"; } }),
    comment: { ko: "수리수리 공룡수리! 마법 쓰는 공룡이다~ ✨", en: "Abraca-dino! I'm a wizard now ✨" } },
  { id: "ai-flower", slot: "head", ai: true, name: { ko: "봄꽃 화관", en: "Spring flower crown" }, palette: ["#5cb85c", "#ff8fab", "#c3a6ff", "#8ad8ff", "#ffe066", "#3f9a46"],
    rows: grid(23, 7, (x, y) => { for (const [k, cx] of [2, 7, 11, 15, 20].entries()) { const c = String(2 + (k % 3)), dx = Math.abs(x - cx), dy = Math.abs(y - 2); if (dx === 0 && dy === 0) return "5"; if (dx + dy <= 2 && dx <= 1.5 && dy <= 2) return c; } if (y === 5) return "1"; if (y === 6 && x % 3 === 1) return "6"; if (y === 4 && x % 4 === 0) return "1"; }),
    comment: { ko: "꽃 냄새 킁킁… 나 봄 공룡 같아? 🌸", en: "Sniff sniff… do I look like spring? 🌸" } },
  { id: "ai-hearts", slot: "face", ai: true, name: { ko: "하트 선글라스", en: "Heart sunglasses" }, palette: ["#ff4d8d", "#7a1f45", "#ffffff"],
    rows: heartLens.map((r, y) => r + (y === 1 ? "22222" : ".....") + r),
    comment: { ko: "세상이 온통 핑크색이야! 💖", en: "The whole world is pink! 💖" } },
  { id: "ai-bandana", slot: "neck", ai: true, name: { ko: "별무늬 반다나", en: "Star bandana" }, palette: ["#3a86ff", "#ffe066", "#2a64c9"],
    rows: grid(24, 9, (x, y) => { const a = y === 0 ? 0 : 1 + Math.round(y * 1.35), b = 23 - a; if (x < a || x > b) return; if (y === 0) return "3"; return (x * 2 + y * 3) % 7 === 0 && y < 7 ? "2" : "1"; }),
    comment: { ko: "탐험가 공룡 출동! 🧭", en: "Explorer dino, away! 🧭" } },
];
const PAT = {
  berry: { p: ["..g.g..", "...g...", ".rrrrr.", "rryrryr", "rrrrrrr", ".ryrrr.", "..rrr.."], c: { g: "#49b55a", r: "#ff4d6d", y: "#ffe9a8" } },
  cherry: { p: ["...g...", "..g.g..", ".g...g.", "rr...rr", "rrr.rrr", ".r...r."], c: { g: "#49b55a", r: "#e5383b" } },
  meat: { p: ["...bbbb.", "..bbbbbb", "..bbbbbb", "..bbbbb.", ".wbbb...", "ww......", "w......."], c: { b: "#c8643b", w: "#fff1dc" } },
  cake: { p: ["...f....", "...c....", ".wwwwww.", "wpwwpwwp", "ssssssss", "ssssssss", "pppppppp"], c: { f: "#ffb703", c: "#ff6fa5", w: "#ffffff", p: "#ff8fab", s: "#f7c59f" } },
  star: { p: ["...y...", "...y...", "yyyyyyy", ".yyyyy.", "..yyy..", ".yy.yy.", "y.....y"], c: { y: "#ffd23f" } },
  rock: { p: ["..kkk..", ".klkkk.", "kllkkkk", "kkkkkkk", ".kkkkk."], c: { k: "#8d8aa3", l: "#bebbd0" } },
  poop: { p: ["...b...", "..bbb..", ".bbbbb.", ".bwbwb.", "bbbbbbb"], c: { b: "#8a5a3c", w: "#ffffff" } },
  heart: { p: [".x.x.", "xxxxx", "xxxxx", ".xxx.", "..x.."], c: { x: "#ff5d8f" } },
  note: { p: ["..xx", "..x.", "..x.", "xxx.", "xx.."], c: { x: "#7b5cff" } },
  spark: { p: ["..x..", ".xyx.", "xyyyx", ".xyx.", "..x.."], c: { x: "#ffd23f", y: "#fff7c2" } },
  z: { p: ["xxxx", "..x.", ".x..", "xxxx"], c: { x: "#ffffff" } },
  bubble: { p: [".xx.", "x..x", "x.yx", ".xx."], c: { x: "#bfe9ff", y: "#ffffff" } },
  crumb: { p: ["xx", "xx"], c: { x: "#f7c59f" } },
};
const allItems = () => [...BUILTIN, ...P.custom];
const itemById = (id) => allItems().find((i) => i.id === id);
const itemName = (it) => (typeof it.name === "string" ? it.name : it.name[state.lang] || it.name.ko);

function newPet(name = "", species = 0) {
  return { name, species, stage: "egg", xp: 0, hunger: 80, happy: 70, energy: 85, clean: 90, poops: 0, taps: 0, asleep: false,
    wearing: { head: null, face: null, neck: null }, custom: [], diary: [], log: [], born: Date.now(), last: Date.now() };
}
function demoPet() {
  const p = newPet(t("demoName"), 0);
  return Object.assign(p, { stage: "kid", xp: 128, hunger: 58, happy: 74, energy: 66, clean: 52, poops: 1,
    wearing: { head: "ai-wizard", face: null, neck: "scarf" }, custom: [DEMO_ITEMS[0]], diary: [I18N[state.lang].demoDiary[0]],
    log: ["hatched", "ate berry", "played catch: 14 berries", "bath", "wore Starlight wizard hat", "chat: what is your favorite food?"] });
}
const RATE = { hunger: 0.11, happy: 0.07, energy: 0.05, clean: 0.05 };
let P;
try { P = DEMO ? demoPet() : JSON.parse(localStorage.getItem("dinopal.pet") || "null"); } catch { P = null; }
if (P && !DEMO) offlineDecay();
function save() { if (!DEMO && P && !P.__preview) { P.last = Date.now(); localStorage.setItem("dinopal.pet", JSON.stringify(P)); } }
function offlineDecay() {
  const sec = clamp((Date.now() - (P.last || Date.now())) / 1000, 0, 4 * 3600) / 12;
  if (P.stage === "egg" || sec <= 0) return;
  if (P.asleep) P.energy = clamp(P.energy + sec * 0.6, 0, 100);
  for (const [k, r] of Object.entries(RATE)) if (!(P.asleep && k === "energy")) P[k] = clamp(P[k] - r * sec, 0, 100);
}
function log(e) { P.log.push(e); if (P.log.length > 40) P.log.shift(); }
function gain(k, v) { P[k] = clamp(P[k] + v, 0, 100); }
function addXp(v) {
  P.xp += v; const st = STAGES[P.stage];
  if (st.next && P.xp >= st.next) {
    P.stage = P.stage === "baby" ? "kid" : "adult";
    setAnim("evolve", 1.6); SFX.evolve(); burst("spark", 12);
    toast(t("evolved", { name: P.name, stage: t("st_" + P.stage) })); say(t("evolveSay"), 3); log("grew into " + P.stage);
  }
}
function mood() {
  if (P.stage === "egg") return "egg";
  if (P.asleep) return "asleep";
  if (P.hunger < 25) return "hungry";
  if (P.clean < 25 || P.poops >= 3) return "dirty";
  if (P.energy < 20) return "sleepy";
  if (P.happy < 30) return "sad";
  if (P.happy > 70 && P.hunger > 50) return "happy";
  return "ok";
}

/* ---------- 픽셀 렌더링 ---------- */
const W = 192, H = 144, FLOOR = 128;
const cv = $("#stage"), g = cv.getContext("2d");
const spr = document.createElement("canvas"); spr.width = spr.height = 64;
const sg = spr.getContext("2d", { willReadFrequently: true });
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const OUTLINE = rgb("#3a2a4d");
function drawPat(name, x, y, ctx = g, alpha = 1) {
  const { p, c } = PAT[name]; ctx.globalAlpha = alpha;
  for (let r = 0; r < p.length; r++) for (let q = 0; q < p[r].length; q++) { const ch = p[r][q]; if (ch !== ".") { ctx.fillStyle = c[ch]; ctx.fillRect(Math.round(x) + q, Math.round(y) + r, 1, 1); } }
  ctx.globalAlpha = 1;
}
function stamp(d, it, ax, ay, s) {
  const rows = it.rows, h0 = rows.length, w0 = Math.max(...rows.map((r) => r.length));
  const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s));
  const x0 = Math.round(ax - w / 2);
  const y0 = it.slot === "head" ? Math.round(ay - h + 2 * s) : it.slot === "face" ? Math.round(ay - h / 2) : Math.round(ay - 1);
  const cols = it.palette.map(rgb);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = rows[Math.min(h0 - 1, Math.floor(y / s))][Math.min(w0 - 1, Math.floor(x / s))];
    const k = ch ? ch.charCodeAt(0) - 49 : -1; if (k < 0 || k >= cols.length) continue;
    const px = x0 + x, py = y0 + y; if (px < 0 || py < 0 || px >= 64 || py >= 64) continue;
    const i = (py * 64 + px) * 4; d[i] = cols[k][0]; d[i + 1] = cols[k][1]; d[i + 2] = cols[k][2]; d[i + 3] = 255;
  }
}
function renderSprite(pose, pet = P) {
  const sp = SPECIES[pet.species] || SPECIES[0], s = STAGES[pet.stage].s;
  sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, 64, 64);
  const sx = s * (pose.sx ?? 1) * (pose.flip ?? 1), sy = s * (pose.sy ?? 1), dx = pose.dx || 0, dy = pose.dy || 0;
  const T = (x, y) => [32 + (x - 32) * sx + dx, 62 + (y - 62) * sy + dy];
  sg.setTransform(sx, 0, 0, sy, 32 - 32 * sx + dx, 62 - 62 * sy + dy);
  const E = (x, y, rx, ry, c, rot = 0) => { sg.fillStyle = c; sg.beginPath(); sg.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); sg.fill(); };
  const INK = "#2b1d3a"; let pal;
  if (pet.stage === "egg") {
    sg.translate(32, 60); sg.rotate(pose.rot || 0); sg.translate(-32, -60);
    E(32, 42, 13, 17, "#fff3d6"); E(34, 52, 10, 5, "#f3dfb8");
    E(26, 36, 3, 4, sp.spike); E(37, 45, 4, 3, sp.spike); E(33, 29, 2.5, 2, sp.spike); E(25, 49, 2, 2, sp.spike);
    pal = ["#fff3d6", "#f3dfb8", sp.spike];
  } else {
    sg.fillStyle = sp.body; sg.beginPath(); sg.moveTo(41, 43); sg.quadraticCurveTo(56, 47, 60, 35); sg.quadraticCurveTo(55, 53, 40, 55); sg.closePath(); sg.fill();
    E(24, 58, 5.5, 3.4, sp.dark); E(40, 58, 5.5, 3.4, sp.dark);
    E(32, 46, 14, 12.5, sp.body); E(32, 49, 9, 8, sp.belly);
    if (pose.arms === "up") { E(17, 35, 3, 4.6, sp.body, -0.5); E(47, 35, 3, 4.6, sp.body, 0.5); } else { E(18, 45, 3, 4.6, sp.body, 0.6); E(46, 45, 3, 4.6, sp.body, -0.6); }
    sg.fillStyle = sp.spike;
    for (const [x, y, r] of [[22, 17, 4], [32, 12, 5], [42, 17, 4]]) { sg.beginPath(); sg.moveTo(x - r, y + 5); sg.lineTo(x, y - r); sg.lineTo(x + r, y + 5); sg.fill(); }
    E(32, 26, 15.5, 13, sp.body); E(32, 31.5, 9, 5, sp.belly);
    E(21.5, 31, 2.6, 1.6, "#ff9eb5"); E(42.5, 31, 2.6, 1.6, "#ff9eb5");
    const ex = pose.look || 0;
    if (pose.eyes === "open") { for (const x of [26, 38]) { E(x, 25, 3.6, 3.9, "#ffffff"); E(x + 0.6 + ex, 25.6, 2.1, 2.5, INK); } }
    else if (pose.eyes === "happy") { sg.strokeStyle = INK; sg.lineWidth = 1.7; for (const x of [26, 38]) { sg.beginPath(); sg.arc(x, 27, 3, Math.PI * 1.15, Math.PI * 1.85); sg.stroke(); } }
    else if (pose.eyes === "x") { sg.strokeStyle = INK; sg.lineWidth = 1.5; for (const x of [26, 38]) { sg.beginPath(); sg.moveTo(x - 2.5, 22.5); sg.lineTo(x + 2.5, 27.5); sg.moveTo(x + 2.5, 22.5); sg.lineTo(x - 2.5, 27.5); sg.stroke(); } }
    else { sg.fillStyle = INK; sg.fillRect(23, 25, 6, 1.6); sg.fillRect(35, 25, 6, 1.6); }
    sg.strokeStyle = INK; sg.lineWidth = 1.5;
    switch (pose.mouth) {
      case "open": E(32, 34, 3.2, 2.8, "#c2405f"); E(32, 35.3, 1.8, 1.1, "#ff9eb5"); break;
      case "chew": E(32, 33.6, 2.6, 1.2, INK); break;
      case "o": E(32, 34, 1.8, 2.1, "#c2405f"); break;
      case "sad": sg.beginPath(); sg.arc(32, 37, 3, Math.PI * 1.2, Math.PI * 1.8); sg.stroke(); break;
      default: sg.beginPath(); sg.arc(32, 31.5, 3.2, Math.PI * 0.2, Math.PI * 0.8); sg.stroke();
    }
    pal = [sp.body, sp.belly, sp.spike, sp.dark, "#ffffff", INK, "#ff9eb5", "#c2405f"];
  }
  sg.setTransform(1, 0, 0, 1, 0, 0);
  const img = sg.getImageData(0, 0, 64, 64), d = img.data, PC = pal.map(rgb);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 120) { d[i + 3] = 0; continue; }
    let best = 0, bd = 1e9;
    for (let k = 0; k < PC.length; k++) { const a = d[i] - PC[k][0], b = d[i + 1] - PC[k][1], c = d[i + 2] - PC[k][2], dd = a * a + b * b + c * c; if (dd < bd) { bd = dd; best = k; } }
    d[i] = PC[best][0]; d[i + 1] = PC[best][1]; d[i + 2] = PC[best][2]; d[i + 3] = 255;
  }
  const px = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x > 63 || y > 63) return; const i = (y * 64 + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
  if (pet.stage === "egg") {
    const cr = [[30, 30], [32, 33], [29, 36], [32, 39], [35, 36], [37, 40], [34, 43], [27, 42], [24, 46], [39, 45]];
    for (let k = 0; k < Math.min(cr.length, pet.taps * 2); k++) { const [x, y] = T(cr[k][0], cr[k][1]); px(x, y, OUTLINE); }
  } else {
    if (pose.eyes === "open") for (const x of [25, 37]) { const [a, b] = T(x, 23.6); px(a, b, [255, 255, 255]); }
    const anchors = { head: 15, face: 25, neck: 38 };
    for (const slot of ["neck", "face", "head"]) { const it = itemById(pet.wearing[slot]); if (it) { const [a, b] = T(32, anchors[slot]); stamp(d, it, a, b, s * (pose.sy ?? 1)); } }
  }
  const o = new Uint8ClampedArray(d);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const i = (y * 64 + x) * 4; if (d[i + 3]) continue;
    if ((x > 0 && d[i - 1]) || (x < 63 && d[i + 7]) || (y > 0 && d[i - 253]) || (y < 63 && d[i + 259])) { o[i] = OUTLINE[0]; o[i + 1] = OUTLINE[1]; o[i + 2] = OUTLINE[2]; o[i + 3] = 255; }
  }
  img.data.set(o); sg.putImageData(img, 0, 0);
  return spr;
}

function drawRoom(night) {
  g.fillStyle = night ? "#39335c" : "#ffe9d6"; g.fillRect(0, 0, W, 108);
  g.fillStyle = night ? "#3f3866" : "#ffdfc6"; for (let x = 0; x < W; x += 12) g.fillRect(x, 0, 6, 104);
  g.fillStyle = night ? "#2a2547" : "#e8b48c"; g.fillRect(0, 103, W, 5);
  g.fillStyle = night ? "#463c68" : "#dba574"; g.fillRect(0, 108, W, 36);
  g.fillStyle = night ? "#3d345c" : "#c98f5c"; for (let y = 115, k = 0; y < H; y += 8, k++) { g.fillRect(0, y, W, 1); for (let x = (k % 2) * 20; x < W; x += 40) g.fillRect(x, y - 7, 1, 7); }
  // 창문
  g.fillStyle = "#ffffff"; g.fillRect(14, 14, 48, 38);
  g.fillStyle = night ? "#1d1b3d" : "#a7dcff"; g.fillRect(17, 17, 42, 32);
  if (night) { g.fillStyle = "#fff6c2"; g.fillRect(44, 21, 7, 7); g.fillStyle = "#1d1b3d"; g.fillRect(47, 20, 5, 6); g.fillStyle = "#ffffff"; for (const [x, y] of [[22, 22], [30, 40], [38, 27], [53, 42], [26, 33]]) g.fillRect(x, y, 1, 1); }
  else { g.fillStyle = "#ffffff"; const cx = 20 + ((clock * 3) % 50); g.fillRect(cx, 24, 12, 4); g.fillRect(cx + 3, 21, 6, 3); g.fillRect(cx - 26, 38, 10, 3); g.fillStyle = "#ffe066"; g.fillRect(48, 20, 6, 6); }
  g.fillStyle = "#ffffff"; g.fillRect(37, 17, 2, 32); g.fillRect(17, 32, 42, 2);
  g.fillStyle = night ? "#8f6aa8" : "#ff9eb5"; g.fillRect(10, 12, 6, 44); g.fillRect(60, 12, 6, 44);
  // 선반
  g.fillStyle = night ? "#6a4f7c" : "#b07d62"; g.fillRect(132, 44, 46, 3);
  g.fillStyle = "#e07a5f"; g.fillRect(138, 36, 8, 8); g.fillStyle = "#49b55a"; g.fillRect(137, 29, 3, 7); g.fillRect(141, 26, 3, 10); g.fillRect(145, 30, 3, 6);
  g.fillStyle = "#7b5cff"; g.fillRect(152, 33, 4, 11); g.fillStyle = "#3a86ff"; g.fillRect(156, 35, 4, 9); g.fillStyle = "#ffd166"; g.fillRect(160, 31, 3, 13);
  if (P.stage === "adult") { g.fillStyle = "#ffcf3f"; g.fillRect(168, 34, 6, 5); g.fillRect(170, 39, 2, 3); g.fillRect(168, 42, 6, 2); }
  // 액자(공룡 낙서)
  g.fillStyle = "#ffffff"; g.fillRect(94, 18, 26, 20); g.fillStyle = "#fff8e8"; g.fillRect(96, 20, 22, 16);
  g.fillStyle = SPECIES[P.species]?.body || "#7fd8a6"; g.fillRect(101, 26, 9, 6); g.fillRect(107, 23, 5, 5); g.fillRect(98, 29, 4, 2); g.fillRect(102, 32, 2, 2); g.fillRect(107, 32, 2, 2);
  // 러그 · 쿠션
  g.fillStyle = night ? "#5a4b80" : "#ffc2d4"; g.fillRect(52, 122, 88, 12); g.fillRect(58, 120, 76, 16);
  g.fillStyle = night ? "#4c3f70" : "#ffadc6"; for (let x = 60; x < 134; x += 8) g.fillRect(x, 127, 4, 2);
  g.fillStyle = night ? "#6b5aa0" : "#8ad8ff"; g.fillRect(150, 120, 30, 10); g.fillStyle = night ? "#5b4c8a" : "#6cc3f0"; g.fillRect(150, 128, 30, 2);
}
function drawMeadow() {
  const bands = ["#a9dcff", "#b7e3ff", "#c6eaff", "#d6f1ff"]; bands.forEach((c, k) => { g.fillStyle = c; g.fillRect(0, k * 22, W, 22); });
  g.fillStyle = "#d6f1ff"; g.fillRect(0, 88, W, 20);
  g.fillStyle = "#fff3a0"; g.fillRect(156, 12, 14, 14); g.fillStyle = "#ffe066"; g.fillRect(158, 14, 10, 10);
  g.fillStyle = "#ffffff"; for (const [bx, by, sp] of [[20, 20, 5], [90, 34, 3], [140, 50, 4]]) { const x = ((bx + clock * sp) % (W + 40)) - 20; g.fillRect(x, by, 18, 5); g.fillRect(x + 4, by - 3, 9, 3); }
  g.fillStyle = "#9be08f"; for (let x = 0; x < W; x++) { const h = 96 + Math.sin(x * 0.045) * 6 + Math.sin(x * 0.11) * 2; g.fillRect(x, h, 1, H); }
  g.fillStyle = "#7dcc72"; for (let x = 0; x < W; x++) { const h = 110 + Math.sin(x * 0.07 + 1) * 4; g.fillRect(x, h, 1, H); }
  g.fillStyle = "#63b85d"; g.fillRect(0, 128, W, 16);
  for (let k = 0; k < 14; k++) { const x = (k * 37) % W, y = 116 + ((k * 13) % 10); g.fillStyle = ["#ff8fab", "#ffe066", "#ffffff"][k % 3]; g.fillRect(x, y, 2, 2); g.fillStyle = "#4f9e4a"; g.fillRect(x, y + 2, 1, 3); }
}

/* ---------- 상태 · 애니메이션 ---------- */
let clock = 0, mode = "room", anim = null, walk = null, nextWander = 3, petCd = 0, poopTimers = [], zT = 0, food = null, saveT = 0;
const parts = [];
const pet = { x: 96 };
function setAnim(type, dur) { anim = { type, t: 0, dur }; walk = null; }
function burst(kind, n, x = pet.x, y = FLOOR - 40) { for (let k = 0; k < n; k++) parts.push({ kind, x: x + rand(-14, 14), y: y + rand(-8, 8), vx: rand(-14, 14), vy: rand(-34, -12), life: rand(0.8, 1.4), t: 0 }); }
function say(text, sec = 3.5) { const b = $("#bubble"); b.textContent = text; b.hidden = false; b.style.animation = "none"; void b.offsetWidth; b.style.animation = ""; say.until = clock + sec; }
say.until = 0;
function poseNow() {
  const p = { eyes: "open", mouth: "smile", arms: "down", sx: 1, sy: 1, dx: 0, dy: 0, flip: 1, look: 0 };
  const br = Math.sin(clock * 3.2); p.sy = 1 + br * 0.025; p.sx = 1 - br * 0.015;
  if (clock % 3.7 < 0.13) p.eyes = "closed";
  const m = mood();
  if (m === "egg") { p.rot = Math.sin(clock * 2.4) * (0.04 + P.taps * 0.025); p.sx = p.sy = 1; }
  if (m === "hungry") p.mouth = "o";
  if (m === "sad" || m === "dirty") p.mouth = "sad";
  if (m === "sleepy") { p.eyes = clock % 2 < 1.1 ? "closed" : "open"; p.mouth = "chew"; }
  if (m === "asleep") { p.eyes = "closed"; p.mouth = "chew"; p.sy = 0.93 + br * 0.025; p.sx = 1.04; }
  if (walk) { p.dy = -Math.abs(Math.sin(clock * 10)) * 2; p.flip = walk.dir; p.look = walk.dir; }
  if (mode === "catch") {
    p.mouth = "open"; p.eyes = "open"; p.look = C.dir; if (C.dir) { p.flip = C.dir; p.dy = -Math.abs(Math.sin(clock * 12)) * 2; }
    if (C.stun > 0) { p.eyes = "x"; p.mouth = "o"; p.dx = Math.sin(clock * 40); }
  }
  const a = anim;
  if (a) {
    const k = a.t / a.dur;
    switch (a.type) {
      case "eat": p.mouth = a.t < 0.45 ? "open" : Math.floor(a.t * 8) % 2 ? "chew" : "open"; p.eyes = a.t > 0.45 ? "happy" : "open"; break;
      case "jump": { const ph = (a.t / 0.55) % 1; p.dy = -Math.sin(ph * Math.PI) * 14; p.arms = "up"; p.eyes = "happy"; p.mouth = "open"; if (ph < 0.12 || ph > 0.88) { p.sy = 0.86; p.sx = 1.12; } break; }
      case "dance": p.dx = Math.sin(a.t * 9) * 4; p.arms = Math.floor(a.t * 4) % 2 ? "up" : "down"; p.eyes = "happy"; p.mouth = "open"; p.flip = Math.sin(a.t * 4.5) > 0 ? 1 : -1; break;
      case "spin": { let f = Math.cos(a.t * 12); if (Math.abs(f) < 0.15) f = 0.15 * (f < 0 ? -1 : 1); p.flip = f; p.eyes = "happy"; p.mouth = "open"; break; }
      case "bath": p.eyes = "happy"; p.mouth = "open"; p.dx = Math.sin(a.t * 14) * 1.5; break;
      case "pet": p.eyes = "happy"; p.sy = 0.93; p.sx = 1.06; break;
      case "refuse": p.dx = Math.sin(a.t * 30) * 2; p.mouth = "sad"; p.eyes = "closed"; break;
      case "nap": p.eyes = "closed"; p.mouth = "chew"; break;
      case "hatch": p.rot = Math.sin(a.t * 34) * 0.22; break;
      case "evolve": p.arms = "up"; p.eyes = "happy"; p.mouth = "open"; p.dy = -Math.sin(k * Math.PI) * 10; break;
      case "wave": p.arms = Math.floor(a.t * 6) % 2 ? "up" : "down"; p.eyes = "happy"; break;
    }
  }
  return p;
}
function update(dt) {
  clock += dt;
  if (anim) { anim.t += dt; if (anim.t >= anim.dur) { const done = anim; anim = null; onAnimEnd(done.type); } }
  for (const q of parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.kind !== "z" && q.kind !== "note" && q.kind !== "bubble") q.vy += 40 * dt; }
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].t > parts[i].life) parts.splice(i, 1);
  if (food) { food.t += dt; if (food.t >= 0.45) food = null; }
  if (mode === "catch") { updateCatch(dt); return; }
  if (P.stage !== "egg") {
    if (P.asleep) { gain("energy", 5 * dt); zT -= dt; if (zT <= 0) { zT = 0.9; parts.push({ kind: "z", x: pet.x + 10, y: FLOOR - 48, vx: 8, vy: -14, life: 1.6, t: 0 }); } if (P.energy >= 100) wake(true); }
    for (const [k, r] of Object.entries(RATE)) if (!(P.asleep && k === "energy")) gain(k, -r * dt * (k === "clean" ? 1 + P.poops * 0.6 : 1) * (P.asleep ? 0.4 : 1));
    if (P.hunger < 20 || P.clean < 15) gain("happy", -0.08 * dt);
    for (let i = poopTimers.length - 1; i >= 0; i--) { poopTimers[i] -= dt; if (poopTimers[i] <= 0) { poopTimers.splice(i, 1); if (P.poops < 4) { P.poops++; SFX.tap(); log("pooped"); } } }
    if (!anim && !P.asleep) {
      if (walk) { pet.x += walk.dir * 24 * dt; if ((walk.dir > 0 && pet.x >= walk.to) || (walk.dir < 0 && pet.x <= walk.to)) { pet.x = walk.to; walk = null; } }
      else if ((nextWander -= dt) <= 0) { nextWander = rand(3.5, 7); const to = clamp(pet.x + rand(-50, 50), 58, 136); if (Math.abs(to - pet.x) > 6) walk = { to, dir: to > pet.x ? 1 : -1 }; }
    }
  }
  petCd -= dt;
  if (say.until && clock > say.until) { $("#bubble").hidden = true; say.until = 0; }
  if ((saveT += dt) > 3) { saveT = 0; save(); }
}
function onAnimEnd(type) {
  if (type === "hatch") {
    P.stage = "baby"; P.taps = 0; setAnim("evolve", 1.4); SFX.evolve(); burst("spark", 14); burst("heart", 4);
    say(t("hatchSay", { name: P.name }), 4); toast(t("hatched", { name: P.name })); log("hatched"); renderAll();
  }
}
function render() {
  g.imageSmoothingEnabled = false;
  if (mode === "catch") { drawMeadow(); drawPetAt(C.x); for (const it of C.items) drawPat(it.kind, it.x - 3, it.y - 3); }
  else {
    drawRoom(P.asleep);
    for (let k = 0; k < P.poops; k++) drawPat("poop", [30, 160, 44, 146][k] - 3, 131 + (k % 2) * 4);
    drawPetAt(pet.x);
    if (food) { const k = Math.min(1, food.t / 0.45); drawPat(food.kind, pet.x + 34 - 34 * k - 4, FLOOR - 70 + 40 * k - Math.sin(k * Math.PI) * 14); }
  }
  for (const q of parts) drawPat(q.kind, q.x, q.y, g, clamp(1.4 - q.t / q.life, 0, 1));
  if (P.asleep && mode === "room") { g.fillStyle = "rgba(20,12,50,.28)"; g.fillRect(0, 0, W, H); for (const q of parts) if (q.kind === "z") drawPat("z", q.x, q.y, g, clamp(1.4 - q.t / q.life, 0, 1)); }
  if (P.stage === "egg" && mode === "room" && !anim) { const m = $("#stageMsg"); m.hidden = false; m.className = "smsg"; m.textContent = t("tapEgg", { n: P.taps }); }
  const b = $("#bubble"); if (!b.hidden) { const x = mode === "catch" ? C.x : pet.x; b.style.left = (clamp(x, 50, 142) / W) * 100 + "%"; b.style.top = ((FLOOR - 62 * STAGES[P.stage].s - 4) / H) * 100 + "%"; }
}
function drawPetAt(x) {
  const s = STAGES[P.stage].s;
  g.fillStyle = "rgba(58,42,77,.18)"; const w = Math.round(30 * s); g.fillRect(Math.round(x - w / 2), FLOOR - 1, w, 3);
  g.drawImage(renderSprite(poseNow()), Math.round(x - 32), FLOOR - 62);
}

/* ---------- 행동 ---------- */
function busy() { return mode !== "room" || P.stage === "egg" || (anim && ["hatch", "evolve"].includes(anim.type)); }
function asleepGuard() { if (P.asleep) { toast(t("isAsleep", { name: P.name })); SFX.no(); return true; } return false; }
function act(name) {
  if (P.stage === "egg") { toast(t("eggFirst")); return; }
  if (mode !== "room") return;
  if (name === "sleep") return P.asleep ? wake(false) : sleep();
  if (asleepGuard()) return;
  if (name === "feed") { $("#foodMenu").hidden = !$("#foodMenu").hidden; return; }
  if (name === "play") return startCatch();
  if (name === "bath") return bath();
}
const FOOD = { berry: { hunger: 18, happy: 4, xp: 4 }, meat: { hunger: 34, happy: 2, xp: 5 }, cake: { hunger: 14, happy: 14, xp: 4, energy: 6 } };
function feed(kind) {
  $("#foodMenu").hidden = true;
  if (busy() || asleepGuard()) return;
  if (P.hunger > 94) { setAnim("refuse", 0.9); SFX.no(); say(t("full")); return; }
  const f = FOOD[kind]; walk = null;
  food = { kind, t: 0 }; setAnim("eat", 1.5); SFX.eat(); setTimeout(() => burst("crumb", 6, pet.x, FLOOR - 34), 500);
  gain("hunger", f.hunger); gain("happy", f.happy); if (f.energy) gain("energy", f.energy); addXp(f.xp);
  if (Math.random() < 0.4) poopTimers.push(rand(6, 10));
  say(t("eat_" + kind)); log("ate " + kind); renderAll();
}
function bath() {
  if (busy()) return;
  setAnim("bath", 2.6); SFX.bath(); walk = null;
  for (let k = 0; k < 16; k++) setTimeout(() => parts.push({ kind: "bubble", x: pet.x + rand(-20, 20), y: FLOOR - rand(4, 50), vx: rand(-6, 6), vy: rand(-22, -8), life: rand(1, 1.8), t: 0 }), k * 140);
  P.clean = 100; P.poops = 0; poopTimers = []; gain("happy", 5); addXp(5);
  say(t("bathSay")); log("bath"); renderAll();
}
function sleep() {
  if (busy()) return;
  P.asleep = true; walk = null; SFX.sleep(); say(t("night"), 2.5); log("went to sleep"); renderAll();
}
function wake(auto) {
  P.asleep = false; SFX.wake(); setAnim("wave", 1.2); say(auto ? t("wakeFull") : t("wakeEarly"), 3); log("woke up"); renderAll();
}
function petTap() {
  if (P.stage === "egg") {
    if (anim) return;
    P.taps++; SFX.tap(); burst("spark", 3, pet.x, FLOOR - 40);
    if (P.taps >= 5) { setAnim("hatch", 1.2); $("#stageMsg").hidden = true; }
    renderAll(); return;
  }
  if (P.asleep || petCd > 0 || busy()) return;
  petCd = 0.8; setAnim("pet", 0.7); SFX.pet(); burst("heart", 2); gain("happy", 3); addXp(1); renderAll();
}
cv.addEventListener("pointerdown", (e) => {
  const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
  if (mode === "catch") { C.target = x; return; }
  $("#foodMenu").hidden = true;
  if (Math.abs(x - pet.x) < 24 && y > FLOOR - 58 && y < FLOOR + 6) petTap();
});
cv.addEventListener("pointermove", (e) => { if (mode === "catch" && e.buttons) { const r = cv.getBoundingClientRect(); C.target = ((e.clientX - r.left) / r.width) * W; } });
cv.addEventListener("pointerup", () => { if (mode === "catch") C.target = null; });

/* ---------- 미니게임: 열매 받기 ---------- */
const C = { t: 0, dur: 25, score: 0, x: 96, dir: 0, items: [], spawn: 0, stun: 0, target: null, count: 0, best: 0 };
const keys = new Set();
function startCatch() {
  if (P.energy < 15) { setAnim("refuse", 0.9); SFX.no(); say(t("tooTired")); return; }
  mode = "catch"; walk = null; anim = null;
  Object.assign(C, { t: 0, score: 0, x: 96, dir: 0, items: [], spawn: 0.6, stun: 0, target: null, count: 3.2 });
  $("#gameHud").hidden = false; $("#bubble").hidden = true; $("#foodMenu").hidden = true;
  $("#ctrlHint").textContent = t("hintCatch"); SFX.wake(); renderAll();
}
function updateCatch(dt) {
  const m = $("#stageMsg");
  if (C.count > 0) { C.count -= dt; m.hidden = false; m.className = "smsg big"; m.textContent = C.count > 0.4 ? Math.ceil(C.count - 0.4) : t("go"); return; }
  if (C.count > -0.6) { C.count -= dt; } else m.hidden = true;
  C.t += dt;
  $("#gTime").textContent = Math.max(0, Math.ceil(C.dur - C.t)); $("#gScore").textContent = C.score;
  if (C.t >= C.dur) return endCatch();
  let dir = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
  if (C.target != null && Math.abs(C.target - C.x) > 3) dir = C.target > C.x ? 1 : -1;
  C.dir = dir;
  if (C.stun > 0) C.stun -= dt; else C.x = clamp(C.x + dir * 115 * dt, 16, W - 16);
  if ((C.spawn -= dt) <= 0) {
    C.spawn = Math.max(0.34, 0.72 - C.t * 0.013);
    const r = Math.random(), kind = r < 0.13 ? "rock" : r < 0.23 ? "star" : r < 0.6 ? "berry" : "cherry";
    C.items.push({ kind, x: rand(12, W - 12), y: -6, vy: rand(36, 62) + C.t * 1.8 });
  }
  const s = STAGES[P.stage].s, mouthY = FLOOR - 30 * s - 8;
  for (let i = C.items.length - 1; i >= 0; i--) {
    const it = C.items[i]; it.y += it.vy * dt;
    if (it.y > mouthY - 12 && it.y < mouthY + 8 && Math.abs(it.x - C.x) < 15 * s + 3) {
      C.items.splice(i, 1);
      if (it.kind === "rock") { if (C.stun <= 0) { C.stun = 0.9; C.score = Math.max(0, C.score - 2); SFX.bonk(); burst("spark", 4, C.x, mouthY - 10); } }
      else { const p = it.kind === "star" ? 3 : 1; C.score += p; (p > 1 ? SFX.star : SFX.catch)(); burst(p > 1 ? "spark" : "heart", p > 1 ? 5 : 1, C.x, mouthY - 10); }
      continue;
    }
    if (it.y > H + 8) C.items.splice(i, 1);
  }
}
function endCatch() {
  mode = "room"; pet.x = clamp(C.x, 58, 136); keys.clear();
  $("#gameHud").hidden = true; $("#stageMsg").hidden = true; $("#ctrlHint").textContent = t("hintRoom");
  gain("happy", Math.min(40, 6 + C.score * 2)); gain("energy", -12); gain("hunger", -6); addXp(Math.max(2, C.score));
  if (C.score > (P.best || 0)) P.best = C.score;
  setAnim(C.score >= 15 ? "jump" : "wave", 1.3); burst("heart", 4); SFX.evolve();
  say(t(C.score >= 15 ? "catchGreat" : "catchOk", { n: C.score }), 4); toast(t("catchDone", { n: C.score, best: P.best }));
  log(`played catch: ${C.score} berries`); renderAll();
}
const KEYMAP = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right" };
addEventListener("keydown", (e) => {
  if (e.target.matches("input,textarea,select")) return;
  if (mode === "catch") { if (KEYMAP[e.code]) { keys.add(KEYMAP[e.code]); e.preventDefault(); } if (e.code === "Escape") C.t = C.dur; return; }
  const k = { KeyF: "feed", KeyP: "play", KeyB: "bath", KeyS: "sleep" }[e.code];
  if (k) act(k);
  if (e.code === "Space") { e.preventDefault(); petTap(); }
});
addEventListener("keyup", (e) => KEYMAP[e.code] && keys.delete(KEYMAP[e.code]));
addEventListener("blur", () => keys.clear());

/* ---------- Gemini 기능: 대화 · 옷 디자인 · 그림일기 ---------- */
function petContext() {
  return JSON.stringify({ name: P.name, stage: P.stage, level: level(), hunger: Math.round(P.hunger), happy: Math.round(P.happy), energy: Math.round(P.energy), clean: Math.round(P.clean), poops: P.poops, asleep: P.asleep,
    wearing: Object.values(P.wearing).filter(Boolean).map((id) => itemName(itemById(id) || { name: id })), recent: P.log.slice(-8) });
}
const chat = [];
function addMsg(who, text) { chat.push({ who, text }); if (chat.length > 30) chat.shift(); renderChat(); }
function renderChat() { const el = $("#chatLog"); el.innerHTML = chat.map((m) => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join(""); el.scrollTop = el.scrollHeight; }
async function sendChat(text) {
  text = text.trim(); if (!text) return;
  if (P.stage === "egg") { toast(t("eggFirst")); return; }
  if (!DEMO && !state.key) { toast(t("needKey")); openKey(); return; }
  addMsg("me", text); $("#chatIn").value = ""; addMsg("sys", t("thinking", { name: P.name }));
  let r;
  try {
    if (DEMO) { await wait(700); r = demoChat(text); }
    else r = await gemini(`너는 픽셀아트 다마고치 게임 속 아기 공룡 '${P.name}'이다. 성장 단계: ${t("st_" + P.stage)}.
지금 상태(JSON): ${petContext()}
주인이 말했다: "${text}"
규칙: 상태에 맞게 반응(배고프면 배고프다고, 졸리면 졸리다고), 1~2문장, 귀엽고 순수한 아이 말투, 이모지 최대 1개, 실존 브랜드·인물 언급 금지.
action은 대답과 어울리는 몸짓(신나면 jump/dance, 장난치면 spin, 졸리면 nap), happyDelta는 -5~10.
모든 텍스트는 ${t("lang")}로.`, CHAT_SCHEMA, 1.0);
  } catch (e) { chat.pop(); addMsg("sys", `${t("fail")}: ${e.message}`); return; }
  chat.pop(); addMsg("pet", r.reply);
  say(r.reply, 4.5); gain("happy", clamp(+r.happyDelta || 0, -5, 10)); addXp(3); log("chat: " + text.slice(0, 40));
  if (!P.asleep && mode === "room") { const a = { jump: ["jump", 1.1], dance: ["dance", 1.8], spin: ["spin", 1.1], nap: ["nap", 1.6] }[r.action]; if (a) setAnim(...a); if (a?.[0] === "dance") burst("note", 4); }
  SFX.pet(); renderAll();
}
let demoChatIdx = 0;
function demoChat(text) {
  const D = I18N[state.lang].demoChat, low = text.toLowerCase();
  const hit = D.find((d) => d.k.some((k) => low.includes(k)));
  const r = hit || D.filter((d) => !d.k.length)[demoChatIdx++ % D.filter((d) => !d.k.length).length];
  return { reply: r.reply.replace("{name}", P.name), emotion: "happy", action: r.action, happyDelta: 5 };
}
function normalizeItem(r) {
  const pal = (r.palette || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6);
  if (pal.length < 1) throw new Error("palette");
  let rows = (r.rows || []).map((s) => String(s).replace(/[^.1-6]/g, ".")).slice(0, 16);
  const w = Math.min(26, Math.max(...rows.map((s) => s.length)));
  rows = rows.map((s) => s.slice(0, w).padEnd(w, "."));
  while (rows.length && !/[1-6]/.test(rows[0])) rows.shift();
  while (rows.length && !/[1-6]/.test(rows[rows.length - 1])) rows.pop();
  if (rows.length < 2) throw new Error("empty sprite");
  return { id: "ai-" + Date.now().toString(36), slot: ["head", "face", "neck"].includes(r.slot) ? r.slot : "head", ai: true, name: String(r.name || "AI").slice(0, 24), palette: pal, rows, comment: r.comment || "" };
}
let demoDesignIdx = 1;
async function design(text) {
  text = text.trim(); if (!text) { toast(t("designEmpty")); return; }
  if (!DEMO && !state.key) { toast(t("needKey")); openKey(); return; }
  const btn = $("#designBtn"); btn.disabled = true; btn.textContent = t("designing");
  try {
    let it;
    if (DEMO) {
      await wait(900); const low = text.toLowerCase();
      const k = /꽃|flower|화관/.test(low) ? 1 : /하트|heart|안경|glass|선글/.test(low) ? 2 : /목|scarf|반다나|bandana|망토|cape|넥/.test(low) ? 3 : /마법|wizard|모자|hat/.test(low) ? 0 : demoDesignIdx++ % 4;
      const src = DEMO_ITEMS[k]; it = { ...src, id: src.id + "-" + Date.now().toString(36), name: src.name[state.lang], comment: src.comment[state.lang] };
    } else {
      const r = await gemini(`너는 픽셀아트 게임의 의상 디자이너다. 64×64 픽셀 공룡 캐릭터(정면, 머리 폭 약 30px)에게 입힐 액세서리 스프라이트를 만들어라.
요청: "${text}"
형식 규칙(반드시 지킬 것):
- slot: head(모자·왕관·머리띠 등, 너비 11~21, 높이 6~16, 맨 아랫줄이 머리 위에 닿음) / face(안경·가면, 너비 정확히 19, 높이 4~7, 두 눈 중심이 4번째·16번째 열) / neck(목도리·리본·망토, 너비 11~26, 높이 4~9)
- rows: 같은 길이의 문자열 배열. '.'=투명, '1'~'6'=palette의 1번~6번 색.
- palette: 2~6개의 #rrggbb, 밝고 귀여운 색. 외곽선은 게임이 자동으로 그리므로 넣지 말 것. 좌우 대칭이면 더 좋음.
- name과 comment(공룡의 한마디, 이모지 1개)는 ${t("lang")}로.`, SPRITE_SCHEMA, 0.8);
      it = normalizeItem(r);
    }
    P.custom.push(it); P.wearing[it.slot] = it.id; addXp(4); log("wore " + itemName(it));
    $("#designIn").value = ""; setAnim("spin", 1.1); SFX.magic(); burst("spark", 8); say(it.comment || t("newOutfit"), 4);
    toast(t("designDone", { name: itemName(it) })); wardSlot = "all"; renderAll(it.id);
  } catch (e) { toast(`${t("fail")}: ${e.message}`); }
  btn.disabled = false; btn.textContent = t("design");
}
async function writeDiary() {
  if (P.stage === "egg") { toast(t("eggFirst")); return; }
  if (!DEMO && !state.key) { toast(t("needKey")); openKey(); return; }
  const btn = $("#diaryBtn"); btn.disabled = true; btn.textContent = t("writing");
  try {
    let r;
    if (DEMO) { await wait(800); const D = I18N[state.lang].demoDiary; r = D[P.diary.length % D.length]; }
    else r = await gemini(`너는 다마고치 공룡 '${P.name}'(${t("st_" + P.stage)})이다. 오늘 있었던 일을 바탕으로 그림일기를 써라.
상태와 최근 기록(JSON): ${petContext()}
규칙: 1인칭 공룡 시점, 아이가 쓴 듯한 순수한 문장 3~4개, 기록에 있는 실제 사건(먹은 것, 놀이 점수, 목욕, 옷)을 꼭 넣을 것, 실존 브랜드 금지. 모든 텍스트는 ${t("lang")}로.`, DIARY_SCHEMA, 0.9);
    P.diary.unshift({ ...r, at: Date.now() }); if (P.diary.length > 20) P.diary.pop();
    addXp(5); log("wrote diary"); SFX.magic(); toast(t("diaryDone")); renderAll();
  } catch (e) { toast(`${t("fail")}: ${e.message}`); }
  btn.disabled = false; btn.textContent = t("writeDiary");
}

/* ---------- UI ---------- */
let wardSlot = "all";
const level = () => 1 + Math.floor(P.xp / 20);
function renderSide() {
  $("#petName").textContent = P.name || "—";
  $("#stageChip").textContent = t("st_" + P.stage); $("#lvChip").textContent = "Lv." + level();
  const st = STAGES[P.stage], prev = { egg: 0, baby: 0, kid: 60, adult: 200 }[P.stage];
  const pct = st.next ? ((P.xp - prev) / (st.next - prev)) * 100 : 100;
  $("#xpBar").style.width = clamp(pct, 0, 100) + "%";
  $("#xpTxt").textContent = P.stage === "egg" ? t("xpEgg") : st.next ? t("xpNext", { n: Math.max(0, st.next - P.xp), stage: t("st_" + (P.stage === "baby" ? "kid" : "adult")) }) : t("xpMax");
  for (const el of $$(".st")) { const v = P[el.dataset.k], i = el.querySelector("i"); i.style.width = v + "%"; i.className = v < 25 ? "low" : v < 50 ? "mid" : ""; }
  $("#moodTxt").textContent = t("mood_" + mood(), { name: P.name });
  $("#sleepLbl").textContent = P.asleep ? t("aWake") : t("aSleep");
  $("[data-act=sleep]").classList.toggle("on", P.asleep);
}
function itemThumb(it) {
  const c = document.createElement("canvas"); c.width = 30; c.height = 22; const x = c.getContext("2d");
  const w = Math.max(...it.rows.map((r) => r.length)), h = it.rows.length, ox = Math.floor((30 - w) / 2), oy = Math.floor((22 - h) / 2);
  it.rows.forEach((r, y) => [...r].forEach((ch, q) => { const k = ch.charCodeAt(0) - 49; if (k >= 0 && k < it.palette.length) { x.fillStyle = it.palette[k]; x.fillRect(ox + q, oy + y, 1, 1); } }));
  return c;
}
function renderWard(newId) {
  const el = $("#wardGrid"); el.innerHTML = "";
  for (const it of allItems().filter((i) => wardSlot === "all" || i.slot === wardSlot)) {
    const b = document.createElement("button"); b.className = "item" + (P.wearing[it.slot] === it.id ? " on" : "") + (it.id === newId ? " new" : ""); b.dataset.id = it.id;
    b.appendChild(itemThumb(it)); b.insertAdjacentHTML("beforeend", `<span>${esc(itemName(it))}</span>${it.ai ? '<em class="ai">✨</em>' : ""}`);
    b.onclick = () => wear(it.id); el.appendChild(b);
  }
  $$("#slotBar button").forEach((b) => b.classList.toggle("on", b.dataset.slot === wardSlot));
}
function wear(id) {
  const it = itemById(id); if (!it) return;
  if (P.stage === "egg") { toast(t("eggFirst")); return; }
  if (P.wearing[it.slot] === id) { P.wearing[it.slot] = null; toast(t("tookOff", { name: itemName(it) })); }
  else { P.wearing[it.slot] = id; if (!P.asleep && mode === "room") setAnim("spin", 0.9); SFX.magic(); say(t("wearSay", { name: itemName(it) }), 2.5); addXp(2); log("wore " + itemName(it)); }
  renderAll();
}
function renderDiary() {
  $("#diaryList").innerHTML = P.diary.length ? P.diary.map((d) => `<div class="entry"><h4>${esc(d.sticker || "📔")} ${esc(d.title)}<small>${d.at ? new Date(d.at).toLocaleDateString(state.lang === "ko" ? "ko-KR" : "en-US") : ""}</small></h4><p>${esc(d.entry)}</p><div class="tm">🌱 ${esc(d.tomorrow || "")}</div></div>`).join("") : `<p class="muted">${t("diaryEmpty")}</p>`;
}
function renderAll(newId) { renderSide(); renderWard(newId); renderDiary(); }
function renderChips() { $("#chatChips").innerHTML = I18N[state.lang].chatChips.map((c) => `<button type="button">${esc(c)}</button>`).join(""); $$("#chatChips button").forEach((b) => (b.onclick = () => sendChat(b.textContent))); }
function applyLang() {
  document.documentElement.lang = state.lang;
  $$("[data-i18n]").forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
  $$("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $("#langBtn").textContent = state.lang === "ko" ? "EN" : "한국어";
  $("#soundBtn").textContent = state.sound ? "🔊" : "🔇";
  $("#ctrlHint").textContent = mode === "catch" ? t("hintCatch") : t("hintRoom");
  if (P) { renderAll(); renderChips(); }
}
$$(".tabbar button").forEach((b) => (b.onclick = () => { $$(".tabbar button").forEach((x) => x.classList.toggle("on", x === b)); $$(".pane").forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.tab)); }));
$$("#slotBar button").forEach((b) => (b.onclick = () => { wardSlot = b.dataset.slot; renderWard(); }));
$$("[data-act]").forEach((b) => (b.onclick = () => act(b.dataset.act)));
$$("[data-food]").forEach((b) => (b.onclick = () => feed(b.dataset.food)));
$("#chatForm").onsubmit = (e) => { e.preventDefault(); sendChat($("#chatIn").value); };
$("#designForm").onsubmit = (e) => { e.preventDefault(); design($("#designIn").value); };
$("#diaryBtn").onclick = writeDiary;

// 시작 화면(알 받기)
let pickSpecies = Math.floor(Math.random() * SPECIES.length);
function renderSwatches() { $("#swatches").innerHTML = SPECIES.map((s, k) => `<button type="button" style="background:${s.body}" class="${k === pickSpecies ? "on" : ""}" data-k="${k}" aria-label="color ${k + 1}"></button>`).join(""); $$("#swatches button").forEach((b) => (b.onclick = () => { pickSpecies = +b.dataset.k; renderSwatches(); })); }
$("#adoptBtn").onclick = () => {
  P = newPet($("#nameIn").value.trim() || t("defaultName"), pickSpecies); save();
  $("#newScr").hidden = true; addMsg("sys", t("welcome")); renderAll(); renderChips(); SFX.wake();
};

// API 키 · 모델
const MODELS = ["gemini-4-neon", "gemini-4-carbon", "gemini-helium"];
function openKey() {
  $("#keyIn").value = state.key;
  const known = MODELS.includes(state.model); $("#modelSel").value = known ? state.model : "custom";
  $("#modelCustom").hidden = known; $("#modelCustom").value = known ? "" : state.model; $("#keyDlg").showModal();
}
$("#modelSel").onchange = () => { $("#modelCustom").hidden = $("#modelSel").value !== "custom"; };
$("#keyBtn").onclick = openKey;
$("#keySave").onclick = () => {
  state.key = $("#keyIn").value.trim();
  state.model = $("#modelSel").value === "custom" ? $("#modelCustom").value.trim() || "gemini-4-neon" : $("#modelSel").value;
  localStorage.setItem("dinopal.key", state.key); localStorage.setItem("dinopal.model", state.model); toast(t("saved"));
};
$("#langBtn").onclick = () => { state.lang = state.lang === "ko" ? "en" : "ko"; localStorage.setItem("dinopal.lang", state.lang); applyLang(); };
$("#soundBtn").onclick = () => { state.sound = !state.sound; localStorage.setItem("dinopal.sound", state.sound ? "on" : "off"); applyLang(); };

/* ---------- 루프 ---------- */
let last = performance.now(), uiT = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (P) { update(dt); render(); if ((uiT += dt) > 0.25) { uiT = 0; renderSide(); } }
  requestAnimationFrame(loop);
}
// 스크린샷·녹화·테스트용 훅
window.__dino = {
  get P() { return P; }, act, feed, bath, sleep, wake, petTap, startCatch, endCatch, sendChat, design, writeDiary, wear, say, renderAll,
  C, pet, keys, set: (o) => { Object.assign(P, o); renderAll(); }, reset: (o = {}) => { P = Object.assign(newPet(o.name || t("defaultName"), o.species ?? 0), o); pet.x = 96; renderAll(); },
};

renderSwatches(); applyLang();
if (!P) { $("#newScr").hidden = false; P = null; }
else { addMsg("sys", DEMO ? t("demoLoaded") : t("welcomeBack", { name: P.name })); renderAll(); renderChips(); }
if (DEMO) { $("#demoBadge").hidden = false; addMsg("pet", t("demoHello")); }
if (!P) { P = newPet(t("defaultName"), pickSpecies); renderAll(); renderChips(); P.__preview = true; }
requestAnimationFrame(loop);
})();
