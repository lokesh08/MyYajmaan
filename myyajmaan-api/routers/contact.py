import base64
import hashlib
import hmac
import os
import secrets
import threading
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field

from audit import write_audit_log
from db import service_supabase
from permissions import optional_current_user
from rate_limit import rate_limit

router = APIRouter(prefix="/contact", tags=["contact"])
CAPTCHA_SECRET = os.getenv("CONTACT_CAPTCHA_SECRET") or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "development-contact-captcha-secret"


class ContactMessageIn(BaseModel):
    firstName: str = Field(min_length=1, max_length=80)
    lastName: str = Field(min_length=1, max_length=80)
    phone: str = Field(min_length=7, max_length=30)
    email: EmailStr
    message: str = Field(min_length=10, max_length=2000)
    captchaAnswer: str = Field(min_length=1, max_length=10)
    captchaToken: str = Field(min_length=1, max_length=500)


def _captcha_signature(challenge: str) -> str:
    return hmac.new(CAPTCHA_SECRET.encode(), challenge.encode(), hashlib.sha256).hexdigest()


# A signed challenge is only good for this long, and only once: without
# both, one solved token could be replayed by a script forever.
CAPTCHA_TTL_SECONDS = 15 * 60
_used_captcha_nonces: dict[str, float] = {}
_used_captcha_lock = threading.Lock()


def _consume_captcha_nonce(nonce: str, issued_at: int) -> bool:
    """False if this challenge was already used (per worker process)."""
    now = time.time()
    with _used_captcha_lock:
        for old_nonce, expires_at in list(_used_captcha_nonces.items()):
            if expires_at <= now:
                del _used_captcha_nonces[old_nonce]
        if nonce in _used_captcha_nonces:
            return False
        _used_captcha_nonces[nonce] = issued_at + CAPTCHA_TTL_SECONDS
        return True


@router.get("/captcha")
async def get_contact_captcha():
    first = secrets.randbelow(8) + 2
    second = secrets.randbelow(8) + 2
    challenge = f"{first}:{second}:{int(time.time())}:{secrets.token_hex(8)}"
    token = base64.urlsafe_b64encode(f"{challenge}:{_captcha_signature(challenge)}".encode()).decode()
    return {"question": f"What is {first} + {second}?", "token": token}


def _captcha_is_valid(token: str, answer: str) -> bool:
    try:
        decoded = base64.urlsafe_b64decode(token.encode()).decode()
        first, second, issued_at, nonce, signature = decoded.split(":")
        challenge = f"{first}:{second}:{issued_at}:{nonce}"
        if not hmac.compare_digest(signature, _captcha_signature(challenge)):
            return False
        age = time.time() - int(issued_at)
        if age < 0 or age > CAPTCHA_TTL_SECONDS:
            return False
        # Used up by any attempt, right or wrong, so the few possible
        # answers can't simply be tried one after another.
        if not _consume_captcha_nonce(nonce, int(issued_at)):
            return False
        return int(answer) == int(first) + int(second)
    except (ValueError, TypeError, UnicodeDecodeError):
        return False


def _extract_created_record(response: Any) -> dict:
    response_status = getattr(response, "status_code", None)
    if response_status is not None and response_status >= 400:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "CONTACT_MESSAGE_SAVE_FAILED",
                "message": "We could not send your message. Please try again.",
            },
        )

    records = getattr(response, "data", None) or []
    if not records:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "CONTACT_MESSAGE_SAVE_FAILED",
                "message": "We could not send your message. Please try again.",
            },
        )

    return records[0]


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(rate_limit("contact", 5, 10 * 60))])
async def create_contact_message(
    payload: ContactMessageIn,
    current_user: dict | None = Depends(optional_current_user),
):
    if service_supabase is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "DATABASE_NOT_CONFIGURED",
                "message": "The contact service is not configured.",
            },
        )

    if not _captcha_is_valid(payload.captchaToken, payload.captchaAnswer):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_CAPTCHA", "message": "Please complete the security check correctly."},
        )

    record = {
        "user_id": current_user.get("id") if current_user else None,
        "first_name": payload.firstName.strip(),
        "last_name": payload.lastName.strip(),
        "phone": payload.phone.strip(),
        "email": str(payload.email).lower(),
        "message": payload.message.strip(),
        "status": "new",
    }

    try:
        response = (
            service_supabase
            .table("contact_messages")
            .insert(record)
            .select("id, status, created_at")
            .execute()
        )
        saved_record = _extract_created_record(response)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "CONTACT_MESSAGE_SAVE_FAILED",
                "message": "We could not send your message. Please try again.",
            },
        )

    write_audit_log(
        action="contact_message.created",
        actor_id=str(current_user["id"]) if current_user else None,
        entity="contact_messages",
        entity_id=str(saved_record.get("id")),
        payload={
            "role": current_user.get("role") if current_user else "anonymous",
            "email": record["email"],
            "status": record["status"],
        },
    )

    return {
        "message": "Your message has been sent successfully.",
        "contact": saved_record,
    }
