"""pg_trgm-compatible trigram similarity (the bundled Postgres lacks the extension)."""

import re

_SPLIT = re.compile(r"[\W_]+")


def trigrams(s: str) -> set[str]:
    out: set[str] = set()
    for word in _SPLIT.split(s.lower()):
        if not word:
            continue
        padded = "  " + word + " "
        out.update(padded[i : i + 3] for i in range(len(padded) - 2))
    return out


def similarity(a: str, b: str) -> float:
    ta, tb = trigrams(a), trigrams(b)
    union = ta | tb
    if not union:
        return 0.0
    return len(ta & tb) / len(union)
