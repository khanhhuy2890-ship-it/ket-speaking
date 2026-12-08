import {
  PART1_TOPICS, PART2_SETS, PARTNER, CRITERIA, bandText, MAX_ANSWER_SECONDS, ASK_FRAMES, ANSWER_FRAMES,
  NEURAL_VOICES, defaultNeuralVoice, questionLevel, normText, sampleKey, cleanStudentName,
  part2Intro, PREVIEW_TEXT, speechChunks,
} from "./data.js";
import { PHOTOS, photoSrc } from "./photos.js";
import { createSnow } from "./snow.js";

/* =========================================================================
   Helpers
   ========================================================================= */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const countWords = (t) => (t ? t.split(/\s+/).filter(Boolean).length : 0);
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
const RING = 339.3;

// Thiết bị: điện thoại (Android, iPhone/iPad) và trình duyệt nằm bên trong ứng dụng (Zalo, Facebook…)
const UA = navigator.userAgent || "";
const IS_IOS = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const IS_ANDROID =
  /Android/i.test(UA) || navigator.userAgentData?.platform === "Android" || (/Linux/.test(UA) && !/CrOS/.test(UA) && navigator.maxTouchPoints > 1);
const IS_MOBILE = IS_IOS || IS_ANDROID;
const IN_APP = (() => {
  const apps = [
    ["Zalo", /Zalo/i],
    ["Messenger", /Messenger|FB_IAB\/MESSENGER/i],
    ["Facebook", /FBAN|FBAV|FB_IAB|FBIOS/i],
    ["Instagram", /Instagram/i],
    ["TikTok", /musical_ly|BytedanceWebview|TikTok/i],
    ["LINE", /\bLine\//],
    ["WeChat", /MicroMessenger/i],
  ];
  for (const [name, re] of apps) if (re.test(UA)) return name;
  return IS_ANDROID && /; wv\)/.test(UA) ? "ứng dụng này" : "";
})();
const BROWSER_APP = IS_IOS ? "Safari" : "Chrome";

const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  },
};

const settings = Object.assign(
  { rate: 0.9, accent: "en-GB", subtitles: true, xmas: true, count: "5", code: "", mic: "auto", voices: { examiner: "", partner: "" } },
  store.get("ket.settings", {}),
);
const saveSettings = () => store.set("ket.settings", settings);
// v2: có giọng AI tự nhiên -> đưa lựa chọn giọng cũ (giọng trình duyệt) về "Tự động"
if (settings.voiceVer !== 2) {
  settings.voices = { examiner: "", partner: "" };
  settings.voiceVer = 2;
  saveSettings();
}

let health = null;
let session = null; // bài đang làm
let lastSession = null;

class Aborted extends Error {}
const alive = (s) => {
  if (session !== s) throw new Aborted();
};

// Bản web tĩnh (GitHub Pages): config.js đặt KET_CONFIG.backend = URL ứng dụng web Apps Script.
// Khi đó chấm bài / Alex / vinh danh đi qua Apps Script, giọng giám khảo lấy từ file thu sẵn.
const BACKEND = String(window.KET_CONFIG?.backend || "").trim();
const STATIC = !!BACKEND;
const STATIC_ACTIONS = { "/api/health": "health", "/api/partner": "partner", "/api/grade": "grade", "/api/community": "honor" };

async function backendCall(path, body) {
  const action = STATIC_ACTIONS[path];
  let res;
  try {
    // text/plain: trình duyệt gửi thẳng, không cần hỏi CORS trước (Apps Script không trả lời OPTIONS).
    res = await fetch(BACKEND, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...(body || {}), action, code: settings.code || "" }),
    });
  } catch {
    throw new Error("Không kết nối được máy chủ (Google Apps Script). Kiểm tra mạng rồi thử lại.");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!data) throw new Error(`Máy chủ Google Apps Script trả lời lạ (HTTP ${res.status}). Thử lại sau ít phút.`);
  if (!data.ok) throw Object.assign(new Error(data.error || "Máy chủ báo lỗi."), { status: data.status });
  delete data.ok;
  if (action === "health") {
    // Giọng giám khảo thu sẵn + giọng AI tạo ngay trên máy: coi như "sẵn sàng".
    Object.assign(data, { static: true, mock: false, tts: { state: "ready" }, results: { sheet: true } });
  }
  return data;
}

async function api(path, body) {
  if (STATIC) return backendCall(path, body);
  const headers = { "Content-Type": "application/json" };
  if (settings.code) headers["x-access-code"] = settings.code;
  const res = await fetch(path, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
  return data;
}

/* =========================================================================
   Text-to-speech with word-by-word subtitles
   - Ưu tiên giọng AI tự nhiên (Kokoro): server tạo file âm thanh cho từng câu.
   - Dự phòng: giọng có sẵn của trình duyệt (speechSynthesis).
   ========================================================================= */
let voices = [];
const refreshVoices = () => {
  if (synth) voices = synth.getVoices();
};
if (synth) {
  refreshVoices();
  synth.addEventListener?.("voiceschanged", refreshVoices);
}

// Giọng nữ, ưu tiên giọng tự nhiên (Natural) có trong Microsoft Edge, sau đó tới giọng của Chrome / Windows / macOS.
const VOICE_PREFS = {
  examiner: {
    "en-GB": ["Sonia", "Libby", "Google UK English Female", "Hazel", "Susan", "Kate", "Serena", "Stephanie"],
    "en-US": ["Jenny", "Aria", "Emma", "Michelle", "Google US English", "Zira", "Samantha", "Allison"],
  },
  partner: {
    "en-GB": ["Maisie", "Libby", "Google UK English Female", "Hazel", "Susan"],
    "en-US": ["Ana", "Ava", "Emma", "Michelle", "Aria", "Google US English", "Zira", "Samantha"],
  },
};
const MALE_RE =
  /\b(David|Mark|George|Ryan|Guy|Daniel|Oliver|Christopher|Eric|Roger|Steffan|Thomas|Brian|Andrew|Davis|Tony|Jason|James|Liam|Alex|Fred|Rishi|Arthur|Male|Mitchell|William|Connor|Sean|Brandon|Jacob|Kai|Luke|Ethan|Elliot|Aaron|Gordon|Lee|Reed|Rocko|Grandpa)\b/i;

const englishVoices = () => voices.filter((v) => /^en[-_]/i.test(v.lang));
const femaleVoices = () => englishVoices().filter((v) => !MALE_RE.test(v.name));
const voiceById = (id) => (id ? voices.find((v) => v.voiceURI === id || v.name === id) || null : null);

/** Giọng tự động: giọng nữ hợp với accent; Alex cố gắng khác giọng giám khảo. */
function autoVoice(role, examinerVoice = null) {
  const females = femaleVoices();
  const avoid = role === "partner" ? (examinerVoice ?? pickVoice("examiner"))?.name : null;
  const accents = settings.accent === "en-US" ? ["en-US", "en-GB"] : ["en-GB", "en-US"];
  for (const acc of accents)
    for (const name of VOICE_PREFS[role][acc]) {
      const v = females.find((x) => x.name.includes(name) && x.name !== avoid);
      if (v) return v;
    }
  return females.find((v) => v.name !== avoid) || females[0] || englishVoices()[0] || null;
}

function pickVoice(role) {
  return voiceById(settings.voices?.[role]) || autoVoice(role);
}

/** Nếu Alex buộc phải dùng chung giọng với giám khảo, nâng cao giọng một chút cho giống bạn nhỏ. */
function pitchFor(role, voice, examinerVoice) {
  if (role !== "partner") return 1;
  return voice && examinerVoice && voice.name === examinerVoice.name ? 1.18 : 1.04;
}

// ---- Giọng AI tự nhiên (server) -------------------------------------------
let neuralFails = 0;
const neuralOn = () => STATIC || (health?.tts?.state === "ready" && neuralFails < 3);
const neuralName = (id) => NEURAL_VOICES.find((v) => v.id === id)?.name || id;

/**
 * Giọng dùng cho một vai. value: "" = tự động, "k:<id>" = giọng AI, còn lại = giọng trình duyệt.
 * Trả về { neural: id } hoặc { browser: SpeechSynthesisVoice|null, pitch }.
 */
function voiceChoice(role, value = settings.voices?.[role] || "", accent = settings.accent, examinerValue = settings.voices?.examiner || "") {
  const browser = () => {
    const v = (value && !value.startsWith("k:") && voiceById(value)) || autoVoice(role);
    const exam = (examinerValue && !examinerValue.startsWith("k:") && voiceById(examinerValue)) || autoVoice("examiner");
    return { browser: v, pitch: pitchFor(role, v, exam) };
  };
  if (STATIC) {
    // Bản web tĩnh: chỉ lời giám khảo có giọng AI thu sẵn; Alex nói tự do nên dùng giọng của trình duyệt.
    if (role !== "examiner") return browser();
    const id = value.startsWith("k:") ? value.slice(2) : value ? null : defaultNeuralVoice("examiner", accent);
    return id && STATIC_VOICES[id] ? { neural: id } : browser();
  }
  if (value.startsWith("k:")) return neuralOn() ? { neural: value.slice(2) } : browser();
  if (value) return browser();
  return neuralOn() ? { neural: defaultNeuralVoice(role, accent) } : browser();
}

const speedFor = (rate) => Math.round(Math.min(1.2, Math.max(0.7, Number(rate) || 0.9)) * 20) / 20;
const speechCache = new Map(); // "voice|speed|text" -> Promise<blob URL>

function fetchSpeech(text, voice, rate, urgent = false) {
  const speed = speedFor(rate);
  const key = `${voice}|${speed}|${text}`;
  if (speechCache.has(key)) return speechCache.get(key);
  const p = STATIC ? staticSpeech(key) : (async () => {
    const headers = { "Content-Type": "application/json" };
    if (settings.code) headers["x-access-code"] = settings.code;
    const res = await fetch("/api/tts", { method: "POST", headers, body: JSON.stringify({ text, voice, speed, urgent }) });
    if (!res.ok) throw Object.assign(new Error(`Giọng đọc AI lỗi (${res.status})`), { status: res.status });
    return URL.createObjectURL(await res.blob());
  })();
  speechCache.set(key, p);
  p.catch(() => speechCache.delete(key));
  if (speechCache.size > 150) {
    const [oldKey, old] = speechCache.entries().next().value;
    speechCache.delete(oldKey);
    old.then((url) => setTimeout(() => URL.revokeObjectURL(url), 60000), () => {});
  }
  return p;
}

// ---- Bản web tĩnh: giọng thu sẵn (audio/*.json) + giọng AI tạo ngay trên máy -------------
// audio/index.json: "giọng|tốc độ|câu" -> tên gói; mỗi gói audio/<tên>.json chứa mp3 (base64) của một chủ đề.
let audioIndex = null;
const audioPacks = new Map();
const loadAudioIndex = () =>
  (audioIndex ??= fetch("audio/index.json")
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({})));
function loadAudioPack(name) {
  if (!audioPacks.has(name)) {
    const p = fetch(`audio/${name}.json`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    p.catch(() => audioPacks.delete(name));
    audioPacks.set(name, p);
  }
  return audioPacks.get(name);
}
const b64Blob = (b64, type) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type });

// Giọng giám khảo được thu sẵn cho các tổ hợp này (xem build-github.mjs). Câu nào chưa thu thì dùng giọng trình duyệt.
const STATIC_VOICES = { bf_emma: [0.8, 0.9, 1], af_heart: [0.9] };

async function staticSpeech(key) {
  const pack = (await loadAudioIndex())[key];
  if (pack) {
    try {
      const data = await loadAudioPack(pack);
      if (data[key]) return URL.createObjectURL(b64Blob(data[key], "audio/mpeg"));
    } catch {}
  }
  throw Object.assign(new Error("Câu này chưa có giọng thu sẵn"), { status: 404 });
}

const splitWords = (text) => String(text ?? "").trim().split(/\s+/).filter(Boolean);
/** Chia thành từng câu: [chỉ số từ đầu, chỉ số từ cuối]. */
function sentenceGroups(words) {
  const groups = [];
  let start = 0;
  words.forEach((w, i) => {
    if (/[.?!]["')]?$/.test(w) || i === words.length - 1) {
      groups.push([start, i]);
      start = i + 1;
    }
  });
  return groups;
}

/** Tạo trước âm thanh (không phát) để lúc cần đọc thì có ngay. Trả về promise của từng câu (không bao giờ lỗi). */
function prefetchSpeech(text, role, urgent = false) {
  const c = voiceChoice(role);
  if (!c.neural) return [];
  const words = splitWords(text);
  return sentenceGroups(words).map(([a, b]) =>
    fetchSpeech(words.slice(a, b + 1).join(" "), c.neural, settings.rate, urgent).catch(() => {}),
  );
}

function noteNeuralFailure(err) {
  if (STATIC) return; // câu chưa thu sẵn và giọng trên máy chưa tải xong: tạm dùng giọng trình duyệt
  if (err?.status === 503) {
    // Máy chủ đang khởi động giọng AI: tạm dùng giọng trình duyệt, kiểm tra lại sau.
    if (health?.tts) health.tts.state = "loading";
    watchTTS();
  } else neuralFails++;
}

// Một thẻ <audio> dùng chung, được "mở khoá" ở lần chạm đầu tiên (Safari/iOS chặn phát âm thanh tự động).
const player = new Audio();
player.preload = "auto";
function silentWavUrl() {
  const n = 800;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, "data"); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}
const unlockAudio = () => {
  if (player.src) return;
  player.src = silentWavUrl();
  player.play().catch(() => {});
};
window.addEventListener("pointerdown", unlockAudio, { once: true, capture: true });
window.addEventListener("keydown", unlockAudio, { once: true, capture: true });

let currentClip = null;
/** Phát một câu đã tạo sẵn, hiện chữ theo thời gian phát (ước lượng theo độ dài từng từ). */
function playClip(url, groupWords, offset, reveal, token) {
  return new Promise((resolve, reject) => {
    const weights = groupWords.map((w) => w.replace(/[^\p{L}\p{N}]/gu, "").length + 1.5 + (/[,;:]["')]?$/.test(w) ? 3 : 0));
    const total = weights.reduce((x, y) => x + y, 0) || 1;
    const starts = [];
    let acc = 0;
    for (const w of weights) {
      starts.push(acc / total);
      acc += w;
    }
    const LEAD = 0.03; // server giữ 30 ms lặng ở đầu và 150 ms ở cuối mỗi câu
    const TAIL = 0.15;
    let timer = null;
    let safety = null;
    let started = false;
    let finished = false;
    const done = (err) => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      clearTimeout(safety);
      if (currentClip?.done === done) currentClip = null;
      player.onended = player.onerror = null;
      if (err && !started && token === speakToken) return reject(err);
      reveal(offset + groupWords.length - 1);
      resolve();
    };
    const tick = () => {
      if (token !== speakToken) {
        player.pause();
        return done();
      }
      const d = player.duration;
      if (!Number.isFinite(d) || d <= 0) return;
      const frac = (player.currentTime - LEAD) / Math.max(0.2, d - LEAD - TAIL);
      let idx = 0;
      for (let i = 0; i < starts.length; i++) if (starts[i] <= frac) idx = i;
      reveal(offset + idx);
      if (player.ended) done();
    };
    currentClip = { done };
    player.onended = () => done();
    player.onerror = () => done(new Error("Không phát được âm thanh"));
    player.src = url;
    player.play().then(
      () => {
        started = true;
        reveal(offset);
        timer = setInterval(tick, 40);
        safety = setTimeout(() => done(), 60000);
      },
      (err) => done(err),
    );
  });
}

let speakToken = 0;
const keepAlive = []; // Chrome có thể thu hồi utterance trước khi đọc xong
function stopSpeaking() {
  speakToken++;
  synth?.cancel();
  if (currentClip) {
    player.pause();
    currentClip.done();
  }
}

/** Đọc `text` bằng giọng của vai `role` và hiện từng chữ trong `el`. */
function speak(text, el, role) {
  return speakWith(text, el, voiceChoice(role), role, settings.rate);
}

async function speakWith(text, el, choice, role, rate) {
  const token = ++speakToken;
  synth?.cancel();
  if (currentClip) {
    player.pause();
    currentClip.done();
  }
  const words = splitWords(text);
  el.innerHTML = "";
  el.classList.add("subtitle");
  el.classList.toggle("sub-off", !settings.subtitles);
  el.classList.remove("revealed");
  const spans = words.map((w) => {
    const s = document.createElement("span");
    s.className = "w";
    s.textContent = w;
    el.append(s, " ");
    return s;
  });
  let shown = -1;
  const reveal = (idx) => {
    idx = Math.min(idx, spans.length - 1);
    if (idx <= shown) return;
    for (let i = shown + 1; i <= idx; i++) spans[i].classList.add("on");
    spans[shown]?.classList.remove("cur");
    spans[idx].classList.add("cur");
    shown = idx;
  };

  // Đọc từng câu một: đồng bộ chữ chính xác hơn, câu đầu phát sớm hơn.
  const groups = sentenceGroups(words);
  let neural = choice.neural || null;
  // Xin server tạo tất cả các câu ngay (tạo lần lượt), rồi phát lần lượt.
  const clips = neural ? groups.map(([a, b]) => fetchSpeech(words.slice(a, b + 1).join(" "), neural, rate, true)) : [];
  clips.forEach((p) => p.catch(() => {}));
  let fallback = neural ? null : choice;
  for (let g = 0; g < groups.length; g++) {
    if (token !== speakToken) break;
    const [a, b] = groups[g];
    const gw = words.slice(a, b + 1);
    if (neural) {
      try {
        const url = await Promise.race([clips[g], sleep(20000).then(() => Promise.reject(new Error("timeout")))]);
        if (token !== speakToken) break;
        await playClip(url, gw, a, reveal, token);
        neuralFails = 0;
        if (g < groups.length - 1) await sleep(150);
        continue;
      } catch (err) {
        if (token !== speakToken) break;
        console.warn("Giọng AI không dùng được, chuyển sang giọng trình duyệt:", err?.message || err);
        noteNeuralFailure(err);
        neural = null;
        const bv = autoVoice(role);
        fallback = { browser: bv, pitch: pitchFor(role, bv, autoVoice("examiner")) };
      }
    }
    await speakGroup(gw, a, reveal, fallback.browser, fallback.pitch ?? 1, token, rate);
  }
  spans.forEach((s) => s.classList.add("on"));
  spans[shown]?.classList.remove("cur");
}

function speakGroup(groupWords, offset, reveal, voice, pitch, token, rateArg) {
  return new Promise((resolve) => {
    const rate = Number(rateArg) || Number(settings.rate) || 0.9;
    const starts = [];
    let pos = 0;
    groupWords.forEach((w) => {
      starts.push(pos);
      pos += w.length + 1;
    });
    const estimate = groupWords.reduce((t, w) => t + ((w.length + 1) * 70) / rate, 0) + 400;
    let timers = [];
    let safety = null;
    let done = false;
    let gotBoundary = false;
    const finish = () => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      clearTimeout(safety);
      reveal(offset + groupWords.length - 1);
      resolve();
    };
    const runTimers = () => {
      let t = 0;
      groupWords.forEach((w, i) => {
        timers.push(setTimeout(() => !gotBoundary && reveal(offset + i), t));
        t += ((w.length + 1) * 70) / rate + (/[,;:]$/.test(w) ? 180 / rate : 0);
      });
    };
    if (!synth || token !== speakToken) {
      runTimers();
      safety = setTimeout(finish, estimate);
      return;
    }
    const u = new SpeechSynthesisUtterance(groupWords.join(" "));
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else u.lang = settings.accent;
    u.rate = rate;
    u.pitch = pitch;
    u.onstart = runTimers;
    u.onboundary = (e) => {
      if (e.name && e.name !== "word") return;
      gotBoundary = true;
      let idx = 0;
      for (let i = 0; i < starts.length; i++) if (starts[i] <= e.charIndex) idx = i;
      reveal(offset + idx);
    };
    u.onend = finish;
    u.onerror = finish;
    keepAlive.push(u);
    if (keepAlive.length > 30) keepAlive.shift();
    safety = setTimeout(finish, estimate * 2.5 + 5000);
    synth.speak(u);
  });
}

/* =========================================================================
   Recorder: MediaRecorder (nghe lại) + SpeechRecognition (chữ) + đo khoảng lặng
   ========================================================================= */
// Lỗi nhận dạng giọng nói không tự hết được (thu tiếp cũng vô ích)
const FATAL_SR = ["not-allowed", "service-not-allowed", "network", "audio-capture", "language-not-supported"];

// Nhiều điện thoại (Android, iPhone) không cho vừa ghi âm vừa nhận dạng giọng nói: micro chỉ phục vụ một bên,
// bên kia nhận im lặng. Khi đó chỉ nhận dạng (không có bản ghi để nghe lại, điểm vẫn chấm bình thường).
//   auto: máy tính ghi âm + nhận dạng, điện thoại chỉ nhận dạng · both: luôn cả hai · text: chỉ nhận dạng
function recordAudio(mode = settings.mic) {
  if (!SR) return true; // không nhận dạng được thì phải ghi âm để học sinh nghe lại rồi gõ
  if (mode === "both") return true;
  if (mode === "text") return false;
  return !IS_MOBILE;
}

class Recorder {
  stream = null;
  ac = null;
  active = false;
  gen = 0;

  async ensureStream() {
    if (this.stream && this.stream.getAudioTracks().some((t) => t.readyState === "live")) return this.stream;
    if (!navigator.mediaDevices?.getUserMedia) {
      const e = new Error("insecure");
      e.name = "InsecureError";
      throw e;
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    return this.stream;
  }

  async start({ maxSec, audio = true, onText, onTick, onLimit, onLevel, onFatal }) {
    // Không ghi âm: nhả micro cho phần nhận dạng giọng nói. Không có "await" trước listen() để Safari
    // vẫn coi là do người dùng bấm.
    let stream = null;
    if (audio) stream = await this.ensureStream();
    else this.release();
    this.gen++;
    this.active = true;
    this.onText = onText;
    this.onFatal = onFatal;
    this.doneFinals = [];
    this.doneConfs = [];
    this.curFinals = [];
    this.curConfs = [];
    this.interim = "";
    this.srError = null;
    this.chunks = [];
    this.rec = null;
    this.src = null;
    // Khi không có micro riêng để đo âm lượng: ước lượng khoảng ngừng từ lúc có chữ mới
    this.srTime = { pauses: 0, longest: 0, first: null, last: null };

    this.mr = null;
    if (stream && window.MediaRecorder) {
      try {
        this.mr = new MediaRecorder(stream);
        this.mr.ondataavailable = (e) => e.data?.size && this.chunks.push(e.data);
        this.mr.start(250);
      } catch {
        this.mr = null;
      }
    }

    // Đo âm lượng để đếm các khoảng lặng > 2 giây (dấu hiệu ngập ngừng)
    this.vad = null;
    if (stream) try {
      this.ac ??= new (window.AudioContext || window.webkitAudioContext)();
      if (this.ac.state === "suspended") await this.ac.resume();
      this.src = this.ac.createMediaStreamSource(stream);
      const an = this.ac.createAnalyser();
      an.fftSize = 2048;
      this.src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const v = (this.vad = { silentMs: 0, pauses: 0, longest: 0, first: null, last: null });
      this.meter = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        onLevel?.(rms);
        const now = performance.now();
        if (rms > 0.015) {
          if (v.first !== null && v.silentMs >= 2000) {
            v.pauses++;
            v.longest = Math.max(v.longest, v.silentMs);
          }
          if (v.first === null) v.first = now;
          v.last = now;
          v.silentMs = 0;
        } else if (v.first !== null) v.silentMs += 100;
      }, 100);
    } catch {
      this.vad = null;
    }

    this.t0 = performance.now();
    this.ticker = setInterval(() => {
      const sec = (performance.now() - this.t0) / 1000;
      onTick?.(sec);
      if (sec >= maxSec) onLimit?.();
    }, 100);

    if (SR) this.listen();
  }

  listen() {
    const gen = this.gen;
    const rec = new SR();
    rec.lang = settings.accent;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      if (gen !== this.gen) return;
      const fin = [];
      const confs = [];
      let inter = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          fin.push(r[0].transcript.trim());
          if (r[0].confidence > 0) confs.push(r[0].confidence);
        } else inter += r[0].transcript;
      }
      // Chrome Android hay trả lại cả câu đã nhận trước đó trong kết quả sau ("I", "I like", "I like it"):
      // bỏ câu nào bị câu ngay sau nó lặp lại từ đầu.
      const keep = fin.map((t, i) => !(i + 1 < fin.length && fin[i + 1].toLowerCase().startsWith(t.toLowerCase())));
      this.curFinals = fin.filter((_, i) => keep[i]);
      this.curConfs = fin.length === confs.length ? confs.filter((_, i) => keep[i]) : confs;
      this.interim = inter.trim();
      const st = this.srTime;
      const now = performance.now();
      if (st.last !== null && now - st.last >= 2000) {
        st.pauses++;
        st.longest = Math.max(st.longest, now - st.last);
      }
      if (st.first === null) st.first = now;
      st.last = now;
      this.onText?.(this.text());
    };
    rec.onerror = (e) => {
      if (gen !== this.gen) return;
      if (FATAL_SR.includes(e.error)) {
        this.srError = e.error;
        // Không ghi âm (hoặc nhận dạng không lấy được tiếng): nói tiếp cũng không được gì → dừng để báo ngay.
        if (!this.stream || e.error === "audio-capture") this.onFatal?.(e.error);
      }
    };
    rec.onend = () => {
      if (gen !== this.gen) return;
      this.flush();
      // Chrome tự dừng nhận dạng sau một lúc im lặng: khởi động lại nếu vẫn đang ghi
      if (this.active && !this.srError) {
        try {
          this.listen();
        } catch {
          this.srDone?.();
        }
      } else this.srDone?.();
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.srError = "start-failed";
    }
  }

  flush() {
    this.doneFinals.push(...this.curFinals);
    this.doneConfs.push(...this.curConfs);
    if (this.interim) this.doneFinals.push(this.interim);
    this.curFinals = [];
    this.curConfs = [];
    this.interim = "";
  }

  text() {
    return [...this.doneFinals, ...this.curFinals, this.interim].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }

  async stop() {
    if (!this.active) return null;
    this.active = false;
    clearInterval(this.ticker);
    clearInterval(this.meter);
    const seconds = (performance.now() - this.t0) / 1000;
    const srDone = new Promise((res) => {
      this.srDone = res;
      setTimeout(res, 1800);
    });
    if (this.rec) {
      try {
        this.rec.stop();
      } catch {
        this.srDone();
      }
    } else this.srDone();
    const mrDone = new Promise((res) => {
      if (!this.mr || this.mr.state === "inactive") return res();
      this.mr.onstop = res;
      try {
        this.mr.stop();
      } catch {
        res();
      }
    });
    await Promise.all([srDone, mrDone]);
    this.flush();
    this.gen++;
    this.rec = null;
    try {
      this.src?.disconnect();
    } catch {}

    const transcript = this.text();
    const blob = this.chunks.length ? new Blob(this.chunks, { type: this.mr?.mimeType || "audio/webm" }) : null;
    const v = this.vad || (this.srTime.first !== null ? this.srTime : null);
    const speaking = v && v.first !== null ? Math.max(1, (v.last - v.first) / 1000) : seconds;
    const heard = this.vad && this.vad.first !== null ? (this.vad.last - this.vad.first) / 1000 : 0;
    const confs = this.doneConfs;
    return {
      transcript,
      audioUrl: blob ? URL.createObjectURL(blob) : null,
      srError: this.srError,
      audioMode: !!this.stream,
      // Micro thu được tiếng nói (≥ 2 giây) mà nhận dạng không ra chữ nào: dấu hiệu máy không cho dùng micro
      // cho cả hai việc cùng lúc.
      conflict: !!(SR && this.stream && !transcript &&
        (this.srError === "audio-capture" || (!this.srError && seconds >= 3 && heard >= 2))),
      meta: {
        seconds: +seconds.toFixed(1),
        speaking: +speaking.toFixed(1),
        words: countWords(transcript),
        confidence: confs.length ? +(confs.reduce((a, b) => a + b, 0) / confs.length).toFixed(2) : null,
        pauses: v ? v.pauses : null,
        longestPause: v ? +(v.longest / 1000).toFixed(1) : null,
        timedOut: false,
        typed: false,
      },
    };
  }

  cancel() {
    this.gen++;
    this.active = false;
    clearInterval(this.ticker);
    clearInterval(this.meter);
    try {
      this.rec?.abort();
    } catch {}
    try {
      if (this.mr && this.mr.state !== "inactive") this.mr.stop();
    } catch {}
    try {
      this.src?.disconnect();
    } catch {}
  }

  /** Tắt micro (đèn báo micro trên trình duyệt sẽ tắt). */
  release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
const recorder = new Recorder();

/* =========================================================================
   Dock: nút micro, đếm 45 giây, xem lại câu trả lời
   ========================================================================= */
const dock = { state: "idle", pending: null, retry: null };

function setDock(state, status = "") {
  dock.state = state;
  $("#dock").dataset.state = state;
  const st = $("#dockStatus");
  st.textContent = status;
  st.classList.toggle("err", state === "error");
  const mic = $("#micBtn");
  mic.disabled = !["ready", "recording", "error"].includes(state);
  mic.classList.toggle("ready", state === "ready");
  mic.classList.toggle("recording", state === "recording");
  mic.setAttribute("aria-label", state === "recording" ? "Dừng ghi âm" : "Bắt đầu ghi âm");
  $("#replayBtn").disabled = !(dock.pending?.replay && ["ready", "error", "review"].includes(state));
  $("#hintBtn").hidden = !dock.pending?.hints;
  $("#liveBox").hidden = state !== "recording";
  $("#reviewBox").hidden = state !== "review";
  $("#reviewActions").hidden = state !== "review";
  if (state !== "recording") updateRing(0);
}

function updateRing(sec) {
  const left = Math.max(0, MAX_ANSWER_SECONDS - sec);
  const fg = $("#ringFg");
  fg.style.strokeDashoffset = String(RING * Math.min(1, sec / MAX_ANSWER_SECONDS));
  fg.classList.toggle("low", sec > 0 && left <= 10);
  const t = $("#timer");
  t.textContent = `0:${String(Math.ceil(left)).padStart(2, "0")}`;
  t.classList.toggle("low", sec > 0 && left <= 10);
}

function awaitAnswer({ status, replay = null, hints = null }) {
  return new Promise((resolve, reject) => {
    dock.pending = { status, replay, hints, resolve, reject, result: null };
    $("#hintBox").innerHTML = hints || "";
    $("#hintBox").hidden = true;
    setDock("ready", status);
  });
}

function waitRetry(message) {
  return new Promise((resolve, reject) => {
    dock.retry = { resolve, reject };
    setDock("error", "");
    const st = $("#dockStatus");
    st.innerHTML = `${esc(message)} <button class="ghost small" id="retryBtn">Thử lại</button>`;
    $("#micBtn").disabled = true;
    $("#retryBtn").onclick = () => {
      dock.retry = null;
      resolve();
    };
  });
}

function micErrorText(err) {
  if (IN_APP) return `🚫 ${IN_APP} chặn micro. Bấm ⋯ hoặc ⋮ ở góc trên → "Mở bằng trình duyệt" (${BROWSER_APP}), rồi làm lại.`;
  if (err?.name === "NotAllowedError" || err?.name === "SecurityError")
    return "🚫 Micro đang bị chặn. Bấm biểu tượng ổ khóa cạnh địa chỉ web → cho phép Micro, rồi bấm 🎤 lại. Nếu vẫn bị chặn: vào Cài đặt của máy → Quyền riêng tư → Micro → cho phép trình duyệt.";
  if (err?.name === "NotFoundError" || err?.name === "OverconstrainedError")
    return "🚫 Máy không tìm thấy micro. Hãy cắm tai nghe có micro (hoặc bật micro trong Cài đặt của máy) rồi bấm 🎤 lại.";
  if (err?.name === "NotReadableError" || err?.name === "AbortError")
    return "🚫 Micro đang bị ứng dụng khác dùng (Zalo, Zoom, Meet, ghi âm…) hoặc bị máy chặn. Tắt ứng dụng đó rồi bấm 🎤 lại.";
  if (err?.name === "InsecureError") return "🚫 Micro chỉ hoạt động trên http://localhost hoặc trang https://.";
  return "🚫 Không bật được micro: " + (err?.message || err);
}

// Lời nhắc dưới câu trả lời khi máy không ra chữ (hoặc ra chữ lỗi)
function srNoteText(r) {
  const e = r.srError;
  if (r.switched)
    return "⚠️ Máy này không cho vừa ghi âm vừa nhận dạng giọng nói. Đã chuyển sang chế độ chỉ nhận dạng (không nghe lại được bản ghi) – bấm 🔁 Thu lại để nói lại.";
  if (r.conflict)
    return "⚠️ Micro có thu tiếng nhưng phần nhận dạng không nghe được. Vào ⚙️ Cài đặt → Micro → chọn “Chỉ nhận dạng giọng nói” rồi thu lại.";
  if (e === "network")
    return "⚠️ Không kết nối được dịch vụ nhận dạng giọng nói. Kiểm tra mạng rồi thu lại, hoặc gõ câu trả lời. Nếu lần nào cũng bị: hãy dùng Chrome hoặc Edge (Cốc Cốc, Brave, Opera có thể không nhận dạng được).";
  if (e === "not-allowed" || e === "service-not-allowed")
    return IS_IOS
      ? "⚠️ iPhone/iPad đang chặn nhận dạng giọng nói. Bật Siri (Cài đặt → Siri) và cho Safari dùng Micro (Cài đặt → Safari → Micro), rồi thu lại."
      : IN_APP
        ? `⚠️ ${IN_APP} chặn micro. Bấm ⋯ hoặc ⋮ ở góc trên → "Mở bằng trình duyệt" (${BROWSER_APP}).`
        : "⚠️ Trình duyệt chặn micro / nhận dạng giọng nói. Bấm biểu tượng ổ khóa cạnh địa chỉ web → cho phép Micro, rồi thu lại (hoặc gõ câu trả lời).";
  if (e === "audio-capture")
    return "⚠️ Phần nhận dạng không lấy được tiếng từ micro. Tắt các ứng dụng đang dùng micro (Zalo, Zoom, Meet…) rồi thu lại.";
  if (e === "language-not-supported") return "⚠️ Máy này không nhận dạng được tiếng Anh. Hãy dùng Chrome hoặc Edge, hoặc gõ câu trả lời.";
  if (!SR)
    return IS_IOS
      ? "⚠️ Trình duyệt này không chuyển giọng nói thành chữ. Hãy mở trang bằng Safari, hoặc gõ lại câu bạn vừa nói."
      : "⚠️ Trình duyệt này không chuyển giọng nói thành chữ (nên dùng Chrome hoặc Edge). Hãy gõ lại câu bạn vừa nói.";
  return "⚠️ Máy chưa nghe rõ. Hãy thu lại (nói to, gần micro hơn) hoặc gõ câu trả lời.";
}

async function startRecording() {
  const p = dock.pending;
  if (!p) return;
  stopSpeaking();
  $("#liveText").textContent = SR ? "…" : "(Trình duyệt này không nhận dạng được giọng nói – vẫn đang thu âm)";
  setDock("saving", "Đang bật micro…");
  try {
    await recorder.start({
      maxSec: MAX_ANSWER_SECONDS,
      audio: recordAudio(),
      onText: (t) => ($("#liveText").textContent = t || "…"),
      onTick: updateRing,
      onLimit: () => stopRecording(true),
      onFatal: () => setTimeout(() => stopRecording(false), 50),
    });
  } catch (err) {
    if (dock.pending === p) setDock("error", micErrorText(err));
    return;
  }
  if (dock.pending !== p) {
    recorder.cancel();
    return;
  }
  setDock("recording", recorder.stream ? "🔴 Đang ghi âm… nói xong thì bấm ⏹" : "🔴 Đang nghe… nói xong thì bấm ⏹");
}

async function stopRecording(timedOut) {
  if (dock.state !== "recording") return;
  const p = dock.pending;
  setDock("saving", timedOut ? "⏰ Hết 45 giây!" : "Đang xử lý…");
  const r = await recorder.stop();
  if (!r) return;
  r.meta.timedOut = timedOut;
  if (!p || dock.pending !== p) {
    if (r.audioUrl) URL.revokeObjectURL(r.audioUrl);
    return;
  }
  p.result = r;
  // Máy không cho dùng micro cho cả ghi âm lẫn nhận dạng: từ giờ chỉ nhận dạng (lưu lại cho lần sau).
  if (r.conflict && settings.mic === "auto") {
    settings.mic = "text";
    saveSettings();
    recorder.release();
    r.switched = true;
  }

  const ta = $("#reviewText");
  const editable = !SR || !!r.srError || !r.transcript;
  ta.value = r.transcript;
  ta.readOnly = !editable;
  ta.placeholder = editable ? "Gõ lại câu bạn vừa nói (nếu muốn) rồi bấm Tiếp tục." : "";
  $("#reviewNote").textContent = editable ? srNoteText(r) : `${r.meta.words} từ · ${Math.round(r.meta.seconds)} giây`;
  const au = $("#reviewAudio");
  au.hidden = !r.audioUrl;
  if (r.audioUrl) au.src = r.audioUrl;
  setDock("review", timedOut ? "⏰ Hết 45 giây! Kiểm tra lại rồi bấm Tiếp tục." : "✅ Đã ghi xong. Nghe lại, thu lại hoặc bấm Tiếp tục.");
}

function abortDock() {
  if (dock.pending) {
    dock.pending.reject(new Aborted());
    if (dock.pending.result?.audioUrl) URL.revokeObjectURL(dock.pending.result.audioUrl);
    dock.pending = null;
  }
  if (dock.retry) {
    dock.retry.reject(new Aborted());
    dock.retry = null;
  }
  recorder.cancel();
  stopSpeaking();
  setDock("idle", "");
}

$("#micBtn").addEventListener("click", () => {
  if (dock.state === "ready" || dock.state === "error") startRecording();
  else if (dock.state === "recording") stopRecording(false);
});

$("#redoBtn").addEventListener("click", () => {
  const p = dock.pending;
  if (!p) return;
  if (p.result?.audioUrl) URL.revokeObjectURL(p.result.audioUrl);
  p.result = null;
  $("#reviewAudio").removeAttribute("src");
  setDock("ready", p.status);
});

$("#nextBtn").addEventListener("click", () => {
  const p = dock.pending;
  if (!p?.result) return;
  const r = p.result;
  const ta = $("#reviewText");
  if (!ta.readOnly) {
    const typed = ta.value.replace(/\s+/g, " ").trim();
    if (typed && typed !== r.transcript) {
      r.transcript = typed;
      r.meta.typed = true;
      r.meta.words = countWords(typed);
    }
  }
  if (!r.transcript && !confirm("Chưa có câu trả lời nào được ghi nhận. Vẫn tiếp tục?")) return;
  dock.pending = null;
  $("#hintBox").hidden = true;
  $("#reviewAudio").pause();
  setDock("busy", "");
  p.resolve(r);
});

$("#replayBtn").addEventListener("click", async () => {
  const p = dock.pending;
  if (!p?.replay) return;
  const back = p.result ? "review" : "ready";
  const backStatus = $("#dockStatus").textContent;
  setDock("listen", "🔊 Nghe lại…");
  await p.replay();
  if (dock.pending === p) setDock(back, back === "ready" ? p.status : backStatus);
});

$("#hintBtn").addEventListener("click", () => {
  const box = $("#hintBox");
  box.hidden = !box.hidden;
});

document.addEventListener("keydown", (e) => {
  if (e.code !== "Space" || $("#exam").hidden) return;
  if (["TEXTAREA", "INPUT", "SELECT", "BUTTON", "AUDIO"].includes(document.activeElement?.tagName)) return;
  if (!$("#micBtn").disabled) {
    e.preventDefault();
    $("#micBtn").click();
  }
});

/* =========================================================================
   Screens
   ========================================================================= */
function show(id) {
  for (const s of ["home", "exam", "result"]) $("#" + s).hidden = s !== id;
  window.scrollTo(0, 0);
}

function newSession(fields) {
  if (lastSession) lastSession.urls.forEach((u) => URL.revokeObjectURL(u));
  session = { ...fields, student: studentName(), turns: [], urls: [] };
  lastSession = session;
  return session;
}

function abortSession() {
  session = null;
  abortDock();
  overlay.hide();
  recorder.release();
}

function goHome() {
  abortSession();
  renderHistory();
  loadCommunity();
  show("home");
}

$("#exitBtn").addEventListener("click", () => {
  if (confirm("Thoát bài đang làm? Bài này sẽ không được chấm.")) goHome();
});
$("#brandLink").addEventListener("click", (e) => {
  e.preventDefault();
  if (!$("#exam").hidden && !confirm("Thoát bài đang làm? Bài này sẽ không được chấm.")) return;
  goHome();
});

function renderSteps(labels) {
  $("#examSteps").innerHTML = labels.map((l) => `<span class="step">${esc(l)}</span>`).join("");
}
function setStep(i) {
  [...$("#examSteps").children].forEach((el, k) => {
    el.classList.toggle("done", k < i);
    el.classList.toggle("now", k === i);
  });
}

function hintHtml(title, items, tip) {
  return `<b>${title}</b><div class="chips">${items.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>${
    tip ? `<p style="margin:6px 0 0">${tip}</p>` : ""
  }`;
}
const answerHints = (long) =>
  long
    ? hintHtml("Gợi ý trả lời dài (3–5 câu):", ANSWER_FRAMES, "Mở đầu → chi tiết 1 → chi tiết 2 (and / also / but) → cảm nghĩ của bạn.")
    : hintHtml("Gợi ý trả lời:", ANSWER_FRAMES, "Trả lời + lý do (<i>because</i>) + thêm 1 chi tiết (<i>and / but</i>).");
const askHints = (set) =>
  hintHtml(`Mẫu câu hỏi ${PARTNER.name}:`, [...ASK_FRAMES, ...set.examples], "Hỏi về các bức tranh, đừng lặp lại câu hỏi đã hỏi.");

function addStudentTurn(s, role, r) {
  const id = `r${s.turns.filter((t) => t.speaker === "student").length + 1}`;
  s.turns.push({ speaker: "student", id, role, text: r.transcript, meta: r.meta, audioUrl: r.audioUrl });
  if (r.audioUrl) s.urls.push(r.audioUrl);
}

/* =========================================================================
   PART 1
   ========================================================================= */
/** 8 câu cố định, từ dễ đến khó; câu cuối "Tell us about…" cần nói dài. */
function pickQuestions(topic) {
  return [...topic.questions.map((text) => ({ text })), { text: topic.tell, long: true }];
}

async function runPart1(topic) {
  const s = newSession({ part: 1, topic, title: topic.name });
  const qs = pickQuestions(topic);
  // Tạo trước giọng đọc mọi câu hỏi (theo thứ tự) để không phải chờ giữa các câu.
  [topic.intro, ...qs.map((q) => q.text), "Thank you."].forEach((t) => prefetchSpeech(t, "examiner"));
  $("#examTitle").textContent = `Part 1 · ${topic.name}`;
  $("#examProgress").textContent = "";
  $("#examSteps").innerHTML = "";
  $("#stage").innerHTML = `
    <div class="examiner-card">
      <div class="speaker"><span class="avatar">👩‍🏫</span><div><b>Examiner</b><small id="qCounter">Mở đầu</small></div></div>
      <p class="subtitle big" id="qText"></p>
    </div>`;
  show("exam");
  const qText = $("#qText");
  try {
    setDock("listen", "🎧 Hãy lắng nghe giám khảo…");
    await speak(topic.intro, qText, "examiner");
    alive(s);
    await sleep(500);
    alive(s);
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      $("#examProgress").textContent = `Câu ${i + 1}/${qs.length}`;
      const level = questionLevel(i, qs.length);
      $("#qCounter").innerHTML = `Câu ${i + 1}/${qs.length} <span class="lvl lvl-${level.key}">${q.long ? "Nói dài 3–5 câu" : level.vi}</span>`;
      setDock("listen", "🎧 Hãy lắng nghe câu hỏi…");
      await speak(q.text, qText, "examiner");
      alive(s);
      s.turns.push({ speaker: "examiner", text: q.text });
      const r = await awaitAnswer({
        status: q.long
          ? "Đến lượt bạn! Câu này cần trả lời dài (3–5 câu). Bấm 🎤 khi sẵn sàng."
          : `Đến lượt bạn! Bấm 🎤 khi sẵn sàng (tối đa ${MAX_ANSWER_SECONDS} giây).`,
        replay: () => speak(q.text, qText, "examiner"),
        hints: answerHints(q.long),
      });
      alive(s);
      addStudentTurn(s, "answer", r);
    }
    $("#qCounter").textContent = "Kết thúc";
    setDock("listen", "");
    await speak("Thank you.", qText, "examiner");
    alive(s);
    await grade(s);
  } catch (err) {
    if (!(err instanceof Aborted)) throw err;
  }
}

/* =========================================================================
   PART 2
   ========================================================================= */
function addBubble(role) {
  const who = role === "examiner" ? ["👩‍🏫", "Examiner"] : role === "partner" ? [PARTNER.avatar, PARTNER.name] : ["🙂", "Bạn"];
  const row = document.createElement("div");
  row.className = `msg ${role}`;
  row.innerHTML = `<span class="avatar">${who[0]}</span><div class="bubble"><small>${esc(who[1])}</small><p></p></div>`;
  $("#chat").append(row);
  row.scrollIntoView({ behavior: "smooth", block: "center" });
  return row;
}

async function sayBubble(s, role, text) {
  const p = $("p", addBubble(role));
  setDock("listen", role === "partner" ? `🎧 ${PARTNER.name} đang nói…` : "🎧 Hãy lắng nghe giám khảo…");
  await speak(text, p, role);
  alive(s);
  s.turns.push({ speaker: role, text });
  return p;
}

function studentBubble(r) {
  const row = addBubble("student");
  $("p", row).textContent = r.transcript || "(không nhận được câu trả lời)";
  if (r.audioUrl) {
    const au = document.createElement("audio");
    au.controls = true;
    au.src = r.audioUrl;
    $(".bubble", row).append(au);
  }
}

async function partnerCall(s, set, mode, n) {
  for (;;) {
    setDock("busy", `${PARTNER.name} đang suy nghĩ…`);
    const row = addBubble("partner");
    $("p", row).innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    let res;
    try {
      const history = s.turns.map((t) => ({ speaker: t.speaker, text: t.text }));
      res = await api("/api/partner", { setId: set.id, mode, n, history });
      // Tạo câu đầu của Alex trong lúc vẫn hiện "đang suy nghĩ…", để Alex nói ngay khi bong bóng hiện ra
      // (các câu sau được tạo nhanh hơn thời gian đọc nên kịp).
      alive(s);
      await Promise.race([prefetchSpeech(res.reply, "partner", true)[0], sleep(12000)]);
    } catch (err) {
      if (err instanceof Aborted) throw err;
      row.remove();
      alive(s);
      await waitRetry(`⚠️ ${err.message}`);
      alive(s);
      continue;
    }
    row.remove();
    alive(s);
    return res;
  }
}

async function runPart2(set) {
  const s = newSession({ part: 2, topic: set, title: set.name });
  $("#examTitle").textContent = `Part 2 · ${set.name}`;
  renderSteps(["Bạn hỏi 1", "Bạn hỏi 2", `${PARTNER.name} hỏi 1`, `${PARTNER.name} hỏi 2`]);
  $("#stage").innerHTML = `
    <div class="p2-q">👩‍🏫 ${esc(set.question)} <span class="muted">Say why or why not.</span></div>
    <div class="pics">${set.items.map((it, i) => picHtml(PHOTOS[`${set.id}/${i}`], it)).join("")}</div>
    <div class="chat" id="chat"></div>`;
  show("exam");
  try {
    $("#examProgress").textContent = "Giám khảo giới thiệu";
    const intro = part2Intro(set);
    prefetchSpeech(intro, "examiner");
    prefetchSpeech("Thank you.", "examiner");
    await sayBubble(s, "examiner", intro);

    // 1) Học sinh hỏi Alex 2 câu
    for (let n = 1; n <= 2; n++) {
      setStep(n - 1);
      $("#examProgress").textContent = `Bạn hỏi ${PARTNER.name} – câu ${n}/2`;
      for (let attempt = 0; ; attempt++) {
        const r = await awaitAnswer({
          status: `Đến lượt bạn: hãy HỎI ${PARTNER.name} câu hỏi ${n}/2 về các bức tranh. Bấm 🎤 khi sẵn sàng.`,
          hints: askHints(set),
        });
        alive(s);
        addStudentTurn(s, "question", r);
        studentBubble(r);
        const reply = await partnerCall(s, set, "answer", n);
        await sayBubble(s, "partner", reply.reply);
        if (reply.understood || attempt >= 1) break;
      }
    }

    // 2) Alex hỏi lại học sinh 2 câu
    for (let n = 1; n <= 2; n++) {
      setStep(n + 1);
      $("#examProgress").textContent = `${PARTNER.name} hỏi bạn – câu ${n}/2`;
      const ask = await partnerCall(s, set, "ask", n);
      const p = await sayBubble(s, "partner", ask.reply);
      const r = await awaitAnswer({
        status: `Đến lượt bạn: TRẢ LỜI câu hỏi của ${PARTNER.name}. Bấm 🎤 khi sẵn sàng.`,
        replay: () => speak(ask.reply, p, "partner"),
        hints: answerHints(false),
      });
      alive(s);
      addStudentTurn(s, "answer", r);
      studentBubble(r);
    }

    setStep(4);
    $("#examProgress").textContent = "Kết thúc";
    await sayBubble(s, "examiner", "Thank you.");
    await grade(s);
  } catch (err) {
    if (!(err instanceof Aborted)) throw err;
  }
}

/* =========================================================================
   Grading
   ========================================================================= */
const overlay = {
  show(title, text) {
    $("#overlay").hidden = false;
    $("#overlaySpinner").hidden = false;
    $("#overlayActions").hidden = true;
    $("#overlayTitle").textContent = title;
    $("#overlayText").textContent = text;
  },
  hide() {
    $("#overlay").hidden = true;
  },
  error(message) {
    $("#overlaySpinner").hidden = true;
    $("#overlayTitle").textContent = "⚠️ Chưa chấm được bài";
    $("#overlayText").textContent = message;
    $("#overlayActions").hidden = false;
    return new Promise((resolve) => {
      $("#overlayRetry").onclick = () => resolve(true);
      $("#overlayHome").onclick = () => resolve(false);
    });
  },
};

function shortModel(id) {
  if (!id) return "Claude";
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id);
  if (!m) return id;
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? "." + m[3] : ""}`;
}

async function grade(s) {
  recorder.release();
  setDock("busy", "");
  const payload = {
    part: s.part,
    topicId: s.topic.id,
    student: s.student,
    turns: s.turns.map((t) =>
      t.speaker === "student"
        ? { speaker: "student", id: t.id, role: t.role, text: t.text, meta: { ...t.meta, seconds: t.meta.speaking ?? t.meta.seconds } }
        : { speaker: t.speaker, text: t.text },
    ),
  };
  for (;;) {
    overlay.show(
      "Đang chấm bài…",
      health?.mock
        ? "Chế độ demo: điểm là giả lập."
        : `Claude ${shortModel(health?.graderModel)} đang chấm theo 4 tiêu chí Cambridge A2 Key. Thường mất 10–40 giây.`,
    );
    try {
      const g = await api("/api/grade", payload);
      alive(s);
      overlay.hide();
      saveHistory(s, g);
      renderResult(s, g);
      return;
    } catch (err) {
      if (err instanceof Aborted) throw err;
      alive(s);
      if (!(await overlay.error(err.message))) {
        goHome();
        return;
      }
    }
  }
}

/* =========================================================================
   Result page
   ========================================================================= */
function diffWords(a, b) {
  const A = a.split(/\s+/).filter(Boolean);
  const B = b.split(/\s+/).filter(Boolean);
  const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, "");
  const n = A.length;
  const m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i][j] = norm(A[i]) === norm(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (norm(A[i]) === norm(B[j])) {
      out.push(esc(B[j]));
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) out.push(`<del>${esc(A[i++])}</del>`);
    else out.push(`<ins>${esc(B[j++])}</ins>`);
  }
  while (i < n) out.push(`<del>${esc(A[i++])}</del>`);
  while (j < m) out.push(`<ins>${esc(B[j++])}</ins>`);
  return out.join(" ");
}
const sameText = (a, b) => a.toLowerCase().replace(/[^a-z0-9' ]/g, "").replace(/\s+/g, " ").trim() === b.toLowerCase().replace(/[^a-z0-9' ]/g, "").replace(/\s+/g, " ").trim();

function renderResult(s, g) {
  const total = CRITERIA.reduce((sum, c) => sum + (g[c.key]?.score ?? 0), 0);
  const byId = Object.fromEntries((g.responses || []).map((r) => [r.id, r]));
  const list = (items) => `<ul>${(items || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;

  const responses = s.turns
    .map((t, idx) => {
      if (t.speaker !== "student") return "";
      const fb = byId[t.id] || {};
      const prev = [...s.turns.slice(0, idx)].reverse().find((x) => x.speaker !== "student");
      const label = t.role === "question" ? `Bạn hỏi ${PARTNER.name}` : prev?.speaker === "partner" ? `${PARTNER.name} hỏi` : "Giám khảo hỏi";
      const q = t.role === "question" ? "(câu hỏi về các bức tranh)" : prev?.text || "";
      const m = t.meta || {};
      const metaLine = m.typed
        ? "đã gõ lại bằng bàn phím"
        : [`${Math.round(m.seconds || 0)} giây`, `${m.words ?? 0} từ`, m.pauses ? `${m.pauses} lần ngừng > 2 giây` : null, m.timedOut ? "hết giờ" : null]
            .filter(Boolean)
            .join(" · ");
      const corrected = fb.corrected && t.text && !sameText(fb.corrected, t.text) ? diffWords(t.text, fb.corrected) : null;
      const pts = Number.isFinite(fb.score) ? `<span class="pts-pill${fb.score >= 4 ? " hi" : ""}" title="Điểm câu này">${fb.score}/5</span>` : "";
      const key = sampleKey(s.part, s.topic.id, s.part === 1 ? prev?.text || "" : t.role);
      return `
        <div class="resp">
          <div class="q"><small>${esc(t.id.replace("r", "#"))} · ${esc(label)}</small>${esc(q)}${pts}</div>
          <div class="row"><span>Bạn nói</span><div>${t.text ? esc(t.text) : "<i>(không có câu trả lời)</i>"} <span class="meta">(${esc(metaLine)})</span>
            ${t.audioUrl ? `<div><audio controls src="${t.audioUrl}"></audio></div>` : ""}</div></div>
          ${t.text ? `<div class="row"><span>Sửa lỗi</span><div>${corrected ?? "✔️ Không có lỗi đáng kể"}</div></div>` : ""}
          ${fb.feedback ? `<div class="row"><span>Nhận xét</span><div>${esc(fb.feedback)}</div></div>` : ""}
          ${fb.better_answer ? `<div class="row"><span>Câu mẫu</span><div>${esc(fb.better_answer)} <button class="say" data-say="${esc(fb.better_answer)}">🔊 Nghe</button></div></div>` : ""}
          <div class="row samples" data-key="${esc(key)}" hidden></div>
        </div>`;
    })
    .join("");
  const sv = g.saved || { saved: "none", message: "" };
  const savedNote = sv.message
    ? `<span class="saved-note ${sv.saved === "sheet" ? "" : sv.saved === "local" ? "local" : "none"}">${sv.saved === "none" ? "ℹ️" : "✔"} ${esc(sv.message)}</span>`
    : "";

  $("#result").innerHTML = `
    <div class="card result-hero">
      <div class="score-ring" style="--p:${total / 20}"><div><div><b>${total}</b><span>/ 20</span></div></div></div>
      <div style="flex:1 1 300px">
        <h2>Part ${s.part} · ${esc(s.title)}</h2>
        ${s.student ? `<p><b>👤 ${esc(s.student)}</b></p>` : ""}
        <p>Trình độ ước tính: <span class="badge">${esc(g.cefr_estimate || "?")}</span></p>
        <p>${esc(g.overall_comment)}</p>
        <p class="small-note">Chấm bởi ${esc(g.model || "Claude")} theo thang Cambridge A2 Key (4 tiêu chí × 5 điểm). Điểm phát âm chỉ là ước lượng vì AI chấm dựa trên chữ nhận dạng được.</p>
        ${savedNote}
      </div>
    </div>

    <div class="crit-grid">
      ${CRITERIA.map((c) => {
        const r = g[c.key] || { score: 0, comment: "" };
        return `<div class="card crit">
          <h4>${esc(c.vi)}</h4><span class="en">${esc(c.en)}</span>
          <div class="dots">${[1, 2, 3, 4, 5].map((k) => `<i class="${k <= r.score ? "on" : ""}"></i>`).join("")}<b>${r.score}/5</b></div>
          <div class="band">Band ${r.score}: ${esc(bandText(c, r.score))}</div>
          <p>${esc(r.comment)}</p>
        </div>`;
      }).join("")}
    </div>

    <div class="two-col">
      <div class="card"><h3>👍 Điểm mạnh</h3>${list(g.strengths)}</div>
      <div class="card"><h3>🎯 Cần cải thiện</h3>${list(g.improvements)}</div>
    </div>

    <div class="card section"><h3>📝 Nhận xét từng câu</h3>${responses}</div>

    <div class="card section"><h3>💬 Cụm từ hữu ích</h3>
      <div class="phrases">${(g.useful_phrases || []).map((p) => `<button data-say="${esc(p)}">🔊 ${esc(p)}</button>`).join("")}</div>
    </div>

    <div class="result-actions">
      <button class="primary" id="againBtn">🔁 Làm lại bài này</button>
      <button class="ghost" id="homeBtn">📚 Chọn bài khác</button>
      <button class="ghost" id="printBtn">🖨️ In kết quả</button>
    </div>`;
  show("result");
  $("#againBtn").onclick = () => (s.part === 1 ? runPart1(s.topic) : runPart2(s.topic)).catch(fatal);
  $("#homeBtn").onclick = goHome;
  $("#printBtn").onclick = () => window.print();
  // Bài mẫu điểm cao của các bạn khác cho từng câu (không tính bài của chính mình).
  loadCommunity(true).then((c) => {
    if (!c || $("#result").hidden) return;
    const me = normText(s.student);
    document.querySelectorAll("#result .samples[data-key]").forEach((el) => {
      const list = (c.samples?.[el.dataset.key] || []).filter((x) => normText(x.name) !== me).slice(0, 2);
      if (!list.length) return;
      el.innerHTML = `<span>Bài mẫu của bạn khác</span><div>${list.map((x) => sampleHtml(x)).join("")}</div>`;
      el.hidden = false;
    });
  });
}

const stars = (n) => "★".repeat(Math.max(0, Math.min(5, n)));
const sampleHtml = (x, withQuestion = false) => `
  <div class="sample">
    ${withQuestion && x.question ? `<small>${esc(PARTNER.name)} hỏi: “${esc(x.question)}”</small>` : ""}
    <p>${esc(x.text)} <button class="say" data-say="${esc(x.text)}">🔊</button></p>
    <small>— ${esc(x.name)} <span class="stars">${stars(x.score)}</span></small>
  </div>`;

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-say]");
  if (!b || b.classList.contains("busy")) return;
  b.classList.add("busy");
  speak(b.dataset.say, document.createElement("p"), "examiner").finally(() => b.classList.remove("busy"));
});

$("#stage").addEventListener("click", (e) => {
  const sub = e.target.closest(".subtitle.sub-off");
  if (sub) sub.classList.toggle("revealed");
});

/* =========================================================================
   Home
   ========================================================================= */
/* ---------- Ảnh thật (Wikimedia Commons), emoji thay thế khi chưa có ảnh / ảnh lỗi ---------- */
const credit = (p) => `Ảnh: ${p.by} · ${p.lic} · Wikimedia Commons`;
const photoImg = (p, width, alt = "") =>
  p ? `<img src="${esc(photoSrc(p, width))}" alt="${esc(alt)}" title="${esc(credit(p))}" loading="lazy" decoding="async" data-fb>` : "";
const ph = (p, emoji, width, alt, cls) =>
  `<span class="ph ${cls}${p ? "" : " noimg"}">${photoImg(p, width, alt)}<span class="e">${emoji}</span></span>`;

function picHtml(p, it) {
  return `<figure class="pic">${ph(p, it.emoji, 500, it.label, "pic-ph")}<figcaption>${esc(it.label)}</figcaption>${
    p ? `<a class="credit" href="${esc(p.page)}" target="_blank" rel="noopener" title="${esc(credit(p))}">📷 ${esc(p.by)} · ${esc(p.lic)}</a>` : ""
  }</figure>`;
}
document.addEventListener(
  "error",
  (e) => {
    const img = e.target;
    if (img?.tagName === "IMG" && img.hasAttribute("data-fb")) img.closest(".ph")?.classList.add("noimg");
  },
  true,
);

function renderCredits() {
  const rows = [
    ...PART1_TOPICS.map((t) => [`Part 1 · ${t.name}`, PHOTOS[`p1/${t.id}`]]),
    ...PART2_SETS.flatMap((s) => s.items.map((it, i) => [`Part 2 · ${s.name} · ${it.label}`, PHOTOS[`${s.id}/${i}`]])),
  ].filter(([, p]) => p);
  $("#photoCredits").innerHTML = `<ul>${rows
    .map(([label, p]) => `<li><a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(label)}</a> — ${esc(p.by)}, ${esc(p.lic)}</li>`)
    .join("")}</ul>`;
}

function renderHome() {
  $("#topicGrid").innerHTML = PART1_TOPICS.map(
    (t) => `<button class="topic" data-topic="${t.id}">${ph(PHOTOS[`p1/${t.id}`], t.icon, 330, "", "t-photo")}<b><span class="t-ico">${t.icon}</span> ${esc(t.name)}</b><span>${esc(t.vi)} · ${t.questions.length + 1} câu, dễ → khó</span></button>`,
  ).join("");
  $("#setGrid").innerHTML = PART2_SETS.map(
    (s) =>
      `<button class="topic" data-set="${s.id}"><span class="t-strip">${s.items
        .map((it, i) => ph(PHOTOS[`${s.id}/${i}`], it.emoji, 120, "", "strip-ph"))
        .join("")}</span><b>${esc(s.name)}</b><span>${esc(s.vi)}</span></button>`,
  ).join("");
  renderCredits();
  $("#criteriaInfo").innerHTML = `<div class="crit-info">${CRITERIA.map(
    (c) => `<div><b>${esc(c.vi)} <span class="muted">(${esc(c.en)})</span></b>${[5, 3, 1].map((k) => `<p><b style="display:inline">${k}:</b> ${esc(c.bands[k])}</p>`).join("")}</div>`,
  ).join("")}</div><p class="small-note">Band 4 và 2: có đặc điểm của cả band trên và dưới. Band 0: dưới band 1.</p>`;

  const warn = [];
  if (IN_APP)
    warn.push(
      `📵 Bạn đang mở trang bên trong <b>${esc(IN_APP)}</b> – ở đây micro thường bị chặn. Bấm <b>⋯</b> hoặc <b>⋮</b> ở góc trên → <b>Mở bằng trình duyệt</b> (${BROWSER_APP}). Hoặc chép link rồi dán vào ${BROWSER_APP}:` +
        `<span class="copy-row"><input id="pageLink" readonly value="${esc(location.href.split("#")[0])}" /><button type="button" class="ghost small" id="copyLinkBtn">📋 Chép link</button></span>`,
    );
  if (!window.isSecureContext) warn.push("Micro chỉ hoạt động khi mở trang bằng <b>http://localhost</b> hoặc <b>https://</b>.");
  if (!SR && !IN_APP)
    warn.push(
      IS_IOS
        ? "Trình duyệt này không chuyển giọng nói thành chữ. Trên iPhone/iPad hãy mở trang bằng <b>Safari</b> (iOS 14.5 trở lên) và bật <b>Siri</b>."
        : "Trình duyệt này không chuyển giọng nói thành chữ. Hãy dùng <b>Google Chrome</b> hoặc <b>Microsoft Edge</b> (vẫn ghi âm được nhưng bạn sẽ phải gõ lại câu trả lời).",
    );
  if (!synth) warn.push("Trình duyệt này không đọc được câu hỏi thành tiếng – câu hỏi vẫn hiện chữ.");
  $("#browserWarn").innerHTML = warn.join("<br>");
  $("#browserWarn").hidden = !warn.length;
  $("#copyLinkBtn")?.addEventListener("click", async () => {
    const input = $("#pageLink");
    input.select();
    let ok = false;
    try {
      await navigator.clipboard.writeText(input.value);
      ok = true;
    } catch {
      try {
        ok = document.execCommand("copy");
      } catch {}
    }
    $("#copyLinkBtn").textContent = ok ? "✅ Đã chép" : "Giữ ngón tay vào ô để chép";
  });
  renderHistory();
}

function saveHistory(s, g) {
  const total = CRITERIA.reduce((sum, c) => sum + (g[c.key]?.score ?? 0), 0);
  const hist = store.get("ket.history", []);
  hist.unshift({ at: Date.now(), part: s.part, title: s.title, total, cefr: g.cefr_estimate });
  store.set("ket.history", hist.slice(0, 30));
}

function renderHistory() {
  const hist = store.get("ket.history", []);
  $("#historyBox").hidden = !hist.length;
  $("#historyList").innerHTML = hist
    .slice(0, 10)
    .map((h) => {
      const d = new Date(h.at);
      const when = `${d.toLocaleDateString("vi-VN")} ${d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
      return `<li><span>${esc(when)} · Part ${h.part} · ${esc(h.title)}</span><b>${h.total}/20 · ${esc(h.cefr || "")}</b></li>`;
    })
    .join("");
}

/* ---------- Tên học sinh ---------- */
const studentName = () => cleanStudentName($("#studentName").value);
$("#studentName").addEventListener("input", () => {
  $("#studentBox").classList.remove("need");
  $("#studentHint").textContent = "Điểm được lưu theo tên này – mỗi lần luyện hãy nhập đúng một tên.";
  store.set("ket.student", studentName());
});
$("#studentName").addEventListener("change", () => community && renderCommunity());

/* ---------- Vinh danh & bài mẫu ---------- */
let community = null;
let communityAt = 0;
async function loadCommunity(force = false) {
  if (!force && community && Date.now() - communityAt < 60_000) {
    renderCommunity();
    return community;
  }
  try {
    community = await api("/api/community");
    communityAt = Date.now();
  } catch {
    return community; // chưa có mã truy cập / mất mạng: giữ dữ liệu cũ
  }
  renderCommunity();
  return community;
}

const MEDALS = ["🥇", "🥈", "🥉"];
function renderCommunity() {
  const c = community;
  const box = $("#community");
  if (!c) return;
  box.hidden = false;
  const me = normText(studentName());
  $("#honorSub").textContent = c.tests
    ? `Điểm cao nhất của mỗi bạn (thang 20) · ${c.students} bạn, ${c.tests} bài đã chấm.`
    : "Chưa có bài nào được chấm. Làm bài đầu tiên để lên bảng vinh danh!";
  $("#honorCols").innerHTML = [1, 2]
    .map((part) => {
      const rows = c.honor?.[part] || [];
      const body = rows.length
        ? `<ol class="honor-list">${rows
            .map(
              (h, i) => `<li class="${normText(h.name) === me ? "me" : ""}">
                <span class="rank">${MEDALS[i] || i + 1}</span>
                <span class="who"><b>${esc(h.name)}</b><small>${esc(h.topic || "")} · ${h.tests} bài</small></span>
                <span class="pts">${h.total}/20</span></li>`,
            )
            .join("")}</ol>`
        : `<p class="empty-note">Chưa có ai – hãy là người đầu tiên!</p>`;
      return `<div><h4>${part === 1 ? "Part 1 · Interview" : "Part 2 · Discussion"}</h4>${body}</div>`;
    })
    .join("");

  // Chọn chủ đề cho bài mẫu: giữ lựa chọn cũ, nếu chưa có thì chọn chủ đề đầu tiên đã có bài mẫu.
  const sel = $("#sampleTopic");
  const has = (part, id) => Object.keys(c.samples || {}).some((k) => k.startsWith(`${part}|${id}|`));
  const opt = (part, t) => `<option value="${part}|${t.id}">${esc(t.name)}${has(part, t.id) ? " ✓" : ""}</option>`;
  const prevValue = sel.value || store.get("ket.sampleTopic", "");
  sel.innerHTML = `<optgroup label="Part 1 · Interview">${PART1_TOPICS.map((t) => opt(1, t)).join("")}</optgroup>
    <optgroup label="Part 2 · Discussion">${PART2_SETS.map((t) => opt(2, t)).join("")}</optgroup>`;
  const all = [...PART1_TOPICS.map((t) => `1|${t.id}`), ...PART2_SETS.map((t) => `2|${t.id}`)];
  sel.value = all.includes(prevValue) ? prevValue : all.find((v) => has(...v.split("|"))) || all[0];
  renderSamples();
}

function renderSamples() {
  const c = community;
  const [partStr, id] = $("#sampleTopic").value.split("|");
  const part = Number(partStr);
  const groups =
    part === 1
      ? (() => {
          const t = PART1_TOPICS.find((x) => x.id === id);
          return t ? [...t.questions, t.tell].map((q) => ({ title: q, key: sampleKey(1, id, q) })) : [];
        })()
      : [
          { title: `Câu hay để hỏi ${PARTNER.name} về các bức tranh`, key: sampleKey(2, id, "question") },
          { title: `Câu trả lời hay khi ${PARTNER.name} hỏi`, key: sampleKey(2, id, "answer"), withQuestion: true },
        ];
  const html = groups
    .map((g) => {
      const list = c?.samples?.[g.key] || [];
      return list.length ? `<div class="sample-q"><b>${esc(g.title)}</b>${list.map((x) => sampleHtml(x, g.withQuestion)).join("")}</div>` : "";
    })
    .join("");
  $("#sampleList").innerHTML = html || `<p class="empty-note">Chủ đề này chưa có bài mẫu. Ai trả lời được 4–5 điểm sẽ có tên ở đây!</p>`;
}
$("#sampleTopic").addEventListener("change", () => {
  store.set("ket.sampleTopic", $("#sampleTopic").value);
  renderSamples();
});

document.querySelectorAll(".tab").forEach((tab) =>
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
    $("#tab-p1").hidden = tab.dataset.tab !== "p1";
    $("#tab-p2").hidden = tab.dataset.tab !== "p2";
  }),
);

function fatal(err) {
  console.error(err);
  alert("Có lỗi: " + (err?.message || err));
  goHome();
}

function canStart() {
  if (health?.needsCode && !settings.code) {
    openSettings();
    return false;
  }
  return true;
}

/* ---------- Hỏi tên trước mỗi bài (máy dùng chung: bạn sau sửa lại tên cho đúng) ---------- */
const cleanName = (v) => cleanStudentName(v); // "nguyễn  minh anh" -> "Nguyễn Minh Anh"
const NAME_HINT = "Điểm và câu trả lời hay sẽ được lưu theo tên này. Mỗi lần luyện hãy nhập đúng một tên (có dấu).";
function askName(title) {
  const dlg = $("#nameDlg");
  const form = $("form", dlg);
  const input = $("#nameDlgInput");
  form.classList.remove("need");
  $("#nameDlgHint").textContent = NAME_HINT;
  $("#nameDlgTopic").textContent = title;
  input.value = studentName() || store.get("ket.student", "");
  dlg.returnValue = "";
  return new Promise((resolve) => {
    dlg.addEventListener("close", () => resolve(dlg.returnValue === "start" ? cleanName(input.value) : null), { once: true });
    dlg.showModal();
    input.focus();
    input.select();
  });
}
$("#nameDlgStart").addEventListener("click", (e) => {
  if (cleanName($("#nameDlgInput").value)) return;
  e.preventDefault();
  $(".name-form").classList.add("need");
  $("#nameDlgHint").textContent = "Hãy nhập tên của bạn trước khi làm bài.";
  $("#nameDlgInput").focus();
});
$("#nameDlgInput").addEventListener("input", () => {
  $(".name-form").classList.remove("need");
  $("#nameDlgHint").textContent = NAME_HINT;
});
$("#nameDlgCancel").addEventListener("click", () => $("#nameDlg").close("cancel"));

async function startTest(part, item) {
  if (!item || !canStart()) return;
  // Tải trước ảnh lớn của 5 tranh trong lúc học sinh nhập tên.
  if (part === 2) item.items.forEach((_, i) => PHOTOS[`${item.id}/${i}`] && (new Image().src = photoSrc(PHOTOS[`${item.id}/${i}`], 500)));
  const name = await askName(`${part === 1 ? "Part 1" : "Part 2"} · ${item.name}`);
  if (!name) return;
  $("#studentName").value = name;
  $("#studentBox").classList.remove("need");
  store.set("ket.student", name);
  if (community) renderCommunity();
  (part === 1 ? runPart1(item) : runPart2(item)).catch(fatal);
}

$("#topicGrid").addEventListener("click", (e) => {
  const b = e.target.closest("[data-topic]");
  if (b) startTest(1, PART1_TOPICS.find((t) => t.id === b.dataset.topic));
});
$("#setGrid").addEventListener("click", (e) => {
  const b = e.target.closest("[data-set]");
  if (b) startTest(2, PART2_SETS.find((s) => s.id === b.dataset.set));
});

/* =========================================================================
   Settings
   ========================================================================= */
const voiceLabel = (v) =>
  v.name
    .replace(/^Microsoft\s+/, "")
    .replace(/\s+-\s+English.*$/, "")
    .replace(/\s*Online\s*\(Natural\)/, " ✨") + ` · ${v.lang}`;

// Bản web tĩnh: chỉ giám khảo có giọng AI (thu sẵn), và chỉ các giọng trong STATIC_VOICES.
const neuralListed = (role) => (STATIC ? role === "examiner" : !!health?.tts && health.tts.state !== "off");
const listedNeural = () => (STATIC ? NEURAL_VOICES.filter((v) => STATIC_VOICES[v.id]) : NEURAL_VOICES);

function fillVoiceSelect(sel, role, current, accent) {
  const female = femaleVoices();
  const male = englishVoices().filter((v) => MALE_RE.test(v.name));
  const opts = (list) => list.map((v) => `<option value="${esc(v.voiceURI)}">${esc(voiceLabel(v))}</option>`).join("");
  let auto;
  if (neuralListed(role)) auto = `${neuralName(defaultNeuralVoice(role, accent))} – giọng AI tự nhiên`;
  else auto = autoVoice(role) ? `giọng nữ ${voiceLabel(autoVoice(role))}` : "giọng nữ";
  sel.innerHTML =
    `<option value="">Tự động (${esc(auto)})</option>` +
    (neuralListed(role)
      ? `<optgroup label="✨ Giọng AI tự nhiên">${listedNeural().map((v) => `<option value="k:${v.id}">${esc(v.name)} · ${esc(v.note)}</option>`).join("")}</optgroup>`
      : "") +
    (female.length ? `<optgroup label="Giọng nữ của trình duyệt">${opts(female)}</optgroup>` : "") +
    (male.length ? `<optgroup label="Giọng nam của trình duyệt">${opts(male)}</optgroup>` : "");
  const neuralIds = listedNeural().map((v) => "k:" + v.id);
  sel.value = current && neuralIds.includes(current) && neuralListed(role) ? current : voiceById(current) ? voiceById(current).voiceURI : "";
}

function staticVoiceTip() {
  const natural = femaleVoices().some((v) => /Natural/i.test(v.name));
  return (
    "✨ Lời giám khảo đã được thu sẵn bằng giọng AI tự nhiên (Emma: mọi tốc độ; Heart: tốc độ 0.9). " +
    `${PARTNER.name} nói tự do nên dùng giọng của trình duyệt` +
    (natural ? " (✨ = giọng tự nhiên, nên chọn)." : ": mở trang bằng Microsoft Edge để Alex có giọng tự nhiên hơn.")
  );
}

function voiceTipText() {
  if (STATIC) return staticVoiceTip();
  const st = health?.tts?.state;
  if (st === "ready") return "✨ Giọng AI tự nhiên do máy chủ tạo, nghe giống nhau trên mọi trình duyệt. Câu mới cần khoảng 1–2 giây để tạo lần đầu, sau đó được lưu lại.";
  if (st === "downloading")
    return `⏳ Máy chủ đang tải giọng AI tự nhiên (lần đầu, khoảng 330 MB): ${health.tts.progress ?? 0}%. Trong lúc chờ, web dùng giọng của trình duyệt.`;
  if (st === "loading" || st === "idle") return "⏳ Giọng AI tự nhiên đang khởi động trên máy chủ… Trong lúc chờ, web dùng giọng của trình duyệt.";
  if (st === "error") return "⚠️ Máy chủ chưa chạy được giọng AI tự nhiên, web đang dùng giọng của trình duyệt. Xem log trên máy chủ.";
  if (!synth) return "Trình duyệt này không có chức năng đọc.";
  return femaleVoices().some((v) => /Natural/i.test(v.name))
    ? "✨ = giọng tự nhiên của trình duyệt, nghe nhẹ nhàng và rõ nhất."
    : `💡 Trình duyệt này có ${femaleVoices().length} giọng nữ tiếng Anh. Mở trang bằng Microsoft Edge để có giọng nữ tự nhiên hơn.`;
}

function fillVoiceSettings(examiner, partner) {
  refreshVoices();
  const accent = $("#setAccent").value || settings.accent;
  fillVoiceSelect($("#setVoiceExaminer"), "examiner", examiner, accent);
  fillVoiceSelect($("#setVoicePartner"), "partner", partner, accent);
  $("#voiceTip").textContent = voiceTipText();
}
const refillVoiceSettings = () => {
  if ($("#settingsDlg").open) fillVoiceSettings($("#setVoiceExaminer").value, $("#setVoicePartner").value);
};

function openSettings() {
  $("#setRate").value = String(settings.rate);
  $("#setAccent").value = settings.accent;
  $("#setSubs").checked = !!settings.subtitles;
  $("#setXmas").checked = settings.xmas !== false;
  $("#setCode").value = settings.code || "";
  $("#codeRow").hidden = !health?.needsCode;
  fillVoiceSettings(settings.voices?.examiner, settings.voices?.partner);
  $("#setMic").value = settings.mic || "auto";
  $("#micTest").hidden = true;
  updateMicTip();
  $("#settingsDlg").returnValue = "";
  $("#settingsDlg").showModal();
}
$("#settingsBtn").addEventListener("click", openSettings);

/* ---- Micro: chế độ + thử micro ---- */
function updateMicTip() {
  const mode = $("#setMic").value;
  $("#micTip").textContent = !SR
    ? "Trình duyệt này không nhận dạng giọng nói: web chỉ ghi âm, bạn nghe lại rồi gõ câu trả lời."
    : (recordAudio(mode)
        ? "Máy này sẽ ghi âm + nhận dạng: nghe lại được giọng mình. "
        : "Máy này sẽ chỉ nhận dạng giọng nói: không nghe lại được bản ghi, điểm vẫn chấm bình thường. ") +
      "Nhiều điện thoại không cho làm cả hai cùng lúc (máy có micro nhưng không ra chữ) – khi đó chọn “Chỉ nhận dạng giọng nói”. Bấm 🎤 Thử micro để kiểm tra.";
}
$("#setMic").addEventListener("change", updateMicTip);

let micTest = null;
function endMicTest(cancel) {
  if (!micTest) return;
  const t = micTest;
  micTest = null;
  $("#micTestBtn").textContent = "🎤 Thử micro";
  $("#micLevel").style.width = "0";
  if (cancel) {
    t.rec.cancel();
    t.rec.release();
    return;
  }
  return t.rec.stop().then((r) => {
    t.rec.release();
    if (!r) return;
    const out = $("#micTestText");
    const au = $("#micTestAudio");
    if (r.audioUrl) {
      au.src = r.audioUrl;
      au.hidden = false;
    }
    if (r.transcript) out.textContent = `✅ Máy nghe được: “${r.transcript}”`;
    else if (r.conflict) {
      $("#setMic").value = "text";
      updateMicTip();
      out.textContent = "⚠️ Micro có thu tiếng nhưng phần nhận dạng không nghe được. Đã chọn “Chỉ nhận dạng giọng nói” – bấm 🎤 Thử micro lại, rồi bấm Lưu.";
    } else out.textContent = srNoteText(r);
  });
}

$("#micTestBtn").addEventListener("click", async () => {
  if (micTest) return endMicTest(false);
  recorder.release(); // nhả micro của bài đang làm (nếu có)
  const audio = recordAudio($("#setMic").value);
  const out = $("#micTestText");
  const au = $("#micTestAudio");
  if (au.src) URL.revokeObjectURL(au.src);
  au.removeAttribute("src");
  au.hidden = true;
  $("#micTest").hidden = false;
  $("#micLevelBox").hidden = !audio;
  out.textContent = "🔴 Đang nghe… hãy nói: “Hello, my name is … I'm … years old.”";
  $("#micTestBtn").textContent = "⏹ Dừng";
  const rec = new Recorder();
  micTest = { rec };
  try {
    await rec.start({
      maxSec: 8,
      audio,
      onText: (t) => micTest?.rec === rec && (out.textContent = "🔴 " + (t || "Đang nghe…")),
      onLevel: (rms) => ($("#micLevel").style.width = Math.min(100, Math.round(rms * 700)) + "%"),
      onLimit: () => micTest?.rec === rec && endMicTest(false),
      onFatal: () => setTimeout(() => micTest?.rec === rec && endMicTest(false), 50),
    });
    // Bấm Dừng / đóng Cài đặt trong lúc máy còn đang hỏi quyền micro
    if (micTest?.rec !== rec) {
      rec.cancel();
      rec.release();
    }
  } catch (err) {
    if (micTest?.rec === rec) micTest = null;
    $("#micTestBtn").textContent = "🎤 Thử micro";
    $("#micLevelBox").hidden = true;
    out.textContent = micErrorText(err);
  }
});

// Danh sách giọng của Chrome tải chậm; đổi accent thì giọng "Tự động" cũng đổi.
synth?.addEventListener?.("voiceschanged", refillVoiceSettings);
$("#setAccent").addEventListener("change", refillVoiceSettings);

let previewing = false;
$("#settingsDlg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-preview]");
  if (!b) return;
  const role = b.dataset.preview;
  const value = (role === "examiner" ? $("#setVoiceExaminer") : $("#setVoicePartner")).value;
  const choice = voiceChoice(role, value, $("#setAccent").value, $("#setVoiceExaminer").value);
  const text = PREVIEW_TEXT[role] || PREVIEW_TEXT.examiner;
  previewing = true;
  b.classList.add("busy");
  speakWith(text, document.createElement("p"), choice, role, Number($("#setRate").value) || 0.9).finally(() =>
    b.classList.remove("busy"),
  );
});

$("#settingsDlg").addEventListener("close", () => {
  if (previewing) {
    stopSpeaking();
    previewing = false;
  }
  endMicTest(true);
  if ($("#settingsDlg").returnValue !== "save") return;
  settings.mic = $("#setMic").value;
  settings.rate = Number($("#setRate").value);
  settings.accent = $("#setAccent").value;
  settings.subtitles = $("#setSubs").checked;
  settings.xmas = $("#setXmas").checked;
  settings.code = $("#setCode").value.trim();
  settings.voices = { examiner: $("#setVoiceExaminer").value, partner: $("#setVoicePartner").value };
  saveSettings();
  applyXmas();
  if (STATIC && health?.needsCode) {
    // Kiểm tra mã ngay để học sinh không làm xong bài mới biết nhập sai.
    api("/api/health")
      .then((h) => {
        Object.assign(health, h);
        if (h.codeOk === false) {
          alert("Mã truy cập chưa đúng. Hỏi thầy/cô mã đúng rồi nhập lại nhé.");
          openSettings();
        } else if (!community && !$("#home").hidden) loadCommunity();
      })
      .catch(() => {});
    return;
  }
  if (!community && !$("#home").hidden) loadCommunity();
});

/* =========================================================================
   Init
   ========================================================================= */
// Khi giọng AI đang tải/khởi động trên server: hỏi lại trạng thái cho tới khi xong.
let ttsWatch = null;
function watchTTS() {
  if (ttsWatch) return;
  const started = Date.now();
  ttsWatch = setInterval(async () => {
    try {
      const h = await api("/api/health");
      if (health) health.tts = h.tts;
      refillVoiceSettings();
      if (!["idle", "loading", "downloading"].includes(h.tts?.state) || Date.now() - started > 15 * 60000) {
        clearInterval(ttsWatch);
        ttsWatch = null;
      }
    } catch {}
  }, 3000);
}

// Hiệu ứng Giáng sinh: tuyết rơi + người tuyết (tắt được trong Cài đặt).
const snow = createSnow();
function applyXmas() {
  const on = settings.xmas !== false;
  document.body.classList.toggle("xmas", on);
  snow.set(on);
}

async function init() {
  applyXmas();
  $("#studentName").value = store.get("ket.student", "");
  renderHome();
  setDock("idle", "");
  const badge = $("#aiBadge");
  try {
    health = await api("/api/health");
    if (health.mock) {
      badge.textContent = "Chế độ demo";
      badge.className = "ai-badge demo";
      badge.title = "Chưa gọi AI thật – chạy npm start với API key để chấm thật";
    } else {
      badge.textContent = `Chấm bởi ${shortModel(health.graderModel)}`;
      badge.className = "ai-badge";
    }
    if (["idle", "loading", "downloading"].includes(health.tts?.state)) watchTTS();
    if (health.needsCode && (!settings.code || health.codeOk === false)) openSettings();
    else loadCommunity();
  } catch {
    if (STATIC) health = { static: true, needsCode: true, tts: { state: "ready" }, results: { sheet: true } };
    badge.textContent = "Mất kết nối server";
    badge.className = "ai-badge err";
  }
}
init();
