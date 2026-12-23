import { VOICES, LINES, mixCss } from "./themes.js";
import { createSky } from "./sky.js";
import { Voice, wav } from "./voice.js";

const $ = (id) => document.getElementById(id);
const $$ = (q) => [...document.querySelectorAll(q)];
const N = VOICES.length;
const mod = (n) => ((n % N) + N) % N;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const small = matchMedia("(max-width: 760px), (max-aspect-ratio: 1/1)");

const hero = $("hero"), stage = $("stage"), speech = $("speech"), mirror = $("mirror"), text = $("text"), play = $("play"), status = $("status");
const names = $$(".name").map((n) => [...n.children]);
const whos = $$(".who");
const radios = $$(".voices button");

/* ── 사용 횟수: 정해 둔 이름만 한 번씩 센다. 입력한 문장은 넣지 않는다 ── */

const counted = new Set();
function count(name) {
  if (counted.has(name) || !window.goatcounter?.count) return;
  counted.add(name);
  window.goatcounter.count({ path: name, title: name, event: true });
}
const OUT = {
  "https://github.com/heavyrain39/PulipTTS": "GitHub 이동",
  "https://github.com/heavyrain39/PulipTTS/releases": "모델 내려받기",
  "https://www.threads.com/@yakshawan": "Threads 이동",
};
$$('a[target="_blank"]').forEach((a) => a.addEventListener("click", () => OUT[a.href] && count(OUT[a.href])));

/* ── 대사 ─────────────────────────────────── */

let spans = [];
function render(enter) {
  mirror.textContent = "";
  spans = [...text.value].map((c, n) => {
    const s = document.createElement("span");
    s.textContent = c; s.style.setProperty("--n", n);
    return s;
  });
  mirror.append(...spans);
  if (text.value) mirror.append(document.createElement("u"));
  mirror.classList.toggle("enter", !!enter);
  fit();
}

// 정해진 높이에 들어가는 가장 큰 글자를 찾고, 줄 길이가 고르게 되도록 폭을 줄인다.
function fit() {
  const phone = small.matches;
  const maxW = Math.min(innerWidth - (phone ? 40 : 120), 940);
  const maxH = innerHeight * (phone ? 0.2 : 0.175);
  const hi = phone ? clamp(innerWidth * 0.045, 25, 36) : Math.min(38, innerHeight * 0.044, innerWidth * 0.03);
  let size = hi;
  speech.style.width = `${maxW}px`;
  for (; size > 14; size -= 1) {
    speech.style.fontSize = `${size}px`;
    if (mirror.offsetHeight <= maxH) break;
  }
  const h = mirror.offsetHeight;
  let lo = maxW * 0.4, up = maxW;
  if (h > size * 2) {
    while (up - lo > 4) {
      const w = (lo + up) / 2;
      speech.style.width = `${w}px`;
      if (mirror.offsetHeight <= h) up = w; else lo = w;
    }
    speech.style.width = `${Math.ceil(up) + 2}px`;
  }
}

function say(value) { text.value = value; render(true); markLine(); }

/* ── 목소리 ───────────────────────────────── */

let voice = 0;     // 고른 목소리
let target = 0;    // 스프링 목표. 끝없이 이어지도록 나머지를 취하지 않는다
let pos = 0, vel = 0;

const player = new Voice({
  progress: (v) => play.style.setProperty("--p", v),
  ready: () => { play.style.setProperty("--p", 1); status.textContent = ""; },
  state(s) {
    play.dataset.state = s;
    play.setAttribute("aria-label", s === "off" ? "듣기" : "멈추기");
    mirror.classList.toggle("live", s === "on");
    if (s === "off") spans.forEach((x) => x.classList.remove("on"));
    else mirror.classList.remove("enter");
  },
  error(kind) {
    status.textContent = kind === "load"
      ? "모델을 불러오지 못했습니다. 인터넷 연결을 확인하고 재생을 다시 눌러 주세요."
      : "이 문장은 읽지 못했습니다. 문장을 조금 바꿔서 다시 눌러 주세요.";
    failed = kind === "load";
  },
});
let failed = false;

const opts = () => ({ voice, speed: +$("speed").value, pitch: +$("pitch").value, range: +$("range").value, pause: +$("pause").value });

function speak() {
  if (!text.value.trim()) return text.focus();
  status.textContent = "";
  if (failed) { failed = false; play.style.setProperty("--p", 0); player.boot(); }
  text.blur();
  player.speak(text.value, opts());
  count("재생");
  if (![...LINES, ...VOICES.map((v) => v.hello)].includes(text.value)) count("직접 쓴 문장 재생");
}

function turn(i, dir) {
  let step = mod(i - voice);
  if (dir ? dir < 0 : step > N / 2) step -= N;
  target += step;
  voice = i;
  radios.forEach((r, k) => { r.setAttribute("aria-checked", k === i); r.tabIndex = k === i ? 0 : -1; });
}

function choose(i, dir) {
  i = mod(i);
  if (i === voice) return;
  const untouched = !text.value.trim() || VOICES.some((v) => v.hello === text.value);
  turn(i, dir);
  if (untouched) say(VOICES[i].hello);
  speak();
}

radios.forEach((r, i) => r.addEventListener("click", () => (i === voice ? speak() : choose(i))));
play.addEventListener("click", () => (play.dataset.state === "off" ? speak() : player.stop()));

text.addEventListener("input", () => { if (play.dataset.state !== "off") player.stop(); render(); markLine(); });
text.addEventListener("focus", () => { if ([...LINES, ...VOICES.map((v) => v.hello)].includes(text.value)) text.select(); });
text.addEventListener("scroll", () => (text.scrollTop = 0));

addEventListener("keydown", (e) => {
  if (e.target === text) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); speak(); }
    if (e.key === "Escape") text.blur();
    return;
  }
  if (e.key === "Escape") return openPanel(null);
  if (e.target.type === "range" || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    choose(voice + (e.key === "ArrowRight" ? 1 : -1), e.key === "ArrowRight" ? 1 : -1);
    if (e.target.closest?.(".voices")) radios[voice].focus();
  }
});

/* ── 드래그: 끄는 만큼 인물과 하늘이 함께 섞인다 ── */

let drag = null;
stage.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  if (panel) openPanel(null);
  drag = { x: e.clientX, from: pos, moved: 0, last: e.clientX, t: performance.now(), v: 0 };
  stage.setPointerCapture(e.pointerId); stage.classList.add("drag");
});
stage.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const now = performance.now();
  drag.v = (e.clientX - drag.last) / Math.max(1, now - drag.t);
  drag.last = e.clientX; drag.t = now;
  drag.moved = e.clientX - drag.x;
  pos = drag.from - clamp(drag.moved / (innerWidth * 0.62), -1, 1); vel = 0;
});
const drop = (e) => {
  if (!drag) return;
  const { moved, v } = drag; drag = null; stage.classList.remove("drag");
  if (e.type === "pointercancel") return;
  if (Math.abs(moved) < 6) return speak();
  if (Math.abs(moved) > innerWidth * 0.16 || Math.abs(v) > 0.5) {
    const dir = moved < 0 ? 1 : -1;
    choose(voice + dir, dir);
  }
};
stage.addEventListener("pointerup", drop);
stage.addEventListener("pointercancel", drop);

/* ── 예문과 조절 ──────────────────────────── */

let panel = null;
const lineBox = $("panel-lines");
LINES.forEach((l, n) => {
  const b = document.createElement("button");
  b.type = "button"; b.style.setProperty("--n", n);
  const s = document.createElement("span"); s.textContent = l; b.append(s);
  b.addEventListener("click", () => { say(l); if (small.matches) openPanel(null); speak(); });
  lineBox.append(b);
});
function markLine() {
  let any = false;
  [...lineBox.children].forEach((b, n) => { const on = LINES[n] === text.value; any ||= on; b.setAttribute("aria-current", on); });
  lineBox.toggleAttribute("data-picked", any);
}
function openPanel(name) {
  panel = panel === name ? null : name;
  hero.dataset.panel = panel || "";
  for (const k of ["lines", "tune"]) {
    $(`panel-${k}`).hidden = panel !== k;
    $(`open-${k}`).setAttribute("aria-expanded", panel === k);
  }
}
$("open-lines").addEventListener("click", () => openPanel("lines"));
$("open-tune").addEventListener("click", () => openPanel("tune"));

const format = {
  speed: (v) => `${v.toFixed(2)}배`,
  pitch: (v) => `${v > 0 ? "+" : ""}${v}`,
  range: (v) => `${v.toFixed(2)}배`,
  pause: (v) => `${v.toFixed(2)}초`,
};
$$("#panel-tune label").forEach((l, n) => {
  const input = l.querySelector("input"), out = l.querySelector("output");
  const show = () => {
    out.textContent = format[input.id](+input.value);
    input.style.setProperty("--v", `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
  };
  l.style.setProperty("--n", n);
  input.addEventListener("input", show);
  input.addEventListener("change", speak);
  show();
});

// 제목을 누르면 처음 들어온 상태로 돌아간다. 소리는 내지 않는다.
$("home").addEventListener("click", (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return; // 새 탭으로 열기는 그대로 둔다
  e.preventDefault();
  player.stop();
  if (panel) openPanel(null);
  $$("#panel-tune input").forEach((r) => { r.value = r.defaultValue; r.dispatchEvent(new Event("input")); });
  if (voice) turn(0);
  say(VOICES[0].hello);
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  scrollTo({ top: 0 });
});

$("save").addEventListener("click", async () => {
  if (!text.value.trim()) return text.focus();
  const key = VOICES[voice].key;
  const pcm = await player.speak(text.value, opts(), true);
  if (!pcm) return;
  count("음성 저장");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(wav(pcm)); a.download = `${key}.wav`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});

$("copy").addEventListener("click", async (e) => {
  await navigator.clipboard.writeText($("code").textContent);
  count("코드 복사");
  e.target.textContent = "복사했습니다";
  setTimeout(() => (e.target.textContent = "코드 복사"), 1600);
});

/* ── 한 프레임: 위치 하나가 인물, 글자, 하늘, 색을 모두 정한다 ── */

const sky = createSky($("sky"));
const root = document.documentElement.style;
const themeMeta = document.querySelector('meta[name="theme-color"]');
const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5;
});

let last = performance.now(), aside = 0, glow = 0, painted = NaN;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!drag) {
    vel += ((target - pos) * 62 - vel * 15.2) * dt;
    pos += vel * dt;
    if (Math.abs(target - pos) < 0.0004 && Math.abs(vel) < 0.002) { pos = target; vel = 0; }
  }
  mouse.sx += (mouse.x - mouse.sx) * 0.06; mouse.sy += (mouse.y - mouse.sy) * 0.06;
  aside += ((panel ? 1 : 0) - aside) * (1 - Math.exp(-dt * 7));
  const amp = player.meterLevel(); // 이름 글자의 굵기에만 쓴다
  // 배경은 소리 크기를 따라가지 않는다. 재생하는 동안 천천히 밝아져 머물고, 합성을 기다릴 때는 그대로 둔다.
  const state = play.dataset.state;
  if (state !== "wait") glow += ((state === "on" ? 0.55 : 0) - glow) * (1 - Math.exp(-dt * 2.2));
  const W = innerWidth, H = innerHeight, phone = small.matches;
  const shift = phone ? 0 : -0.2 * W * aside;
  const still = calm.matches;

  for (let i = 0; i < N; i++) {
    let d = mod(i - pos); if (d > N / 2) d -= N;
    const m = Math.abs(d), seen = m < 1.02;
    whos[i].style.visibility = seen ? "" : "hidden";
    if (seen) {
      const x = still ? 0 : d * Math.max(W * 0.72, 420);
      whos[i].style.transform = `translate3d(${x + shift - mouse.sx * 16}px, ${mouse.sy * -8}px, 0) scale(${1 - m * 0.1})`;
      whos[i].style.opacity = clamp(2.1 - m * 2.1) * (phone ? 1 - aside * 0.86 : 1);
    }
    const w = clamp(VOICES[i].weight * (1 - m * 0.7) + amp * 260, 100, 900);
    names[i].forEach((g, k) => {
      const on = m < 0.98; g.style.visibility = on ? "" : "hidden";
      if (!on) return;
      const side = k ? 1 : -1;
      const gap = phone ? W * 0.255 : Math.min(W * 0.335, H * 0.66);
      const lag = d * (side * Math.sign(d) > 0 ? 1.7 : 1.15) * W;
      g.style.transform = `translate3d(${side * gap + (still ? 0 : lag) + mouse.sx * 26 + shift * 1.5}px, 0, 0)`;
      g.style.opacity = clamp(1 - m * 1.8) * (1 - aside);
      g.style.fontVariationSettings = `"wght" ${w.toFixed(0)}`;
    });
  }

  const f = Math.floor(pos), t = pos - f, a = VOICES[mod(f)], b = VOICES[mod(f + 1)];
  if (pos !== painted) {
    painted = pos;
    const e = t * t * (3 - 2 * t);
    for (const k of ["ink", "accent", "name"]) root.setProperty(`--${k}`, mixCss(a.lab[k], b.lab[k], e));
    const s = mixCss(a.lab.sky[1], b.lab.sky[1], e);
    root.setProperty("--sky", s);
    if (!vel) themeMeta.content = s;
  }
  sky({ a, b, t, amp: glow, time: still ? 40 : now / 1000 + 40, focus: shift / H });

  const at = player.cursor();
  if (at >= 0) spans.forEach((s, n) => s.classList.toggle("on", n < at));
  requestAnimationFrame(frame);
}

/* ── 자연스러운 눈 깜빡임 ──────────────────── */

// 캐릭터별 비대칭 감김/유지/열림 템포(ms): [반감김↓, 감김, 반감김↑]
const BLINK_TEMPO = [
  [38, 68, 48],  // 풀잎: 산뜻하고 경쾌한 깜빡임
  [52, 95, 68],  // 서리: 차분하고 여유 있는 깜빡임
  [58, 92, 72],  // 바람: 살짝 나른한 깜빡임
];

function startBlinking() {
  const timers = whos.map(() => 0);
  const setFrame = (i, f) => {
    if (f) whos[i].dataset.blink = f;
    else delete whos[i].dataset.blink;
  };
  const nextWait = () => 2200 + Math.random() * 2600 + (Math.random() < 0.25 ? Math.random() * 2200 : 0);

  function schedule(i, delay) {
    clearTimeout(timers[i]);
    timers[i] = setTimeout(() => runBlink(i, Math.random() < 0.16), delay);
  }

  function runBlink(i, twice) {
    if (calm.matches || document.hidden || whos[i].style.visibility === "hidden") {
      setFrame(i, "");
      return schedule(i, 1200 + Math.random() * 1400);
    }
    const [down, hold, up] = BLINK_TEMPO[i] || BLINK_TEMPO[0];
    setFrame(i, "half");
    timers[i] = setTimeout(() => {
      setFrame(i, "closed");
      timers[i] = setTimeout(() => {
        setFrame(i, "half");
        timers[i] = setTimeout(() => {
          setFrame(i, "");
          if (twice) {
            timers[i] = setTimeout(() => runBlink(i, false), 120 + Math.random() * 60);
          } else {
            schedule(i, nextWait());
          }
        }, up);
      }, hold);
    }, down);
  }

  whos.forEach((_, i) => schedule(i, 900 + i * 700 + Math.random() * 1500));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) whos.forEach((_, i) => schedule(i, 800 + Math.random() * 1800));
  });
}

addEventListener("resize", fit);
document.fonts?.ready.then(fit);
radios.forEach((r, k) => { r.setAttribute("aria-checked", k === 0); r.tabIndex = k ? -1 : 0; });
play.dataset.state = "off";
say(VOICES[0].hello);
startBlinking();
requestAnimationFrame(frame);
