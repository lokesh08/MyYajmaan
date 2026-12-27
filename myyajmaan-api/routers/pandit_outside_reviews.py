"""
Yajmaan side of outside reviews (see outside_reviews.py for the rules):

  POST /pandits/{pandit_id}/outside-reviews        submit (Yajmaan only)
  GET  /pandits/{pandit_id}/outside-reviews/mine   has this Yajmaan reviewed?
  GET  /pandits/{pandit_id}/outside-reviews        approved reviews (public)
"""

import time
import uuid
from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

import outside_reviews as rules
from audit import write_audit_log
from db import get_public_url_for_key, service_supabase, upload_image_to_bucket, validate_image_upload
from notifications import notify_user
from permissions import require_roles

router = APIRouter(prefix="/pandits/{pandit_id}/outside-reviews", tags=["outside-reviews"])


def _client():
    if service_supabase is None:
        raise HTTPException(status_code=500, detail="Reviews service is not configured.")
    return service_supabase


def _rows(resp) -> list:
    return getattr(resp, "data", None) or []


def _active_pandit_or_404(client, pandit_id: str) -> dict:
    rows = _rows(
        client.table("pandits")
        .select("id, user_id, name, display_name, is_active, verification_status")
        .eq("id", pandit_id)
        .limit(1)
        .execute()
    )
    pandit = rows[0] if rows else None
    if not pandit or not pandit.get("is_active") or pandit.get("verification_status") != "approved":
        raise HTTPException(status_code=404, detail="Pandit Ji not found.")
    return pandit


def _error(status: int, code: str, message: str):
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


@router.get("")
def list_outside_reviews(
    pandit_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=30),
):
    client = _client()
    start = (page - 1) * page_size
    resp = (
        client.table("outside_reviews")
        .select("id, client_id, rating, comment, puja_name, photo_urls, approved_at", count="exact")
        .eq("pandit_id", pandit_id)
        .eq("status", "approved")
        .order("approved_at", desc=True)
        .range(start, start + page_size - 1)
        .execute()
    )
    rows = _rows(resp)
    client_ids = list({row["client_id"] for row in rows if row.get("client_id")})
    names = {}
    if client_ids:
        users = _rows(client.table("users").select("id, full_name").in_("id", client_ids).execute())
        names = {u["id"]: u.get("full_name") for u in users}

    items = []
    for row in rows:
        full_name = (names.get(row.get("client_id")) or "").strip()
        items.append(
            {
                "id": row["id"],
                # First name only, like the home page testimonials.
                "reviewer_name": full_name.split(" ")[0] if full_name else "Yajmaan",
                "rating": row.get("rating"),
                "comment": row.get("comment"),
                "puja_name": row.get("puja_name"),
                "photo_urls": [get_public_url_for_key(key) for key in (row.get("photo_urls") or [])],
                "approved_at": row.get("approved_at"),
            }
        )
    total = getattr(resp, "count", None)
    return {"items": items, "total": total if total is not None else len(items), "page": page, "page_size": page_size}


@router.get("/mine")
def my_outside_review(pandit_id: str, current_user: dict = Depends(require_roles("user"))):
    client = _client()
    rows = _rows(
        client.table("outside_reviews")
        .select("id, rating, status, created_at")
        .eq("pandit_id", pandit_id)
        .eq("client_id", current_user["id"])
        .limit(1)
        .execute()
    )
    return {"review": rows[0] if rows else None}


@router.post("")
async def submit_outside_review(
    pandit_id: str,
    rating: int = Form(...),
    comment: str = Form(...),
    puja_name: str = Form(default=""),
    photos: List[UploadFile] = File(default=[]),
    current_user: dict = Depends(require_roles("user")),
):
    comment = (comment or "").strip()
    puja_name = (puja_name or "").strip()[:120]
    if not 1 <= rating <= 5:
        _error(400, "INVALID_RATING", "Please choose a rating from 1 to 5 stars.")
    if len(comment) < rules.MIN_COMMENT_LENGTH:
        _error(400, "FEEDBACK_TOO_SHORT", f"Please write at least {rules.MIN_COMMENT_LENGTH} characters of feedback.")
    if len(comment) > rules.MAX_COMMENT_LENGTH:
        _error(400, "FEEDBACK_TOO_LONG", f"Please keep your feedback under {rules.MAX_COMMENT_LENGTH} characters.")
    photos = [photo for photo in (photos or []) if photo.filename]
    if len(photos) > rules.MAX_PHOTOS:
        _error(400, "TOO_MANY_PHOTOS", f"Please attach at most {rules.MAX_PHOTOS} photos.")

    client = _client()
    pandit = _active_pandit_or_404(client, pandit_id)
    if pandit.get("user_id") and pandit["user_id"] == current_user["id"]:
        _error(400, "OWN_PROFILE", "You can't review your own profile.")

    existing = _rows(
        client.table("outside_reviews").select("id").eq("pandit_id", pandit_id).eq("client_id", current_user["id"]).limit(1).execute()
    )
    if existing:
        _error(409, "ALREADY_REVIEWED", "You have already shared feedback for this Pandit Ji.")

    # Validate every photo before uploading any.
    contents = []
    for photo in photos:
        content = await photo.read()
        if content:
            validate_image_upload(photo.content_type, content)
            contents.append((photo, content))
    photo_keys = []
    for index, (photo, content) in enumerate(contents):
        ext = "." + photo.filename.rsplit(".", 1)[-1].lower()[:5] if "." in photo.filename else ""
        path = f"outside-reviews/{pandit_id}/{uuid.uuid4().hex}-{int(time.time())}-{index}{ext}"
        photo_keys.append(upload_image_to_bucket(content, photo.content_type or "", path))

    try:
        inserted = _rows(
            client.table("outside_reviews")
            .insert(
                {
                    "pandit_id": pandit_id,
                    "client_id": current_user["id"],
                    "rating": rating,
                    "comment": comment,
                    "puja_name": puja_name or None,
                    "photo_urls": photo_keys,
                    "status": "pending",
                }
            )
            .execute()
        )
    except Exception as exc:
        # Unique (pandit_id, client_id): a double-submit raced past the check.
        if "uq_outside_reviews_pandit_client" in str(exc) or "duplicate key" in str(exc):
            _error(409, "ALREADY_REVIEWED", "You have already shared feedback for this Pandit Ji.")
        raise
    if not inserted:
        raise HTTPException(status_code=500, detail="Could not submit your feedback.")
    review = inserted[0]

    settings = rules.get_settings()
    status = "pending"
    if rules.should_auto_approve(rating, settings):
        reward = rules.approve(client, review, pandit, settings, pay=True, auto=True)
        status = "approved"
        await _notify_pandit_approved(pandit, rating, reward)
    else:
        await _notify_admins(client, current_user, pandit, rating, review["id"])

    write_audit_log(
        action="OUTSIDE_REVIEW_SUBMITTED",
        actor_id=str(current_user["id"]),
        entity="outside_reviews",
        entity_id=str(review["id"]),
        payload={"pandit_id": pandit_id, "rating": rating, "photo_count": len(photo_keys), "status": status},
    )

    message = (
        "Thank you! Your feedback is now live on the Pandit Ji's profile."
        if status == "approved"
        else "Thank you! Your feedback has been sent to our team for review."
    )
    return {"message": message, "status": status, "review": {"id": review["id"], "rating": rating, "status": status}}


async def _notify_admins(client, current_user: dict, pandit: dict, rating: int, review_id: str):
    try:
        admins = _rows(client.table("users").select("id").eq("role", "admin").execute())
        customer = current_user.get("full_name") or "A Yajmaan"
        pandit_name = pandit.get("display_name") or pandit.get("name") or "a Pandit Ji"
        for admin in admins:
            await notify_user(
                user_id=admin["id"],
                type="OUTSIDE_REVIEW_SUBMITTED",
                title="Outside review awaiting approval",
                message=f"{customer} gave {pandit_name} {rating} star(s) for a puja outside the app.",
                link="/admin/outside-reviews",
                metadata={"review_id": review_id},
            )
    except Exception:
        pass


async def _notify_pandit_approved(pandit: dict, rating: int, reward: dict):
    if not pandit.get("user_id"):
        return
    paid = reward.get("paid") or 0
    message = f"A Yajmaan's {rating}-star review is now on your profile."
    if paid:
        message += f" Rs. {paid:g} has been added to your wallet."
    try:
        await notify_user(
            user_id=pandit["user_id"],
            type="OUTSIDE_REVIEW_APPROVED",
            title="New Yajmaan review",
            message=message,
            link="/pandit/wallet" if paid else None,
            metadata={"reward": paid},
        )
    except Exception:
        pass
