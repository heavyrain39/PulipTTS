"""한국어 텍스트를 풀잎TTS 토큰으로 바꾸는 순수 파이썬 전처리기.

웹 데모의 docs/js/korean-g2p.js와 같은 규칙과 사전을 쓴다. 숫자, 날짜, 가격,
단위, 영단어를 한글 발음으로 풀고 음운 변동을 적용한 뒤 토큰 ID로 바꾼다.
표준 라이브러리만 사용한다.
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

_DICT = json.loads((Path(__file__).with_name("korean_g2p_dict.json")).read_text(encoding="utf-8"))
ACRONYMS, LOANWORDS, LETTER_KO = _DICT["acronyms"], _DICT["loanwords"], _DICT["letters"]

SPECIAL_ID = {
    "<pad>": 0, "<bos>": 1, "<eos>": 2, "<sp>": 3, "<unk>": 4,
    ",": 5, ".": 6, "?": 7, "!": 8, ";": 9, ":": 10, '"': 11, "'": 12,
    "(": 13, ")": 14, "—": 15, "…": 16,
}
# 첫소리(소리 없는 ㅇ 제외), 가운뎃소리, 끝소리 순서로 76번부터 번호를 매긴다.
_JAMO = [cp for cp in range(0x1100, 0x1113) if cp != 0x110B]
_JAMO += list(range(0x1161, 0x1176)) + list(range(0x11A8, 0x11C3))
JAMO_ID = {chr(cp): 76 + i for i, cp in enumerate(_JAMO)}

SINO_DIGIT = "영일이삼사오육칠팔구"
SINO_UNIT = ["", "십", "백", "천"]
SINO_GROUP = ["", "만", "억", "조"]
NATIVE_ONES = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"]
NATIVE_TENS = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"]


# ── 숫자와 영어 ──────────────────────────────────────────

def _digits(s: str) -> str:
    return "".join(SINO_DIGIT[int(c)] for c in s)


def _sino(num: str) -> str:
    clean = num.replace(",", "")
    if not re.fullmatch(r"[0-9]+", clean):
        return num
    digits = clean.lstrip("0")
    if not digits:
        return "영"
    if len(digits) > 16:
        return _digits(digits)
    groups = [digits[max(0, i - 4):i] for i in range(len(digits), 0, -4)]
    parts = []
    for g in range(len(groups) - 1, -1, -1):
        grp, out = groups[g], ""
        for i, c in enumerate(grp):
            d, pos = int(c), len(grp) - 1 - i
            if d:
                out += SINO_UNIT[pos] if d == 1 and pos else SINO_DIGIT[d] + SINO_UNIT[pos]
        if out:
            parts.append(("" if g == 1 and grp == "1" else out) + SINO_GROUP[g])
    return " ".join(parts)


def _native(n: int) -> str:
    if n <= 0 or n >= 100:
        return _sino(str(n)) if n >= 0 else str(n)
    if n == 20:
        return "스무"
    return NATIVE_TENS[n // 10] + NATIVE_ONES[n % 10]


def _number(s: str) -> str:
    """소수점까지 포함한 수를 읽는다."""
    if "." not in s:
        return _sino(s)
    whole, frac = s.split(".", 1)
    return f"{_sino(whole)} 점 {_digits(frac)}"


def _phone(s: str) -> str:
    return "".join("공" if c == "0" else SINO_DIGIT[int(c)] for c in s)


def _english(word: str) -> str:
    upper, lower = word.upper(), word.lower()
    if upper in ACRONYMS:
        return ACRONYMS[upper]
    if lower in LOANWORDS:
        return LOANWORDS[lower]
    if lower.endswith("s") and len(lower) > 3 and lower[:-1] in LOANWORDS:  # friends -> 프렌즈
        base = LOANWORDS[lower[:-1]]
        if base[-1] in "스즈츠치쉬트크프":
            return base
        syl = _split(base[-1])
        return base + ("스" if syl and syl[2] in (1, 17, 19, 24, 25, 26) else "즈")
    if word == upper and re.fullmatch(r"[A-Z]{2,5}", word):
        return "".join(LETTER_KO.get(c, c) for c in word)
    return "".join(LETTER_KO.get(c, "") for c in upper)


_NUM = r"([0-9][0-9,]*(?:\.[0-9]+)?)"
_UNITS = [
    ("원", " 원"), ("점", " 점"), ("분", " 분"), ("초", " 초"), ("일", "일"),
    ("년", " 년"), ("도", " 도"), ("층", " 층"), ("호", " 호"), ("배", " 배"),
    ("번", " 번"), ("회", " 회"), ("위", " 위"), ("등", " 등"), ("세", " 세"),
    ("MB", " 메가바이트"), ("GB", " 기가바이트"), ("KB", " 킬로바이트"), ("TB", " 테라바이트"),
    ("ms", " 밀리초"), ("Hz", " 헤르츠"), ("kHz", " 킬로헤르츠"), ("MHz", " 메가헤르츠"),
    ("GHz", " 기가헤르츠"), ("dB", " 데시벨"),
    ("cm", " 센티미터"), ("mm", " 밀리미터"), ("km", " 킬로미터"), ("ml", " 밀리리터"), ("mL", " 밀리리터"),
    ("kg", " 킬로그램"), ("mg", " 밀리그램"), ("kV", " 킬로볼트"), ("m", " 미터"), ("g", " 그램"), ("L", " 리터"),
]
_CURRENCY = {"₩": "원", "$": "달러", "€": "유로", "¥": "엔"}
_OVERRIDES = [
    ("풀잎", "풀립"), ("나뭇잎", "나문닙"), ("깻잎", "깬닙"), ("색연필", "생년필"), ("한여름", "한녀름"),
    ("맑고", "말꼬"), ("읽고", "일꼬"), ("맑게", "말께"), ("읽게", "일께"),
]


def _clock(m: re.Match) -> str:
    h, mm = int(m[1]), int(m[2])
    if mm < 60 and h <= 24:
        hour = _native(h) if h else "영"
        return f"{hour} 시" if mm == 0 else f"{hour} 시 {_sino(str(mm))} 분"
    return f"{_sino(m[1])} 대 {_sino(m[2])}"


def _month(m: re.Match) -> str:
    n = int(m[1])
    return {6: "유월", 10: "시월"}.get(n) or f"{_sino(str(n))}월"


def _counter(m: re.Match) -> str:
    n = int(m[1])
    return f"{_native(n) if 1 <= n <= 99 else _sino(m[1])} {m[2]}"


def normalize(raw: str) -> str:
    """숫자, 기호, 영어를 한글로 풀어 쓴다. 규칙은 순서가 중요하다."""
    s = re.sub(r"[‘’‚‛`´]", "'", raw or "")
    s = re.sub(r"[“”„‟«»]", '"', s)
    s = re.sub(r"[–—―]", ", ", s)
    s = re.sub(r"\s*\(\s*", ", ", s)
    s = re.sub(r"\s*\)\s*", ", ", s)
    s = re.sub(_NUM + r"\s*[~〜]\s*" + _NUM, r"\1에서 \2", s)
    s = re.sub(r"[~〜]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()

    s = re.sub(r"(?<![A-Za-z0-9_])(0[0-9]{1,2})-([0-9]{3,4})-([0-9]{4})(?![A-Za-z0-9_])",
               lambda m: f"{_phone(m[1])} {_phone(m[2])} {_phone(m[3])}", s)
    s = re.sub(r"([0-9]+)\s*/\s*([0-9]+)", lambda m: f"{_sino(m[2])} 분의 {_sino(m[1])}", s)
    s = re.sub(r"([0-9]{1,2}):([0-9]{2})(?=\s|$|[.,!?가-힣])", _clock, s)
    s = re.sub(r"([0-9]{1,2})\s*월", _month, s)
    s = re.sub(r"([0-9]{1,2})\s*(시|개|명|잔|병|권|마리|장|살|달|곳|가지|그릇|조각|송이|자루|켤레|채|곡|편)", _counter, s)
    s = re.sub(r"([₩$€¥])\s*" + _NUM, lambda m: f"{_number(m[2])} {_CURRENCY[m[1]]}", s)
    s = re.sub(_NUM + r"\s*(?:℃|°C|°)", lambda m: f"{_number(m[1])} 도", s)
    for unit, spoken in _UNITS:
        s = re.sub(_NUM + r"\s*" + unit + r"(?![a-zA-Z])", lambda m, u=spoken: _number(m[1]) + u, s)
    s = re.sub(_NUM + r"\s*%", lambda m: f"{_number(m[1])} 퍼센트", s)
    s = re.sub(r"([0-9][0-9,]*)\.([0-9]+)", lambda m: f"{_sino(m[1])} 점 {_digits(m[2])}", s)

    s = re.sub(r"(?<![0-9])1\s*\+\s*1(?![0-9])", "원 플러스 원", s)
    s = re.sub(r"(?<![0-9])2\s*\+\s*1(?![0-9])", "투 플러스 원", s)
    s = re.sub(r"([0-9][0-9,]*)\s*\+\s*([0-9][0-9,]*)", lambda m: f"{_sino(m[1])} 더하기 {_sino(m[2])}", s)
    s = re.sub(r"([0-9][0-9,]*)\s*×\s*([0-9][0-9,]*)", lambda m: f"{_sino(m[1])} 곱하기 {_sino(m[2])}", s)
    s = s.replace("+", " 플러스 ").replace("&", " 앤 ").replace("=", " 는 ")

    s = re.sub(r"[A-Za-z][A-Za-z0-9]*", lambda m: _english(m[0]), s)
    s = re.sub(r"[0-9][0-9,]*", lambda m: _sino(m[0]), s)
    s = re.sub(r",\s*(?=[.,!?]|$)", "", s)
    s = re.sub(r"([!?])\.", r"\1", s)
    s = re.sub(r"(?:,\s*){2,}", ", ", s)
    s = re.sub(r"^\s*,\s*", "", s)
    s = re.sub(r"\s+,", ",", s)
    s = re.sub(r"\s+", " ", s).strip()
    # 채팅 호환 자모·초성 줄임말 (약어를 단일 자모보다 먼저 치환)
    for abbr, spoken in (
        ("ㄱㅅ", " 감사 "), ("ㅈㅅ", " 죄송 "), ("ㅊㅋ", " 추카 "), ("ㅎㅇ", " 하이 "),
        ("ㅂㅂ", " 바이바이 "), ("ㅃㅃ", " 바이바이 "), ("ㅇㅇ", " 응 "), ("ㄴㄴ", " 노노 "),
        ("ㅇㅈ", " 인정 "), ("ㄱㅊ", " 괜찮아 "), ("ㅁㄹ", " 몰라 "), ("ㄱㄷ", " 기다려 "),
    ):
        s = s.replace(abbr, spoken)
    s = re.sub(r"ㄷ{2,}", " 덜덜 ", s)
    s = re.sub(r"ㅋ{3,}", " 크크크 ", s)
    s = re.sub(r"ㅋ{2}", " 크크 ", s)
    s = s.replace("ㅋ", " 크 ")
    s = re.sub(r"ㅎ{2,}", " 흐흐 ", s)
    s = s.replace("ㅎ", " 흐 ")
    s = re.sub(r"ㅠ{2,}", " 유유 ", s)
    s = s.replace("ㅠ", " 유 ")
    s = re.sub(r"ㅜ{2,}", " 우우 ", s)
    s = s.replace("ㅜ", " 우 ")
    s = re.sub(r"\s+([,.?!;:])", r"\1", s)
    s = re.sub(r"\s+", " ", s).strip()
    for word, spoken in _OVERRIDES:
        s = s.replace(word, spoken)
    s = re.sub(r"[^가-힣\s,.?!;:'\"()—…]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


# ── 음운 변동 ────────────────────────────────────────────
# 번호는 유니코드 한글 음절의 첫소리(0~18), 가운뎃소리(0~20), 끝소리(0~27) 순서다.

DOUBLE_FINAL = {3: 1, 5: 4, 6: 4, 9: 1, 10: 16, 11: 8, 12: 8, 13: 8, 14: 17, 15: 8, 18: 17}
DOUBLE_SPLIT = {
    3: (1, 10), 5: (4, 12), 6: (4, 11), 9: (8, 0), 10: (8, 6), 11: (8, 7),
    12: (8, 10), 13: (8, 16), 14: (8, 17), 15: (8, 11), 18: (17, 10),
}
JONG_TO_CHO = {
    1: 0, 2: 1, 4: 2, 7: 3, 8: 5, 16: 6, 17: 7, 19: 9, 20: 10,
    22: 12, 23: 14, 24: 15, 25: 16, 26: 17, 27: 18,
}
NEUTRAL = {2: 1, 24: 1, 19: 7, 20: 7, 22: 7, 23: 7, 25: 7, 27: 7, 26: 17}
ASPIRATE = {0: 15, 3: 16, 7: 17, 12: 14}
TENSE = {0: 1, 3: 4, 7: 8, 9: 10, 12: 13}


def _split(ch: str) -> list[int] | None:
    n = ord(ch) - 0xAC00
    return [n // 588, n % 588 // 28, n % 28] if 0 <= n <= 11171 else None


def _pair(cur: list[int], nxt: list[int]) -> None:
    """이어지는 두 음절 사이의 변동을 적용한다."""
    j, c, v = cur[2], nxt[0], nxt[1]
    if j in (7, 25, 13) and c == 11 and v in (20, 6):  # 구개음화
        nxt[0], cur[2] = (12 if j == 7 else 14), (8 if j == 13 else 0)
        return
    if j in (27, 6, 15):  # ㅎ 탈락과 거센소리
        rest = {6: 4, 15: 8}.get(j, 0)
        if c == 11:
            cur[2] = 0
            if j != 27:
                nxt[0] = 2 if j == 6 else 5
            return
        if c in ASPIRATE or c == 9:
            nxt[0], cur[2] = ASPIRATE.get(c, 10), rest
            return
    if c == 18:
        base = DOUBLE_FINAL.get(j, j)
        for finals, aspirated in (((1, 2, 24), 15), ((7, 19, 20, 22, 23, 25), 16), ((17, 26), 17)):
            if base in finals:
                cur[2], nxt[0] = 0, aspirated
                return
    if j not in (0, 21) and c == 11:  # 연음
        if j in DOUBLE_SPLIT:
            cur[2], nxt[0] = DOUBLE_SPLIT[j]
            return
        if j in JONG_TO_CHO:
            cur[2], nxt[0] = 0, JONG_TO_CHO[j]
            return
    j = DOUBLE_FINAL.get(j, j)
    j = cur[2] = NEUTRAL.get(j, j)
    if c in (2, 6) and j in (1, 7, 17):  # 비음화
        cur[2] = {1: 21, 7: 4, 17: 16}[j]
    elif j == 4 and c == 5:  # 유음화
        cur[2] = 8
    elif j == 8 and c == 2:
        nxt[0] = 5
    elif j in (16, 21, 1, 17) and c == 5:
        nxt[0], cur[2] = 2, {1: 21, 17: 16}.get(j, j)
    elif j in (1, 7, 17) and c in TENSE:  # 된소리되기
        nxt[0] = TENSE[c]


def pronounce(word: str) -> str:
    syls = [_split(ch) for ch in word]
    for i, cur in enumerate(syls):
        if cur is None:
            continue
        nxt = syls[i + 1] if i + 1 < len(syls) else None
        if nxt:
            _pair(cur, nxt)
        else:
            j = DOUBLE_FINAL.get(cur[2], cur[2])
            cur[2] = NEUTRAL.get(j, j)
    return "".join(chr(0xAC00 + s[0] * 588 + s[1] * 28 + s[2]) if s else ch for s, ch in zip(syls, word))


# ── 바깥에서 쓰는 함수 ────────────────────────────────────

def phonemize(text: str) -> tuple[list[int], str]:
    """(토큰 ID 목록, 실제로 읽는 한글 문장)을 돌려준다."""
    spoken = re.sub(r"[가-힣]+", lambda m: pronounce(m[0]), normalize(text))
    ids = [SPECIAL_ID["<bos>"]]
    for ch in spoken:
        if ch == " ":
            if ids[-1] != SPECIAL_ID["<sp>"]:
                ids.append(SPECIAL_ID["<sp>"])
        elif ch in SPECIAL_ID:
            ids.append(SPECIAL_ID[ch])
        else:
            ids += [JAMO_ID[j] for j in unicodedata.normalize("NFD", ch) if j in JAMO_ID]
    return ids + [SPECIAL_ID["<eos>"]], spoken


def split_sentences(text: str) -> list[str]:
    return [p.strip() for p in re.split(r"(?<=[.?!])\s+|\n+", text.strip()) if p.strip()]
