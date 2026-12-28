"""
Tests for the security audit fixes:

  - Per-IP rate limits on public endpoints (rate_limit.py).
  - The contact-form captcha: expiry, single use, tamper-proof.
  - API docs hidden unless ENABLE_API_DOCS is set.
  - HSTS / CSP response headers.
  - The removed DELETE /bookings/{id} endpoint.
"""

import base64
import time

from fastapi.testclient import TestClient

import rate_limit
from main import app
from routers import contact

client = TestClient(app)
CSRF = {"X-Requested-With": "XMLHttpRequest"}


# ---------------------------------------------------------------------
# rate_limit.py
# ---------------------------------------------------------------------

def test_rate_limit_allows_up_to_the_limit_then_blocks():
    for _ in range(3):
        assert rate_limit.hit("t", "1.2.3.4", 3, 60) == 0
    retry_after = rate_limit.hit("t", "1.2.3.4", 3, 60)
    assert 0 < retry_after <= 60


def test_rate_limit_counts_each_ip_and_each_name_separately():
    for _ in range(3):
        rate_limit.hit("t", "1.2.3.4", 3, 60)
    assert rate_limit.hit("t", "5.6.7.8", 3, 60) == 0
    assert rate_limit.hit("other", "1.2.3.4", 3, 60) == 0


def test_forgot_password_is_rate_limited_per_ip(monkeypatch):
    # Limit is 5 per 15 minutes; the 6th call is refused before the
    # route body runs (so no email is sent).
    statuses = [
        client.post("/auth/forgot-password", json={"email": "nobody@example.com"}, headers=CSRF).status_code
        for _ in range(6)
    ]
    assert 429 not in statuses[:5]
    assert statuses[5] == 429


def test_rate_limited_response_has_retry_after_and_friendly_message():
    for _ in range(5):
        rate_limit.hit("forgot_password", "testclient", 5, 15 * 60)
    resp = client.post("/auth/forgot-password", json={"email": "nobody@example.com"}, headers=CSRF)
    assert resp.status_code == 429
    assert int(resp.headers["Retry-After"]) > 0
    assert resp.json()["detail"]["code"] == "RATE_LIMITED"


# ---------------------------------------------------------------------
# Contact captcha
# ---------------------------------------------------------------------

def _answer(token: str) -> str:
    first, second = base64.urlsafe_b64decode(token.encode()).decode().split(":")[:2]
    return str(int(first) + int(second))


def test_captcha_right_answer_is_accepted_once():
    token = client.get("/contact/captcha").json()["token"]
    answer = _answer(token)
    assert contact._captcha_is_valid(token, answer) is True
    # Replaying the same solved token is refused.
    assert contact._captcha_is_valid(token, answer) is False


def test_captcha_wrong_answer_uses_up_the_token():
    token = client.get("/contact/captcha").json()["token"]
    right = _answer(token)
    wrong = str(int(right) + 1)
    assert contact._captcha_is_valid(token, wrong) is False
    # Can't then try the other answers with the same token.
    assert contact._captcha_is_valid(token, right) is False


def test_captcha_expires(monkeypatch):
    token = client.get("/contact/captcha").json()["token"]
    later = time.time() + contact.CAPTCHA_TTL_SECONDS + 5
    monkeypatch.setattr(contact.time, "time", lambda: later)
    assert contact._captcha_is_valid(token, _answer(token)) is False


def test_captcha_rejects_a_tampered_or_old_style_token():
    token = client.get("/contact/captcha").json()["token"]
    first, second, issued, nonce, sig = base64.urlsafe_b64decode(token.encode()).decode().split(":")
    forged = base64.urlsafe_b64encode(f"1:1:{issued}:{nonce}:{sig}".encode()).decode()
    assert contact._captcha_is_valid(forged, "2") is False
    old_style = base64.urlsafe_b64encode(f"{first}:{second}:{sig}".encode()).decode()
    assert contact._captcha_is_valid(old_style, _answer(token)) is False
    assert contact._captcha_is_valid("not-base64!!", "3") is False


# ---------------------------------------------------------------------
# Docs, headers, removed endpoint
# ---------------------------------------------------------------------

def test_api_docs_are_hidden_by_default():
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404


def test_json_responses_carry_a_locking_csp_and_no_hsts_over_http():
    resp = client.get("/auth/me")
    assert resp.headers["Content-Security-Policy"] == "default-src 'none'; frame-ancestors 'none'"
    assert "Strict-Transport-Security" not in resp.headers


def test_https_responses_get_hsts():
    https_client = TestClient(app, base_url="https://testserver")
    resp = https_client.get("/auth/me")
    assert resp.headers["Strict-Transport-Security"].startswith("max-age=31536000")


def test_customers_can_no_longer_hard_delete_a_booking():
    # No route handles DELETE on a booking any more.
    routes = [r for r in app.routes if getattr(r, "path", "") == "/bookings/{booking_id}"]
    assert all("DELETE" not in getattr(r, "methods", set()) for r in routes)
    resp = client.delete("/bookings/00000000-0000-0000-0000-000000000000", headers=CSRF)
    assert resp.status_code in (404, 405)
