"""
Admin moderation of outside reviews (see outside_reviews.py):

  GET  /admin/outside-reviews?status=&search=&page=   queue + counts
  POST /admin/outside-reviews/{id}/approve  {pay_reward}  publish (+ reward)
  POST /admin/outside-reviews/{id}/reject   {note}        never shown
  POST /admin/outside-reviews/{id}/hide     {note}        take an approved one down

Settings live at /admin/settings/outside-reviews (admin_settings.py).
"""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

import outside_reviews as rules
from audit import write_audit_log
from db import get_public_url_for_key, sanitize_or_filter_term, service_supabase
from notifications import notify_user
from permissions import require_admin_roles

router = APIRouter(prefix="/admin/outside-reviews", tags=["admin-outside-reviews"])

STATUSES = ("pending", "approved", "rejected", "hidden")


class ApproveIn(BaseModel):
    pay_reward: bool = True


class NoteIn(BaseModel):
    note: Optional[str] = Field(default=None, max_length=500)


def _client():
    if service_supabase is None:
        raise HTTPException(status_code=500, detail="Admin reviews service is not configured.")
    return service_supabase


def _rows(resp) -> list:
    return getattr(resp, "data", None) or []


def _review_or_404(client, review_id: str) -> dict:
    rows = _rows(client.table("outside_reviews").select("*").eq("id", review_id).limit(1).execute())
    if not rows:
        raise HTTPException(status_code=404, detail="Review not found.")
    return rows[0]


def _pandit(client, pandit_id: str) -> dict:
    rows = _rows(client.table("pandits").select("id, user_id, name, display_name").eq("id", pandit_id).limit(1).execute())
    return rows[0] if rows else {"id": pandit_id}


@router.get("")
async def list_outside_reviews(
    status: str = Query(default="pending"),
    search: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    current_user: dict = Depends(require_admin_roles()),
):
    client = _client()
    counts = {key: 0 for key in STATUSES}
    for row in _rows(client.table("outside_reviews").select("status").execute()):
        if row.get("status") in counts:
            counts[row["status"]] += 1

    query = client.table("outside_reviews").select("*", count="exact")
    if status in STATUSES:
        query = query.eq("status", status)

    # Commas, dots and brackets are PostgREST filter syntax: stripped so
    # the search text can't add its own conditions to the .or_() below.
    search = sanitize_or_filter_term(search.strip().replace("%", ""))
    if search:
        # Match Pandit Ji or Yajmaan names, then filter the reviews to them.
        pattern = f"%{search}%"
        pandit_ids = [
            row["id"]
            for row in _rows(
                client.table("pandits").select("id").or_(f"name.ilike.{pattern},display_name.ilike.{pattern}").limit(200).execute()
            )
        ]
        user_ids = [
            row["id"]
            for row in _rows(client.table("users").select("id").or_(f"full_name.ilike.{pattern},phone.ilike.{pattern}").limit(200).execute())
        ]
        filters = []
        if pandit_ids:
            filters.append(f"pandit_id.in.({','.join(pandit_ids)})")
        if user_ids:
            filters.append(f"client_id.in.({','.join(user_ids)})")
        if not filters:
            return {"items": [], "total": 0, "page": page, "page_size": page_size, "counts": counts}
        query = query.or_(",".join(filters))

    start = (page - 1) * page_size
    resp = query.order("created_at", desc=True).range(start, start + page_size - 1).execute()
    rows = _rows(resp)

    pandit_ids = list({row["pandit_id"] for row in rows})
    client_ids = list({row["client_id"] for row in rows})
    pandits = {
        row["id"]: row
        for row in (
            _rows(client.table("pandits").select("id, name, display_name, city").in_("id", pandit_ids).execute())
            if pandit_ids
            else []
        )
    }
    users = {
        row["id"]: row
        for row in (
            _rows(client.table("users").select("id, full_name, phone, email, created_at").in_("id", client_ids).execute())
            if client_ids
            else []
        )
    }
    for row in rows:
        row["pandit"] = pandits.get(row["pandit_id"]) or {}
        row["yajmaan"] = users.get(row["client_id"]) or {}
        row["photo_urls"] = [get_public_url_for_key(key) for key in (row.get("photo_urls") or [])]

    total = getattr(resp, "count", None)
    return {
        "items": rows,
        "total": total if total is not None else len(rows),
        "page": page,
        "page_size": page_size,
        "counts": counts,
        "settings": rules.get_settings(),
    }


@router.post("/{review_id}/approve")
async def approve_outside_review(
    review_id: str,
    payload: ApproveIn,
    current_user: dict = Depends(require_admin_roles()),
):
    client = _client()
    review = _review_or_404(client, review_id)
    if review["status"] == "approved":
        raise HTTPException(status_code=400, detail="This review is already approved.")
    pandit = _pandit(client, review["pandit_id"])
    settings = rules.get_settings()
    reward = rules.approve(client, review, pandit, settings, pay=payload.pay_reward, reviewed_by=current_user["id"])

    write_audit_log(
        action="OUTSIDE_REVIEW_APPROVED",
        actor_id=str(current_user["id"]),
        entity="outside_reviews",
        entity_id=review_id,
        payload={"pandit_id": review["pandit_id"], "rating": review["rating"], "reward_paid": reward["paid"], "reward_skipped": reward["skipped"]},
    )

    if pandit.get("user_id"):
        message = f"A Yajmaan's {review['rating']}-star review is now on your profile."
        if reward["paid"]:
            message += f" Rs. {reward['paid']:g} has been added to your wallet."
        try:
            await notify_user(
                user_id=pandit["user_id"],
                type="OUTSIDE_REVIEW_APPROVED",
                title="New Yajmaan review",
                message=message,
                link="/pandit/wallet" if reward["paid"] else None,
                metadata={"review_id": review_id, "reward": reward["paid"]},
            )
        except Exception:
            pass

    notes = {
        "monthly_cap": "Approved. No reward: this Pandit Ji already reached this month's reward limit.",
        "already_paid": "Approved. The reward was already paid earlier.",
        "admin_choice": "Approved without a reward.",
        "no_reward": "Approved. Reward is set to Rs. 0 in settings.",
        "no_account": "Approved. No reward: this Pandit Ji has no login account.",
        "wallet_error": "Approved, but the wallet credit failed. Please check the wallet ledger.",
    }
    message = f"Approved and Rs. {reward['paid']:g} credited to the Pandit Ji." if reward["paid"] else notes.get(reward["skipped"], "Approved.")
    return {"message": message, "reward": reward}


async def _set_status(review_id: str, status: str, allowed_from: tuple, payload: NoteIn, current_user: dict, action: str):
    client = _client()
    review = _review_or_404(client, review_id)
    if review["status"] not in allowed_from:
        raise HTTPException(status_code=400, detail=f"A {review['status']} review can't be {status}.")
    client.table("outside_reviews").update(
        {
            "status": status,
            "admin_note": (payload.note or "").strip() or None,
            "reviewed_by": current_user["id"],
            "reviewed_at": rules._now_iso(),
        }
    ).eq("id", review_id).execute()
    if review["status"] == "approved":
        rules.refresh_pandit_rating(client, review["pandit_id"])
    write_audit_log(
        action=action,
        actor_id=str(current_user["id"]),
        entity="outside_reviews",
        entity_id=review_id,
        payload={"pandit_id": review["pandit_id"], "from": review["status"]},
    )


@router.post("/{review_id}/reject")
async def reject_outside_review(review_id: str, payload: NoteIn, current_user: dict = Depends(require_admin_roles())):
    await _set_status(review_id, "rejected", ("pending",), payload, current_user, "OUTSIDE_REVIEW_REJECTED")
    return {"message": "Review rejected. It won't be shown."}


@router.post("/{review_id}/hide")
async def hide_outside_review(review_id: str, payload: NoteIn, current_user: dict = Depends(require_admin_roles())):
    await _set_status(review_id, "hidden", ("approved",), payload, current_user, "OUTSIDE_REVIEW_HIDDEN")
    return {"message": "Review hidden from the Pandit Ji's profile. Any reward already paid stays with the Pandit Ji."}
