"""
Per-IP request limits for public endpoints that anyone can call without
logging in (sign-up, forgot-password, contact form).

Without a limit, a script can call these endlessly: creating thousands of
fake accounts, spamming the contact inbox, or making the app send
password-reset emails to someone over and over (which also burns the
email-sending quota).

Usage, on a route:

    @router.post("/forgot-password", dependencies=[Depends(rate_limit("forgot_password", 5, 15 * 60))])

Counters live in memory, per worker process: a restart clears them, and
with N uvicorn workers the effective limit is up to N times the number
given. That's fine for slowing down abuse; password login keeps its own
stricter, database-backed limit (login_rate_limit.py).

The client IP comes from request.client.host, which uvicorn fills from
X-Forwarded-For (see --proxy-headers in the Dockerfile) since every
request reaches the app through Render's / Vercel's proxies.
"""

import math
import threading
import time
from collections import deque
from typing import Callable, Deque, Dict, Tuple

from fastapi import HTTPException, Request, status

# Stop one flood of distinct IPs from growing the table without bound.
_MAX_TRACKED_KEYS = 50_000

_lock = threading.Lock()
_hits: Dict[Tuple[str, str], Deque[float]] = {}


def client_ip(request: Request) -> str:
    return request.client.host if request.client and request.client.host else "unknown"


def _prune(now: float, window_seconds: int) -> None:
    for key in [k for k, q in _hits.items() if not q or now - q[-1] >= window_seconds]:
        _hits.pop(key, None)


def hit(name: str, key: str, max_calls: int, window_seconds: int) -> int:
    """
    Records one call for (name, key). Returns 0 if it's allowed, else
    how many seconds until the oldest counted call ages out.
    """
    now = time.monotonic()
    with _lock:
        if len(_hits) >= _MAX_TRACKED_KEYS:
            _prune(now, window_seconds)
        calls = _hits.setdefault((name, key), deque())
        while calls and now - calls[0] >= window_seconds:
            calls.popleft()
        if len(calls) >= max_calls:
            return max(1, math.ceil(window_seconds - (now - calls[0])))
        calls.append(now)
        return 0


def rate_limit(name: str, max_calls: int, window_seconds: int) -> Callable[[Request], None]:
    """FastAPI dependency: at most `max_calls` per client IP per window."""

    def dependency(request: Request) -> None:
        retry_after = hit(name, client_ip(request), max_calls, window_seconds)
        if retry_after:
            minutes = max(1, math.ceil(retry_after / 60))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "RATE_LIMITED",
                    "message": f"Too many attempts. Please try again in {minutes} minute{'s' if minutes != 1 else ''}.",
                },
                headers={"Retry-After": str(retry_after)},
            )

    return dependency


def reset() -> None:
    """Clears every counter (used by tests)."""
    with _lock:
        _hits.clear()
