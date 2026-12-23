# 풀잎TTS (PulipTTS)

[![손을 흔드는 풀잎과 뒤에 크게 적힌 풀잎 글자](docs/og.png)](https://heavyrain39.github.io/PulipTTS/)

브라우저 안에서 말하는 무료 오픈소스 한국어 TTS입니다. 6.6MB만 내려받으면 서버나 API 키 없이 기기 안에서 음성을 만듭니다. ([English](#english))

**[데모에서 들어 보기](https://heavyrain39.github.io/PulipTTS/)** · [모델 내려받기](https://github.com/heavyrain39/PulipTTS/releases)

- 모델 하나에 풀잎, 서리, 바람 세 목소리가 들어 있습니다.
- 입력한 문장은 기기 밖으로 나가지 않습니다.
- 날짜, 시간, 가격, 전화번호, 분수와 자주 쓰는 영단어를 한글 발음으로 바꿔 읽습니다.
- 속도, 음높이, 억양 폭을 모델 안에서 조절합니다.
- 게임, 영상, 앱에 상업적으로 쓸 수 있습니다.

![서리가 인사말을 읽고 있는 데모 화면](media/demo.webp)

## 사용법

### 브라우저

[`docs/js/korean-g2p.js`](docs/js/korean-g2p.js)와 `onnxruntime-web`을 함께 불러옵니다.

```js
ort.env.wasm.numThreads = 1; // GitHub Pages처럼 COOP/COEP 헤더가 없는 곳에서 필요합니다
const session = await ort.InferenceSession.create("pulip-tts-v1.0.0-int8.onnx");
const { ids, stress } = PulipG2P.phonemize("안녕하세요! 풀잎TTS예요.");

const i64 = (a) => BigInt64Array.from(a, BigInt);
const f32 = (v) => new ort.Tensor("float32", [v], [1]);

const { audio } = await session.run({
  tokens: new ort.Tensor("int64", i64(ids), [1, ids.length]),
  stress: new ort.Tensor("int64", i64(stress), [1, ids.length]),
  voice: new ort.Tensor("int64", i64([0]), [1]), // 0 풀잎, 1 서리, 2 바람
  speed: f32(1),
  pitch_shift: f32(0), // 반음 수 × 0.05776
  pitch_range: f32(1),
});
// audio.data: 24kHz mono Float32Array
```

### Python

[Releases](https://github.com/heavyrain39/PulipTTS/releases)에서 모델을 받아 저장소 폴더에 두고 실행합니다.

```bash
pip install onnxruntime numpy
python examples/infer_python.py --model pulip-tts-v1.0.0-int8.onnx --voice pulip --text "예약 금액은 15,400원입니다." --out hello.wav
```

`--voice`에는 `pulip`, `seori`, `baram`을 쓸 수 있습니다. 숫자와 영단어는 데모와 같은 규칙으로 읽습니다.

## 모델

| 항목 | 값 |
| --- | --- |
| 파라미터 | 4,550,347 |
| 파일 크기 | INT8 8.6MB (gzip 6.6MB), FP32 21.4MB |
| 출력 | 24kHz mono |
| 문자 오류율(CER) | 평균 4.52% (풀잎 5.60%, 서리 3.81%, 바람 4.24%) |

배포 파일의 SHA-256입니다.

```text
b3c7a7da0675a85e1a6c1ebdcfd43598cdd7cd336beacd3c941806b3db2389ad  pulip-tts-v1.0.0-int8.onnx
eecb9a6310d3f40668a315436275b149cedc5a2737a855ec2f68fd687677fa97  pulip-tts-v1.0.0-fp32.onnx
```

## 한계

- 안내와 대사를 또렷하게 읽는 데 맞춰져 있습니다. 울음, 분노, 속삭임 같은 강한 연기와 목소리 복제는 지원하지 않습니다.
- 사전에 없는 영단어는 알파벳을 하나씩 읽습니다. 이럴 때는 한글로 적어 주세요.

## 라이선스

- 모델 가중치와 코드는 [Apache-2.0](LICENSE)입니다. 외부 구성 요소는 [NOTICE](NOTICE)에 적었습니다.
- 캐릭터 그림은 Apache-2.0에 포함되지 않습니다. [그림 사용 조건](CHARACTER_ART.md)을 따라 주세요.
- 세 목소리는 글로 설계한 가상의 목소리이며 실존 인물의 음성을 쓰지 않았습니다.
- 사칭, 피싱, 허위정보에는 쓰지 말아 주세요.

## English

PulipTTS is a free, open-source Korean text-to-speech model that runs entirely in the browser. The download is 6.6MB, there is no server or API key, and your text never leaves your device.

One model holds three voices: Pulip, Seori and Baram. It reads numbers, dates, prices and common English words in Korean, and lets you adjust speed, pitch and intonation. [Try the demo](https://heavyrain39.github.io/PulipTTS/) or [download the model](https://github.com/heavyrain39/PulipTTS/releases). See the code samples above for JavaScript and Python.

The weights and code are licensed under [Apache-2.0](LICENSE), including commercial use. The character illustrations are not; see [their terms](CHARACTER_ART.md). The voices were designed from text descriptions, with no recordings of real people. Please do not use them for impersonation, phishing or disinformation.

## 문의 (Contact)

Threads [@yakshawan](https://www.threads.com/@yakshawan)

협업 모델: Gemini Helium / Claude Opus 5.6
