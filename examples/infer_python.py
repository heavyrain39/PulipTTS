"""풀잎TTS 파이썬 예제. 웹 데모와 같은 방식으로 숫자와 영단어까지 읽는다.

    pip install onnxruntime numpy
    python examples/infer_python.py --model pulip-tts-v1.0.0-int8.onnx --text "예약 금액은 15,400원입니다." --out out.wav
"""

from __future__ import annotations

import argparse
import math
import wave
from pathlib import Path

import numpy as np
import onnxruntime as ort

from korean_g2p import phonemize, split_sentences

RATE = 24000
VOICES = {"pulip": 0, "seori": 1, "baram": 2}


def trim(x: np.ndarray, threshold: float = 0.008) -> np.ndarray:
    """모델이 앞뒤에 붙이는 긴 무음을 잘라낸다."""
    loud = np.flatnonzero(np.abs(x) >= threshold)
    if not len(loud):
        return x[:0]
    x = x[max(0, loud[0] - 600):loud[-1] + 1320].copy()
    n = min(192, len(x))
    x[-n:] *= np.linspace(1, 0, n, dtype=np.float32)
    return x


def synthesize(session: ort.InferenceSession, text: str, voice: int = 0, speed: float = 1.0,
               pitch_semitones: float = 0.0, pitch_range: float = 1.0, pause: float = 0.22) -> np.ndarray:
    """문장마다 합성해 사이에 쉼을 넣고 잇는다. 24kHz 모노 float32를 돌려준다."""
    f32 = lambda v: np.array([v], dtype=np.float32)
    chunks: list[np.ndarray] = []
    for sentence in split_sentences(text):
        ids, _ = phonemize(sentence)
        if len(ids) <= 2:
            continue
        audio = session.run(None, {
            "tokens": np.array([ids], dtype=np.int64),
            "stress": np.zeros((1, len(ids)), dtype=np.int64),
            "voice": np.array([voice], dtype=np.int64),
            "speed": f32(speed),
            "pitch_shift": f32(pitch_semitones * math.log(2) / 12),
            "pitch_range": f32(pitch_range),
        })[0]
        if chunks:
            chunks.append(np.zeros(round(RATE * pause), dtype=np.float32))
        chunks.append(trim(np.asarray(audio, dtype=np.float32).ravel()))
    if not chunks:
        raise ValueError("읽을 수 있는 글자가 없습니다.")
    return np.concatenate(chunks)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--model", type=Path, required=True)
    p.add_argument("--text", required=True)
    p.add_argument("--voice", choices=VOICES, default="pulip")
    p.add_argument("--speed", type=float, default=1.0)
    p.add_argument("--pitch-semitones", type=float, default=0.0)
    p.add_argument("--pitch-range", type=float, default=1.0)
    p.add_argument("--pause", type=float, default=0.22, help="문장 사이 쉼(초)")
    p.add_argument("--out", type=Path, default=Path("out.wav"))
    a = p.parse_args()

    session = ort.InferenceSession(str(a.model), providers=["CPUExecutionProvider"])
    audio = synthesize(session, a.text, VOICES[a.voice], a.speed, a.pitch_semitones, a.pitch_range, a.pause)
    with wave.open(str(a.out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    print(f"{a.out} ({len(audio) / RATE:.2f}s)")


if __name__ == "__main__":
    main()
