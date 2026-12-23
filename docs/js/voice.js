// 워커가 만든 문장을 받는 대로 이어서 재생한다.
const RATE = 24000;

export class Voice {
  constructor(on) {
    this.on = on; this.id = 0; this.ready = false; this.level = 0; this.nodes = []; this.marks = [];
    this.boot();
  }

  boot() {
    this.worker?.terminate();
    this.worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    this.worker.onerror = () => this.on.error("load");
    this.worker.onmessage = ({ data: m }) => {
      if (m.type === "progress") this.on.progress(m.value);
      else if (m.type === "ready") { this.ready = true; this.on.ready(); this.flush(); }
      else if (m.type === "error") {
        console.error(m.message);
        if (m.id === undefined) this.on.error("load");
        else if (m.id === this.id) { this.stop(); this.on.error("speak"); }
      } else if (m.type === "chunk" && m.id === this.id) this.push(m);
    };
    this.worker.postMessage({ type: "init" });
  }

  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.meter = this.ctx.createAnalyser(); this.meter.fftSize = 1024;
      this.meter.connect(this.ctx.destination);
      this.wave = new Float32Array(1024);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  /** silent이면 재생하지 않고 합성만 한다. 끝나면 전체 PCM으로 resolve. */
  speak(text, opts, silent = false) {
    this.stop();
    if (!silent) this.unlock();
    // 문장으로 나누되 원문에서의 위치를 기억한다
    const spans = [];
    for (const m of text.matchAll(/[^\n]+?(?:[.?!]+(?=\s)|$|(?=\n))/g)) {
      const s = m[0].trim();
      if (s) spans.push({ s, at: m.index + m[0].indexOf(s) });
    }
    if (!spans.length) return Promise.resolve(null);
    const job = { id: this.id, spans, pcm: [], silent, pause: opts.pause, next: 0 };
    this.job = job;
    this.req = { type: "speak", ...opts, id: job.id, sentences: spans.map((x) => x.s) };
    if (this.ready) this.flush();
    this.on.state("wait");
    return new Promise((r) => (job.resolve = r));
  }

  flush() { if (this.req) { this.worker.postMessage(this.req); this.req = null; } }

  push({ i, last, pcm, weights }) {
    const { job, ctx } = this;
    if (pcm.length) {
      if (job.pcm.length) job.pcm.push(new Float32Array(Math.round(RATE * job.pause)));
      job.pcm.push(pcm);
    }
    if (!job.silent && pcm.length) {
      const buf = ctx.createBuffer(1, pcm.length, RATE); buf.copyToChannel(pcm, 0);
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(this.meter);
      const t = Math.max(ctx.currentTime + 0.03, job.next);
      src.start(t); job.next = t + buf.duration + job.pause;
      this.nodes.push(src);
      this.marks.push({ t, d: buf.duration, ...job.spans[i], weights });
      if (this.marks.length === 1) this.on.state("on");
      if (last) src.onended = () => { if (job === this.job) { this.stop(); } };
    }
    if (last) {
      const all = new Float32Array(job.pcm.reduce((n, p) => n + p.length, 0));
      let o = 0; for (const p of job.pcm) { all.set(p, o); o += p.length; }
      job.resolve(all.length ? all : null);
      if (job.silent || !this.marks.length) this.stop();
    }
  }

  stop() {
    this.id++; this.req = null;
    if (this.job) { this.job.resolve?.(null); this.job = null; }
    for (const n of this.nodes) { n.onended = null; try { n.stop(); } catch {} }
    this.nodes = []; this.marks = [];
    if (this.ready) this.worker.postMessage({ type: "cancel", id: this.id });
    this.on.state("off");
  }

  /** 지금까지 읽은 글자 수. 재생 중이 아니면 -1 */
  cursor() {
    if (!this.marks.length) return -1;
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    let at = 0;
    for (const m of this.marks) {
      if (now < m.t) break;
      const words = m.s.split(/(\s+)/);
      const sum = m.weights.reduce((a, b) => a + b, 0);
      let left = Math.min(1, (now - m.t) / m.d + 0.02) * sum;
      at = m.at;
      for (let k = 0; k < words.length && left > 0; k++) {
        at += words[k].length * Math.min(1, left / m.weights[k]);
        left -= m.weights[k];
      }
    }
    return at;
  }

  /** 소리 크기 0~1 */
  meterLevel() {
    let r = 0;
    if (this.marks.length) {
      this.meter.getFloatTimeDomainData(this.wave);
      for (const v of this.wave) r += v * v;
      r = Math.min(1, Math.sqrt(r / this.wave.length) * 5);
    }
    this.level += (r - this.level) * (r > this.level ? 0.35 : 0.12);
    return this.level;
  }
}

export function wav(samples) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([v], { type: "audio/wav" });
}
