"""Small-cell suppression helpers."""

from app.pathway.schemas import PatternRow


def min_cell(rows: list[PatternRow], k_min: int) -> tuple[list[PatternRow], int]:
    """Keep rows shared by at least ``k_min`` people; return (kept, number withheld)."""
    kept = [r for r in rows if r.people >= k_min]
    return kept, len(rows) - len(kept)
