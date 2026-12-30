"""Column sorting for the paginated tables (sorting.py + the list endpoints)."""
import inspect

from main import app
from sorting import apply_sort, resolve_sort, sort_rows

ALLOWED = {"name": "display_name", "requested_on": "created_at"}
DEFAULT = ("created_at", True)


class _Query:
    """Records .order() calls the way postgrest-py builds them."""

    def __init__(self):
        self.orders = []

    def order(self, column, *, desc=False, nullsfirst=None, foreign_table=None):
        self.orders.append((column, desc, nullsfirst))
        return self


def test_resolve_sort_uses_the_whitelist_only():
    assert resolve_sort("name", "asc", ALLOWED, DEFAULT) == ("display_name", False)
    assert resolve_sort("name", "DESC", ALLOWED, DEFAULT) == ("display_name", True)
    # A bad direction means ascending; an unknown or missing column the default.
    assert resolve_sort("name", "sideways", ALLOWED, DEFAULT) == ("display_name", False)
    assert resolve_sort("password_hash", "asc", ALLOWED, DEFAULT) == DEFAULT
    assert resolve_sort("display_name", "asc", ALLOWED, DEFAULT) == DEFAULT  # db names aren't keys
    assert resolve_sort(None, None, ALLOWED, DEFAULT) == DEFAULT


def test_apply_sort_orders_by_column_then_id_with_empty_values_last():
    query = apply_sort(_Query(), "name", "desc", ALLOWED, DEFAULT)
    assert query.orders == [("display_name", True, False), ("id", True, None)]

    query = apply_sort(_Query(), None, None, ALLOWED, DEFAULT)
    assert query.orders == [("created_at", True, False), ("id", True, None)]


def test_apply_sort_works_with_simple_fakes_without_nullsfirst():
    class Plain:
        def __init__(self):
            self.orders = []

        def order(self, column, desc=False):
            self.orders.append((column, desc))
            return self

    assert apply_sort(Plain(), "name", "asc", ALLOWED, DEFAULT).orders == [("display_name", False), ("id", False)]


def test_sort_rows_sorts_python_lists_and_keeps_empty_values_last():
    rows = [{"n": "b", "v": 2}, {"n": None, "v": 9}, {"n": "A", "v": 1}]
    getters = {"name": lambda r: r["n"], "value": lambda r: r["v"]}
    assert [r["v"] for r in sort_rows(rows, "name", "asc", getters)] == [1, 2, 9]
    assert [r["v"] for r in sort_rows(rows, "name", "desc", getters)] == [2, 1, 9]
    assert [r["v"] for r in sort_rows(rows, "value", "desc", getters)] == [9, 2, 1]
    assert [r["v"] for r in sort_rows(rows, "unknown", "asc", getters)] == [2, 9, 1]


SORTED_LIST_ROUTES = {
    ("GET", "/admin/pandits"),
    ("GET", "/admin/users"),
    ("GET", "/admin/pujas"),
    ("GET", "/admin/bookings"),
    ("GET", "/admin/bookings/declined-history"),
    ("GET", "/admin/coupons"),
    ("GET", "/admin/reviews"),
    ("GET", "/admin/support"),
    ("GET", "/admin/complaints"),
    ("GET", "/admin/package-bookings"),
    ("GET", "/admin/wallet/transactions"),
    ("GET", "/admin/wallet/bookings"),
    ("GET", "/me/bookings"),
    ("GET", "/pandit/me/bookings"),
    ("GET", "/pandit/me/bookings/declined-history"),
}


def _routes():
    stack = list(app.routes)
    while stack:
        route = stack.pop()
        inner = getattr(route, "original_router", None) or getattr(route, "router", None)
        if inner is not None and getattr(inner, "routes", None):
            stack.extend(inner.routes)
            continue
        for method in getattr(route, "methods", None) or ():
            yield method, getattr(route, "path", ""), getattr(route, "endpoint", None)


def test_every_sortable_list_endpoint_takes_sort_params():
    found = {}
    for method, path, endpoint in _routes():
        if (method, path) in SORTED_LIST_ROUTES and endpoint is not None:
            found[(method, path)] = set(inspect.signature(endpoint).parameters)
    assert set(found) == SORTED_LIST_ROUTES, SORTED_LIST_ROUTES - set(found)
    for key, params in found.items():
        assert {"sort_by", "sort_dir"} <= params, key
