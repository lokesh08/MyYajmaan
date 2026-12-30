"""
Column sorting for the paginated admin / yajmaan / Pandit Ji tables.

Every list endpoint takes ?sort_by=<key>&sort_dir=asc|desc. `key` is a
public name from that endpoint's whitelist ({key: db column}); anything
else -- an unknown key, a bad direction, nothing at all -- falls back to
the endpoint's usual order, so old clients and hand-typed URLs keep
working. Column names never come from the request itself.

Sorting happens in the database before .range(), so it covers every
row, not just the page on screen. A second order on `id` keeps the
paging stable when many rows share the sorted value (e.g. a status).
"""
import inspect
from typing import Any, Callable, Iterable, Mapping, Optional, Tuple

SORT_DIRS = ("asc", "desc")


def resolve_sort(
    sort_by: Optional[str],
    sort_dir: Optional[str],
    allowed: Mapping[str, str],
    default: Tuple[str, bool],
) -> Tuple[str, bool]:
    """(column, descending) for this request; `default` if not allowed."""
    column = allowed.get((sort_by or "").strip())
    if not column:
        return default
    direction = (sort_dir or "").strip().lower()
    if direction not in SORT_DIRS:
        direction = "asc"
    return column, direction == "desc"


def apply_sort(
    query,
    sort_by: Optional[str],
    sort_dir: Optional[str],
    allowed: Mapping[str, str],
    default: Tuple[str, bool],
    tiebreak: Optional[str] = "id",
):
    """Order a PostgREST query by the requested (whitelisted) column."""
    column, desc = resolve_sort(sort_by, sort_dir, allowed, default)
    # Empty values last in both directions (Postgres puts NULLs first
    # when descending).
    query = query.order(column, desc=desc, nullsfirst=False) if _supports_nulls(query) else query.order(column, desc=desc)
    if tiebreak and tiebreak != column:
        query = query.order(tiebreak, desc=desc)
    return query


def sort_rows(
    rows: Iterable[dict],
    sort_by: Optional[str],
    sort_dir: Optional[str],
    allowed: Mapping[str, Callable[[dict], Any]],
    default: Optional[Tuple[str, bool]] = None,
):
    """
    The same idea for lists built in Python (several sources merged):
    `allowed` maps a key to a function giving the row's value. Empty
    values always go last, whichever the direction.
    """
    rows = list(rows)
    key = (sort_by or "").strip()
    if key not in allowed:
        if not default:
            return rows
        key, desc = default
    else:
        desc = (sort_dir or "").strip().lower() == "desc"
    getter = allowed[key]

    def value(row):
        raw = getter(row)
        if isinstance(raw, str):
            raw = raw.lower()
        return raw

    present = [row for row in rows if value(row) not in (None, "")]
    missing = [row for row in rows if value(row) in (None, "")]
    present.sort(key=value, reverse=desc)
    return present + missing


def _supports_nulls(query) -> bool:
    # postgrest-py's order() takes nullsfirst; simple test fakes may not.
    try:
        return "nullsfirst" in inspect.signature(query.order).parameters
    except (AttributeError, TypeError, ValueError):
        return False
