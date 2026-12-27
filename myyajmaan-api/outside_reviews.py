"""
Outside reviews: a Yajmaan rates a Pandit Ji for a puja done outside the
app (typically the Pandit Ji's own client, who registers afterwards and
looks the Pandit Ji up). Separate from public.reviews (in-app bookings).

Rules (agreed with the business):
  * One review per Yajmaan per Pandit Ji, ever.
  * Rating and feedback are required, photos optional (max 3).
  * An approved review pays the Pandit Ji `reward_amount` (Rs. 51) into
    their wallet, never twice for one review, and at most
    `monthly_reward_cap` paid reviews per Pandit Ji per calendar month
    (IST). Reviews past the cap are still approved, just unpaid.
  * Admin setting `auto_credit`: when on, 4-5 star reviews are approved
    and paid straight away; 1-3 star reviews always wait for admin.
    When off, every review waits for admin.
  * pandits.outside_rating_avg / outside_rating_count reflect approved
    reviews only, shown separately from the in-app rating.
"""

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from app_settings import get_setting, set_setting
from db import service_supabase
from wallet import credit_wallet

logger = logging.getLogger(__name__)

SETTINGS_KEY = "outside_review_settings"
DEFAULT_SETTINGS = {"auto_credit": False, "reward_amount": 51, "monthly_reward_cap": 10}
REWARD_REASON = "outside_review_reward"
AUTO_APPROVE_MIN_RATING = 4
MAX_PHOTOS = 3
MIN_COMMENT_LENGTH = 10
MAX_COMMENT_LENGTH = 1000

IST = timezone(timedelta(hours=5, minutes=30))


def validate_settings(raw) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    try:
        amount = float(raw.get("reward_amount", DEFAULT_SETTINGS["reward_amount"]))
        cap = int(raw.get("monthly_reward_cap", DEFAULT_SETTINGS["monthly_reward_cap"]))
    except (TypeError, ValueError):
        raise ValueError("Reward amount and monthly cap must be numbers.")
    if not 0 <= amount <= 10000:
        raise ValueError("Reward amount must be between Rs. 0 and Rs. 10,000.")
    if not 0 <= cap <= 1000:
        raise ValueError("Monthly cap must be between 0 and 1000.")
    return {
        "auto_credit": bool(raw.get("auto_credit", False)),
        "reward_amount": int(amount) if amount == int(amount) else round(amount, 2),
        "monthly_reward_cap": cap,
    }


def get_settings() -> dict:
    try:
        return validate_settings(get_setting(SETTINGS_KEY, DEFAULT_SETTINGS))
    except ValueError:
        logger.warning("Invalid %s setting; using defaults.", SETTINGS_KEY)
        return dict(DEFAULT_SETTINGS)


def save_settings(raw, updated_by: Optional[str] = None) -> dict:
    settings = validate_settings(raw)
    set_setting(SETTINGS_KEY, settings, updated_by)
    return settings


def should_auto_approve(rating: int, settings: dict) -> bool:
    return bool(settings.get("auto_credit")) and rating >= AUTO_APPROVE_MIN_RATING


def month_start_utc(now: Optional[datetime] = None) -> datetime:
    """Start of the current calendar month in India, as a UTC time."""
    local = (now or datetime.now(timezone.utc)).astimezone(IST)
    return local.replace(day=1, hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _rows(resp) -> list:
    return getattr(resp, "data", None) or []


def refresh_pandit_rating(client, pandit_id: str) -> dict:
    """Recompute the Pandit Ji's outside rating from approved reviews."""
    ratings = [
        row["rating"]
        for row in _rows(
            client.table("outside_reviews").select("rating").eq("pandit_id", pandit_id).eq("status", "approved").execute()
        )
        if row.get("rating")
    ]
    summary = {
        "outside_rating_avg": round(sum(ratings) / len(ratings), 1) if ratings else None,
        "outside_rating_count": len(ratings),
    }
    client.table("pandits").update(summary).eq("id", pandit_id).execute()
    return summary


def pay_reward(client, review: dict, pandit: dict, settings: dict) -> dict:
    """
    Credit the reward for an approved review, at most once and within the
    monthly cap. Returns {"paid": amount, "skipped": reason|None}. Never
    raises: a wallet problem must not undo the approval.
    """
    if review.get("reward_paid_at"):
        return {"paid": 0, "skipped": "already_paid"}
    amount = float(settings.get("reward_amount") or 0)
    if amount <= 0:
        return {"paid": 0, "skipped": "no_reward"}
    if not pandit.get("user_id"):
        return {"paid": 0, "skipped": "no_account"}

    try:
        paid_this_month = _rows(
            client.table("outside_reviews")
            .select("id")
            .eq("pandit_id", review["pandit_id"])
            .gte("reward_paid_at", month_start_utc().isoformat())
            .execute()
        )
        if len(paid_this_month) >= int(settings.get("monthly_reward_cap") or 0):
            client.table("outside_reviews").update({"reward_skipped_reason": "monthly_cap"}).eq("id", review["id"]).execute()
            return {"paid": 0, "skipped": "monthly_cap"}

        # The ledger is the source of truth if an earlier attempt credited
        # the wallet but failed before marking the review.
        already = _rows(
            client.table("wallet_transactions")
            .select("id")
            .eq("reason", REWARD_REASON)
            .eq("reference_id", review["id"])
            .limit(1)
            .execute()
        )
        if not already:
            balance = credit_wallet(
                user_id=pandit["user_id"],
                amount=amount,
                reason=REWARD_REASON,
                reference_type="outside_review",
                reference_id=review["id"],
            )
            if balance is None:
                return {"paid": 0, "skipped": "wallet_error"}
        client.table("outside_reviews").update(
            {"reward_amount": amount, "reward_paid_at": _now_iso(), "reward_skipped_reason": None}
        ).eq("id", review["id"]).execute()
        return {"paid": amount, "skipped": None}
    except Exception:
        logger.exception("Could not pay outside review reward for review %s", review.get("id"))
        return {"paid": 0, "skipped": "wallet_error"}


def approve(client, review: dict, pandit: dict, settings: dict, *, pay: bool = True,
            reviewed_by: Optional[str] = None, auto: bool = False) -> dict:
    """Publish a review, pay the reward (unless `pay` is False) and refresh
    the Pandit Ji's outside rating. Returns the reward result."""
    now = _now_iso()
    client.table("outside_reviews").update(
        {
            "status": "approved",
            "approved_at": review.get("approved_at") or now,
            "reviewed_at": now,
            "reviewed_by": reviewed_by,
            "auto_approved": auto,
            "admin_note": None,
        }
    ).eq("id", review["id"]).execute()
    reward = pay_reward(client, review, pandit, settings) if pay else {"paid": 0, "skipped": "admin_choice"}
    if not pay and not review.get("reward_paid_at"):
        client.table("outside_reviews").update({"reward_skipped_reason": "admin_choice"}).eq("id", review["id"]).execute()
    refresh_pandit_rating(client, review["pandit_id"])
    return reward
