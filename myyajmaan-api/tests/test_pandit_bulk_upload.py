"""
Admin "Bulk upload Pandit Ji": duplicates are skipped (not errors),
batches via start/limit, and a failed row's login is rolled back.
"""

import io

import openpyxl
import pytest
from fastapi.testclient import TestClient

from main import app
import permissions
from auth import get_current_user
from routers import admin_pandits

CSRF = {"X-Requested-With": "XMLHttpRequest"}


class _AdminRoles:
    """permissions.require_admin_roles() looks the admin up in admin_roles."""

    def table(self, _name):
        return self

    def select(self, *_a):
        return self

    def eq(self, *_a):
        return self

    def limit(self, *_a):
        return self

    def execute(self):
        return type("Resp", (), {"data": [{"role_type": "super_admin"}]})()


def _sheet(rows):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Pandits"
    ws.append([header + (" *" if required else "") for _key, header, required, _help in admin_pandits.BULK_UPLOAD_COLUMNS])
    for first, email in rows:
        ws.append([first, "Ji", email, "9876543210", "Rajasthan", "Jaipur"])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@pytest.fixture
def env(monkeypatch):
    state = {"existing": {}, "created_auth": [], "deleted_auth": [], "fail_profile_for": set(), "auth_exists": set()}

    async def fake_create(_http, email, _pw, _name, _phone):
        if email in state["auth_exists"]:
            raise admin_pandits._AuthEmailExists()
        state["created_auth"].append(email)
        return f"auth-{email}"

    async def fake_delete(_http, auth_uid):
        state["deleted_auth"].append(auth_uid)

    def fake_insert(auth_uid, email, *_a):
        if email in state["fail_profile_for"]:
            raise RuntimeError("db down")
        return {"id": f"user-{email}"}

    monkeypatch.setattr(admin_pandits, "_admin_create_auth_user", fake_create)
    monkeypatch.setattr(admin_pandits, "_admin_delete_auth_user", fake_delete)
    monkeypatch.setattr(admin_pandits, "_insert_bulk_pandit_rows", fake_insert)
    monkeypatch.setattr(admin_pandits, "_existing_users_by_email", lambda emails: {e: r for e, r in state["existing"].items() if e in emails})
    monkeypatch.setattr(admin_pandits, "get_setting", lambda *_a, **_k: False)
    monkeypatch.setattr(admin_pandits, "write_audit_log", lambda **_k: None)
    monkeypatch.setattr(admin_pandits, "service_supabase", object())
    monkeypatch.setattr(admin_pandits, "SUPABASE_URL", "http://supabase.test")
    monkeypatch.setattr(admin_pandits, "SUPABASE_SERVICE_ROLE_KEY", "service")
    monkeypatch.setattr(permissions, "service_supabase", _AdminRoles())

    async def fake_admin():
        return {"id": "admin-1", "role": "admin"}

    app.dependency_overrides[get_current_user] = fake_admin
    yield state
    app.dependency_overrides.clear()


def _upload(content, **params):
    return TestClient(app).post(
        "/admin/pandits/bulk-upload",
        params=params,
        files={"file": ("pandits.xlsx", content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=CSRF,
    )


def test_existing_and_repeated_emails_are_skipped_and_the_rest_created(env):
    env["existing"] = {"old@example.com": "pandit", "cust@example.com": "user"}
    resp = _upload(_sheet([("A", "a@example.com"), ("Old", "old@example.com"), ("B", "b@example.com"), ("A2", "A@example.com"), ("C", "cust@example.com")]))
    assert resp.status_code == 200
    data = resp.json()
    assert [r["email"] for r in data["created"]] == ["a@example.com", "b@example.com"]
    assert all(r["temporary_password"] for r in data["created"])
    skipped = {r["email"]: r["message"] for r in data["skipped"]}
    assert skipped["old@example.com"] == "Already registered as a Pandit Ji."
    assert skipped["cust@example.com"] == "Already registered as an existing account."
    assert "row 2" in [r for r in data["skipped"] if r["row"] == 5][0]["message"]
    assert data["failed"] == []
    assert data["next_start"] is None


def test_batches_cover_the_sheet_with_next_start(env):
    content = _sheet([(f"P{i}", f"p{i}@example.com") for i in range(5)])
    first = _upload(content, start=0, limit=2).json()
    assert [r["email"] for r in first["created"]] == ["p0@example.com", "p1@example.com"]
    assert first["next_start"] == 2 and first["total_rows"] == 5
    last = _upload(content, start=4, limit=2).json()
    assert [r["email"] for r in last["created"]] == ["p4@example.com"]
    assert last["next_start"] is None


def test_profile_failure_rolls_back_the_login_and_reports_the_row(env):
    env["fail_profile_for"] = {"bad@example.com"}
    data = _upload(_sheet([("Good", "good@example.com"), ("Bad", "bad@example.com")])).json()
    assert [r["email"] for r in data["created"]] == ["good@example.com"]
    assert [r["email"] for r in data["failed"]] == ["bad@example.com"]
    assert env["deleted_auth"] == ["auth-bad@example.com"]


def test_email_with_a_login_but_no_profile_is_skipped(env):
    env["auth_exists"] = {"orphan@example.com"}
    data = _upload(_sheet([("Orphan", "orphan@example.com")])).json()
    assert data["created"] == [] and data["failed"] == []
    assert data["skipped"][0]["email"] == "orphan@example.com"


def test_invalid_rows_still_stop_the_whole_upload(env):
    resp = _upload(_sheet([("Good", "good@example.com"), ("", "not-an-email")]))
    assert resp.status_code == 422
    assert env["created_auth"] == []
