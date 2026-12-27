"""
Outside reviews (Yajmaan rating a Pandit Ji for a puja done outside the app):

  - rating + feedback required, max 3 photos, one review per Yajmaan per
    Pandit Ji, Pandit Ji can't review themselves.
  - auto_credit off: everything waits for admin.
  - auto_credit on: 4-5 stars publish + pay right away, 1-3 stars wait.
  - Reward paid once per review, within the monthly cap; admin can
    approve without paying.
  - Pandit Ji's outside rating = approved reviews only; hiding updates it.
  - Public list shows approved reviews with first names only.
"""

import itertools
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import outside_reviews as rules
import permissions
from routers import admin_outside_reviews, admin_settings, pandit_outside_reviews


class Query:
    def __init__(self, db, name):
        self.db, self.name = db, name
        self.filters, self.op, self.payload = [], "select", None
        self._range = self._limit = None
        self._order = None
        self._count = False

    # builders
    def select(self, *_a, count=None, **_k):
        self._count = count == "exact"
        return self

    def insert(self, payload):
        self.op, self.payload = "insert", payload
        return self

    def update(self, payload):
        self.op, self.payload = "update", payload
        return self

    def eq(self, col, val):
        self.filters.append(lambda r: r.get(col) == val)
        return self

    def in_(self, col, vals):
        self.filters.append(lambda r: r.get(col) in vals)
        return self

    def gte(self, col, val):
        self.filters.append(lambda r: r.get(col) is not None and str(r.get(col)) >= val)
        return self

    def or_(self, _expr):
        return self

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def range(self, start, end):
        self._range = (start, end)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def execute(self):
        table = self.db.tables.setdefault(self.name, [])
        if self.op == "insert":
            row = {"id": f"{self.name}-{next(self.db.ids)}", "created_at": datetime.now(timezone.utc).isoformat(),
                   "photo_urls": [], "reward_paid_at": None, "approved_at": None, **self.payload}
            if self.name == "outside_reviews" and any(
                r["pandit_id"] == row["pandit_id"] and r["client_id"] == row["client_id"] for r in table
            ):
                raise Exception("duplicate key value violates unique constraint uq_outside_reviews_pandit_client")
            table.append(row)
            return SimpleNamespace(data=[dict(row)])
        rows = [r for r in table if all(f(r) for f in self.filters)]
        if self.op == "update":
            for r in rows:
                r.update(self.payload)
            return SimpleNamespace(data=[dict(r) for r in rows])
        total = len(rows)
        if self._order:
            col, desc = self._order
            rows = sorted(rows, key=lambda r: str(r.get(col) or ""), reverse=desc)
        if self._range:
            rows = rows[self._range[0] : self._range[1] + 1]
        if self._limit is not None:
            rows = rows[: self._limit]
        return SimpleNamespace(data=[dict(r) for r in rows], count=total if self._count else None)


class Db:
    def __init__(self, tables):
        self.tables = tables
        self.ids = itertools.count(1)

    def table(self, name):
        return Query(self, name)


SETTINGS = {"auto_credit": False, "reward_amount": 51, "monthly_reward_cap": 10}


@pytest.fixture
def env(monkeypatch):
    db = Db(
        {
            "pandits": [
                {"id": "p1", "user_id": "pu1", "name": "Lokesh Sharma", "is_active": True, "verification_status": "approved"},
                {"id": "p2", "user_id": "pu2", "name": "Pending", "is_active": True, "verification_status": "pending"},
            ],
            "users": [
                {"id": "y1", "full_name": "Ramesh Kumar", "role": "user"},
                {"id": "y2", "full_name": "Sita Devi", "role": "user"},
                {"id": "a1", "full_name": "Admin", "role": "admin"},
            ],
            "outside_reviews": [],
            "wallet_transactions": [],
            "admin_roles": [{"user_id": "a1", "role_type": "super_admin"}],
        }
    )
    settings = dict(SETTINGS)
    credits = []

    def fake_credit(user_id, amount, reason, reference_type=None, reference_id=None):
        credits.append({"user_id": user_id, "amount": amount, "reference_id": reference_id})
        db.tables["wallet_transactions"].append({"reason": reason, "reference_id": reference_id})
        return amount

    async def no_notify(**_k):
        return None

    for module in (rules, pandit_outside_reviews, admin_outside_reviews):
        monkeypatch.setattr(module, "service_supabase", db)
    monkeypatch.setattr(permissions, "service_supabase", db)
    monkeypatch.setattr(rules, "credit_wallet", fake_credit)
    monkeypatch.setattr(rules, "get_setting", lambda _key, _default=None: dict(settings))
    monkeypatch.setattr(rules, "set_setting", lambda _key, value, _by=None: settings.update(value))
    monkeypatch.setattr(pandit_outside_reviews, "notify_user", no_notify)
    monkeypatch.setattr(admin_outside_reviews, "notify_user", no_notify)
    for module in (pandit_outside_reviews, admin_outside_reviews, admin_settings):
        monkeypatch.setattr(module, "write_audit_log", lambda **_k: None)
    monkeypatch.setattr(pandit_outside_reviews, "get_public_url_for_key", lambda key: f"https://cdn/{key}")
    monkeypatch.setattr(admin_outside_reviews, "get_public_url_for_key", lambda key: f"https://cdn/{key}")
    monkeypatch.setattr(pandit_outside_reviews, "upload_image_to_bucket", lambda _c, _t, path: path)
    monkeypatch.setattr(pandit_outside_reviews, "validate_image_upload", lambda *_a: None)

    app = FastAPI()
    for module in (pandit_outside_reviews, admin_outside_reviews, admin_settings):
        app.include_router(module.router)
    user = {"value": {"id": "y1", "role": "user", "full_name": "Ramesh Kumar"}}
    app.dependency_overrides[permissions.get_current_user] = lambda: user["value"]
    http = TestClient(app)

    def as_user(uid, role="user"):
        user["value"] = {"id": uid, "role": role, "full_name": uid}

    return SimpleNamespace(db=db, http=http, settings=settings, credits=credits, as_user=as_user)


def _submit(env, rating=5, comment="Very good puja, explained everything.", pandit="p1", files=None):
    return env.http.post(
        f"/pandits/{pandit}/outside-reviews",
        data={"rating": str(rating), "comment": comment, "puja_name": "Griha Pravesh"},
        files=files or [],
    )


def _pandit(env, pid="p1"):
    return next(p for p in env.db.tables["pandits"] if p["id"] == pid)


# ---------------------------------------------------------------- submit


def test_rating_and_feedback_are_required(env):
    assert _submit(env, rating=0).status_code == 400
    resp = _submit(env, comment="ok")
    assert resp.status_code == 400 and resp.json()["detail"]["code"] == "FEEDBACK_TOO_SHORT"
    assert env.db.tables["outside_reviews"] == []


def test_at_most_three_photos(env):
    files = [("photos", (f"p{i}.jpg", b"img", "image/jpeg")) for i in range(4)]
    assert _submit(env, files=files).status_code == 400
    ok = _submit(env, files=files[:2])
    assert ok.status_code == 200
    assert len(env.db.tables["outside_reviews"][0]["photo_urls"]) == 2


def test_one_review_per_yajmaan_per_pandit(env):
    assert _submit(env).status_code == 200
    again = _submit(env)
    assert again.status_code == 409 and again.json()["detail"]["code"] == "ALREADY_REVIEWED"
    env.as_user("y2")
    assert _submit(env).status_code == 200


def test_unapproved_pandit_and_own_profile_are_refused(env):
    assert _submit(env, pandit="p2").status_code == 404
    assert _submit(env, pandit="missing").status_code == 404
    env.as_user("pu1", role="pandit")
    assert _submit(env).status_code == 403  # Pandit Ji role can't submit at all
    env.as_user("pu1")  # same account somehow acting as a Yajmaan
    own = _submit(env)
    assert own.status_code == 400 and own.json()["detail"]["code"] == "OWN_PROFILE"


def test_without_auto_credit_everything_waits_for_admin(env):
    resp = _submit(env, rating=5)
    assert resp.json()["status"] == "pending"
    assert env.credits == []
    assert _pandit(env).get("outside_rating_count") is None


def test_auto_credit_publishes_and_pays_high_ratings_only(env):
    env.settings["auto_credit"] = True
    high = _submit(env, rating=4)
    assert high.json()["status"] == "approved"
    assert env.credits == [{"user_id": "pu1", "amount": 51.0, "reference_id": env.db.tables["outside_reviews"][0]["id"]}]
    assert _pandit(env)["outside_rating_avg"] == 4.0 and _pandit(env)["outside_rating_count"] == 1

    env.as_user("y2")
    low = _submit(env, rating=2)
    assert low.json()["status"] == "pending"
    assert len(env.credits) == 1
    assert _pandit(env)["outside_rating_count"] == 1


def test_my_review_lookup(env):
    assert env.http.get("/pandits/p1/outside-reviews/mine").json() == {"review": None}
    _submit(env)
    assert env.http.get("/pandits/p1/outside-reviews/mine").json()["review"]["status"] == "pending"


# ---------------------------------------------------------------- admin


def _admin(env):
    env.as_user("a1", role="admin")


def test_admin_approve_pays_once_and_updates_rating(env):
    _submit(env, rating=5)
    env.as_user("y2")
    _submit(env, rating=3)
    _admin(env)
    first, second = env.db.tables["outside_reviews"]

    resp = env.http.post(f"/admin/outside-reviews/{first['id']}/approve", json={"pay_reward": True})
    assert resp.status_code == 200 and resp.json()["reward"]["paid"] == 51
    assert env.http.post(f"/admin/outside-reviews/{first['id']}/approve", json={}).status_code == 400

    resp = env.http.post(f"/admin/outside-reviews/{second['id']}/approve", json={"pay_reward": False})
    assert resp.json()["reward"] == {"paid": 0, "skipped": "admin_choice"}
    assert len(env.credits) == 1
    assert _pandit(env)["outside_rating_avg"] == 4.0 and _pandit(env)["outside_rating_count"] == 2

    # Hide takes it off the profile; re-approving never pays again.
    env.http.post(f"/admin/outside-reviews/{first['id']}/hide", json={"note": "spam"})
    assert _pandit(env)["outside_rating_avg"] == 3.0 and _pandit(env)["outside_rating_count"] == 1
    env.http.post(f"/admin/outside-reviews/{first['id']}/approve", json={"pay_reward": True})
    assert len(env.credits) == 1


def test_monthly_cap_stops_rewards_not_approval(env):
    env.settings["monthly_reward_cap"] = 1
    for uid in ("y1", "y2"):
        env.as_user(uid)
        _submit(env)
    _admin(env)
    first, second = env.db.tables["outside_reviews"]
    env.http.post(f"/admin/outside-reviews/{first['id']}/approve", json={})
    resp = env.http.post(f"/admin/outside-reviews/{second['id']}/approve", json={})
    assert resp.json()["reward"]["skipped"] == "monthly_cap"
    assert second["status"] == "approved" and second["reward_skipped_reason"] == "monthly_cap"
    assert len(env.credits) == 1


def test_reject_only_pending(env):
    _submit(env)
    _admin(env)
    review = env.db.tables["outside_reviews"][0]
    assert env.http.post(f"/admin/outside-reviews/{review['id']}/hide", json={}).status_code == 400
    assert env.http.post(f"/admin/outside-reviews/{review['id']}/reject", json={"note": "fake"}).status_code == 200
    assert review["status"] == "rejected" and env.credits == []


def test_admin_list_counts_and_details(env):
    _submit(env)
    _admin(env)
    body = env.http.get("/admin/outside-reviews?status=pending").json()
    assert body["counts"]["pending"] == 1 and body["total"] == 1
    assert body["items"][0]["yajmaan"]["full_name"] == "Ramesh Kumar"
    assert body["items"][0]["pandit"]["name"] == "Lokesh Sharma"


def test_admin_settings_validate_and_save(env):
    _admin(env)
    assert env.http.put("/admin/settings/outside-reviews", json={"auto_credit": True, "reward_amount": -1, "monthly_reward_cap": 5}).status_code == 422
    resp = env.http.put("/admin/settings/outside-reviews", json={"auto_credit": True, "reward_amount": 101, "monthly_reward_cap": 5})
    assert resp.status_code == 200, resp.text
    assert env.settings == {"auto_credit": True, "reward_amount": 101, "monthly_reward_cap": 5}
    assert env.http.get("/admin/settings/outside-reviews").json()["reward_amount"] == 101


# ---------------------------------------------------------------- public


def test_public_list_shows_approved_with_first_name_only(env):
    env.settings["auto_credit"] = True
    _submit(env, rating=5, files=[("photos", ("a.jpg", b"img", "image/jpeg"))])
    env.as_user("y2")
    _submit(env, rating=1)  # pending, not shown
    body = env.http.get("/pandits/p1/outside-reviews").json()
    assert body["total"] == 1
    item = body["items"][0]
    assert item["reviewer_name"] == "Ramesh" and item["rating"] == 5
    assert item["photo_urls"][0].startswith("https://cdn/outside-reviews/p1/")
    assert "client_id" not in item


def test_month_start_is_india_time():
    # 31 Dec 20:00 UTC is already 1 Jan in India.
    start = rules.month_start_utc(datetime(2026, 12, 31, 20, 0, tzinfo=timezone.utc))
    assert start == datetime(2026, 12, 31, 18, 30, tzinfo=timezone.utc)
