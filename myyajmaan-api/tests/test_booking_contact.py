"""
The yajmaan's booking list carries the Pandit Ji's phone (for the
dashboard's Call / WhatsApp buttons) only once that Pandit Ji has
accepted -- same rule as the booking detail view.
"""

from types import SimpleNamespace

import pytest

from routers import client_bookings


class FakeQuery:
    def __init__(self, rows):
        self.rows = [dict(row) for row in rows]

    def select(self, *_args, **_kwargs):
        return self

    def in_(self, column, values):
        self.rows = [row for row in self.rows if row.get(column) in values]
        return self

    def execute(self):
        return SimpleNamespace(data=self.rows)


class FakeClient:
    tables = {
        "pandits": [
            {"id": "p1", "user_id": "u1", "display_name": "Yogesh Sharma"},
            {"id": "p2", "user_id": "u2", "display_name": "Nidhi Sharma"},
        ],
        "users": [{"id": "u1", "phone": "9876543210"}, {"id": "u2", "phone": "9123456780"}],
    }

    def table(self, name):
        return FakeQuery(self.tables.get(name, []))


@pytest.fixture(autouse=True)
def _no_storage(monkeypatch):
    monkeypatch.setattr(client_bookings, "convert_record_image_fields", lambda *_a, **_k: None)


@pytest.mark.parametrize(
    "status, shared",
    [("confirmed", True), ("completed", True), ("pending_pandit", False), ("declined", False)],
)
def test_pandit_phone_only_after_acceptance(status, shared):
    rows = client_bookings._attach_pandit_info(FakeClient(), [{"id": "b1", "pandit_id": "p1", "status": status}])
    assert rows[0]["pandit_name"] == "Yogesh Sharma"
    assert rows[0]["pandit_details_available"] is shared
    assert rows[0]["pandit_phone"] == ("9876543210" if shared else None)


def test_each_booking_gets_its_own_pandits_phone():
    rows = client_bookings._attach_pandit_info(
        FakeClient(),
        [
            {"id": "b1", "pandit_id": "p1", "status": "confirmed"},
            {"id": "b2", "pandit_id": "p2", "status": "confirmed"},
            {"id": "b3", "pandit_id": None, "status": "confirmed"},
        ],
    )
    assert [row["pandit_phone"] for row in rows] == ["9876543210", "9123456780", None]
