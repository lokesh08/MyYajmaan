"""
Wallet rewards granted for a new customer signup.

These are paid only once the account has passed its one-time email +
phone verification (see routers/otp.py), not at the moment the signup
form is submitted -- otherwise throwaway accounts with made-up contact
details could farm the bonus.
"""

import logging

from audit import write_audit_log
from db import service_supabase
from wallet import credit_wallet, get_active_coupon_amount

logger = logging.getLogger(__name__)

# Every new customer gets this fixed bonus, referred or not. It is
# intentionally not admin-configurable (unlike the referral reward).
SIGNUP_WALLET_BONUS = 25


def grant_signup_rewards(user: dict) -> None:
    """
    Credits the signup bonus and, if this customer signed up through a
    referral link (users.referred_by, recorded at registration), the
    referrer's reward. Callers must invoke this exactly once, when the
    account is released from verification. Never raises: a wallet
    problem must not undo a successful verification.
    """

    if user.get("role") != "user":
        return

    user_id = user["id"]

    try:
        credit_wallet(
            user_id=user_id,
            amount=SIGNUP_WALLET_BONUS,
            reason="signup_bonus",
            reference_type="user",
            reference_id=user_id,
        )
    except Exception:
        logger.exception("Could not credit signup bonus for user %s", user_id)

    referrer_id = user.get("referred_by")
    if not referrer_id or service_supabase is None:
        return

    try:
        reward_amount = get_active_coupon_amount("referral_signup")
        if not reward_amount:
            return

        credit_wallet(
            user_id=referrer_id,
            amount=reward_amount,
            reason="referral_signup",
            reference_type="user",
            reference_id=user_id,
        )
        write_audit_log(
            action="REFERRAL_SIGNUP_LINKED",
            actor_id=str(user_id),
            entity="users",
            entity_id=referrer_id,
            payload={
                "referred_user_id": user_id,
                "referred_email": user.get("email"),
                "reward_amount": reward_amount,
            },
        )
    except Exception:
        logger.exception("Could not credit referral reward for new user %s", user_id)


# New Pandit Ji get this once, when admin first approves their profile
# (not at sign-up, so unverified throwaway registrations can't farm it).
# Fixed like SIGNUP_WALLET_BONUS; the home page advertises it, so keep
# src/components/PanditJoinBenefits.jsx in step if it changes.
PANDIT_JOINING_BONUS = 51
PANDIT_JOINING_BONUS_REASON = "pandit_joining_bonus"


def grant_pandit_joining_bonus(pandit: dict) -> bool:
    """
    Credits PANDIT_JOINING_BONUS to the approved Pandit Ji's wallet,
    at most once per account -- approval can happen again after a
    rejection, so the ledger is checked first. Returns True when paid
    now. Never raises: a wallet problem must not undo the approval.
    """
    user_id = pandit.get("user_id")
    if not user_id or service_supabase is None:
        return False

    try:
        already = (
            service_supabase.table("wallet_transactions")
            .select("id")
            .eq("user_id", user_id)
            .eq("reason", PANDIT_JOINING_BONUS_REASON)
            .limit(1)
            .execute()
        )
        if getattr(already, "data", None):
            return False

        new_balance = credit_wallet(
            user_id=user_id,
            amount=PANDIT_JOINING_BONUS,
            reason=PANDIT_JOINING_BONUS_REASON,
            reference_type="pandit",
            reference_id=pandit.get("id"),
        )
        return new_balance is not None
    except Exception:
        logger.exception("Could not credit joining bonus for pandit %s", pandit.get("id"))
        return False
