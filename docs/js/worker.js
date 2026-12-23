// 합성은 전부 여기서 한다. 메인 스레드를 막지 않아 전환 모션이 끊기지 않는다.
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.mjs";
import "./korean-g2p.js?v=2";

const RATE = 24000;
const MODEL = new URL("../assets/model.int8.onnx.gz", import.meta.url).href;
const CACHE = "pulip-site-model-v1";
let session = null;
let latest = 0;

ort.env.wasm.numThreads = 1; // COOP/COEP 헤더가 없는 정적 호스팅에서도 동작
ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";

async function download() {
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = await cache?.match(MODEL);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(MODEL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 6641374;
  const parts = []; let got = 0;
  for (const r = res.body.getReader(); ;) {
    const { done, value } = await r.read();
    if (done) break;
    parts.push(value); got += value.length;
    postMessage({ type: "progress", value: Math.min(0.9, (got / total) * 0.9) });
  }
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  await cache?.put(MODEL, new Response(bytes)).catch(() => {});
  return bytes;
}

async function init() {
  try {
    let bytes = await download();
    // 호스팅에 따라 서버가 이미 풀어서 주기도 하므로 앞 두 바이트로 확인한다.
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      bytes = new Uint8Array(await new Response(s).arrayBuffer());
    }
    session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    postMessage({ type: "ready" });
  } catch (e) {
    postMessage({ type: "error", message: String(e?.message || e) });
  }
}

function trim(x) {
  let a = 0, b = x.length - 1;
  while (a < x.length && Math.abs(x[a]) < 0.008) a++;
  if (a >= x.length) return new Float32Array(0);
  while (b > a && Math.abs(x[b]) < 0.008) b--;
  const out = x.slice(Math.max(0, a - 600), Math.min(x.length, b + 1320));
  const n = Math.min(192, out.length);
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n;
  return out;
}

async function speak({ id, sentences, voice, speed, pitch, range }) {
  const i64 = (a) => BigInt64Array.from(a, BigInt);
  const f32 = (v) => new ort.Tensor("float32", Float32Array.of(v), [1]);
  for (let i = 0; i < sentences.length; i++) {
    await new Promise((r) => setTimeout(r)); // 새 요청이 와 있으면 이 요청은 버린다
    if (id !== latest) return;
    const ph = PulipG2P.phonemize(sentences[i]);
    let pcm = new Float32Array(0);
    if (ph.ids.length > 2) {
      const out = await session.run({
        tokens: new ort.Tensor("int64", i64(ph.ids), [1, ph.ids.length]),
        stress: new ort.Tensor("int64", i64(ph.stress), [1, ph.ids.length]),
        voice: new ort.Tensor("int64", i64([voice]), [1]),
        speed: f32(speed), pitch_shift: f32(pitch * 0.057762265), pitch_range: f32(range),
      });
      pcm = trim(Float32Array.from(out.audio.data));
    }
    // 어절마다 실제 발음 길이를 재서 글자 진행을 맞춘다 ("15,400원"은 글자보다 길게 읽힌다)
    const weights = sentences[i].split(/(\s+)/).map((w) => (w.trim() ? Math.max(1, PulipG2P.phonemize(w).ids.length - 2) : 0.4));
    postMessage({ type: "chunk", id, i, last: i === sentences.length - 1, pcm, weights }, [pcm.buffer]);
  }
}

onmessage = ({ data }) => {
  latest = data.id;
  if (data.type === "speak") speak(data).catch((e) => postMessage({ type: "error", id: data.id, message: String(e?.message || e) }));
  if (data.type === "init") init();
};
