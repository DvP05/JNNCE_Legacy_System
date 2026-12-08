"""pg_trgm-compatible trigram similarity (the bundled Postgres lacks the extension)."""

import unicodedata


def _words(s: str) -> list[str]:
    """Split like normalize_key: keep letters, marks and numbers; all else separates."""
    words: list[str] = []
    cur: list[str] = []
    for ch in s.lower():
        if unicodedata.category(ch)[0] in "LMN":
            cur.append(ch)
        elif cur:
            words.append("".join(cur))
            cur = []
    if cur:
        words.append("".join(cur))
    return words


def trigrams(s: str) -> set[str]:
    out: set[str] = set()
    for word in _words(s):
        padded = "  " + word + " "
        out.update(padded[i : i + 3] for i in range(len(padded) - 2))
    return out


def similarity(a: str, b: str) -> float:
    ta, tb = trigrams(a), trigrams(b)
    union = ta | tb
    if not union:
        return 0.0
    return len(ta & tb) / len(union)
