from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator

import geo
from audit import write_audit_log
from db import service_supabase
from permissions import require_roles

router = APIRouter(prefix="/me/addresses", tags=["client-addresses"])


def _client():
    if service_supabase is None:
        raise HTTPException(status_code=500, detail="Address service is not configured.")
    return service_supabase


def _get_own_address_or_404(client, user_id: str, address_id: str) -> dict:
    resp = (
        client.table("client_addresses")
        .select("*")
        .eq("id", address_id)
        .eq("client_id", user_id)
        .limit(1)
        .execute()
    )
    rows = getattr(resp, "data", None) or []
    if not rows:
        raise HTTPException(status_code=404, detail="Address not found.")
    return rows[0]


def _clear_existing_default(client, user_id: str):
    client.table("client_addresses").update({"is_default": False}).eq(
        "client_id", user_id
    ).eq("is_default", True).execute()


@router.get("")
async def list_my_addresses(current_user: dict = Depends(require_roles("user"))):
    client = _client()
    resp = (
        client.table("client_addresses")
        .select("*")
        .eq("client_id", current_user["id"])
        .order("is_default", desc=True)
        .order("created_at", desc=True)
        .execute()
    )
    return {"items": getattr(resp, "data", None) or []}


@router.get("/default-pincode")
async def get_default_pincode(current_user: dict = Depends(require_roles("user", "pandit", "admin"))):
    """
    PIN code the "Find Pandit Ji" page pre-fills for a logged-in visitor:
    their default saved address's, or -- for a Pandit Ji with no saved
    addresses -- the PIN on their own Pandit Ji profile. None when
    there's nothing to go on, and the page then shows everyone.
    Lives under /me (not /pandits) so the public response cache never
    stores one person's answer for another.
    """
    client = _client()
    resp = (
        client.table("client_addresses")
        .select("pincode")
        .eq("client_id", current_user["id"])
        .order("is_default", desc=True)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = getattr(resp, "data", None) or []
    pincode = (rows[0].get("pincode") or "").strip() if rows else ""

    if not pincode and current_user.get("role") == "pandit":
        pandit_resp = (
            client.table("pandits")
            .select("pin")
            .eq("user_id", current_user["id"])
            .limit(1)
            .execute()
        )
        pandit_rows = getattr(pandit_resp, "data", None) or []
        pincode = str(pandit_rows[0].get("pin") or "").strip() if pandit_rows else ""

    return {"pincode": pincode or None}


@router.get("/default-location")
async def get_default_location(current_user: dict = Depends(require_roles("user", "pandit", "admin"))):
    """
    Where the "Find Pandit Ji" page measures distance from for a logged-in
    visitor: their default saved address (its pin, else its PIN code's
    centre) or, for a Pandit Ji with no saved address, their own profile
    location. Coordinates are rounded to ~100 m before they leave here.
    None when there's nothing to go on -- the page then asks for one.
    """
    client = _client()
    resp = (
        client.table("client_addresses")
        .select("id, label, city, pincode, latitude, longitude")
        .eq("client_id", current_user["id"])
        .order("is_default", desc=True)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    rows = getattr(resp, "data", None) or []
    if rows:
        address = rows[0]
        point = geo.address_point(address)
        return {
            "source": "address",
            "address_id": address["id"],
            "label": address.get("label"),
            "city": address.get("city"),
            "pincode": (address.get("pincode") or "").strip() or None,
            "latitude": round(point[0], 3) if point else None,
            "longitude": round(point[1], 3) if point else None,
        }

    if current_user.get("role") == "pandit":
        pandit_resp = (
            client.table("pandits")
            .select("pin, city, latitude, longitude")
            .eq("user_id", current_user["id"])
            .limit(1)
            .execute()
        )
        pandit_rows = getattr(pandit_resp, "data", None) or []
        if pandit_rows:
            pandit = pandit_rows[0]
            point = geo.as_point(pandit.get("latitude"), pandit.get("longitude")) or geo.resolve_pincode(pandit.get("pin"))
            return {
                "source": "pandit_profile",
                "address_id": None,
                "label": None,
                "city": pandit.get("city"),
                "pincode": str(pandit.get("pin") or "").strip() or None,
                "latitude": round(point[0], 3) if point else None,
                "longitude": round(point[1], 3) if point else None,
            }

    return {"source": None, "address_id": None, "label": None, "city": None, "pincode": None, "latitude": None, "longitude": None}


class _Coordinates(BaseModel):
    # Optional pin from "Use my current location" / dragging the map
    # marker. Both or neither: half a coordinate is meaningless.
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def both_or_neither(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be given together.")
        return self


def _warm_pincode(pincode: str):
    # Cache the PIN centre now, so distance lists (which only read the
    # cache) can place this address even without a dropped pin.
    try:
        geo.resolve_pincode(pincode)
    except Exception:
        pass


class AddressIn(_Coordinates):
    label: str = Field(min_length=1, max_length=50)
    address_line: str = Field(min_length=1, max_length=500)
    state: str = Field(min_length=1, max_length=120)
    city: str = Field(min_length=1, max_length=120)
    pincode: str = Field(min_length=1, max_length=12)
    is_default: bool = False


@router.post("")
async def add_address(
    payload: AddressIn,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(require_roles("user")),
):
    client = _client()

    existing_resp = (
        client.table("client_addresses")
        .select("id", count="exact")
        .eq("client_id", current_user["id"])
        .execute()
    )
    is_first_address = (getattr(existing_resp, "count", None) or 0) == 0
    make_default = payload.is_default or is_first_address

    if make_default:
        _clear_existing_default(client, current_user["id"])

    columns = {
        "client_id": current_user["id"],
        "label": payload.label.strip(),
        "address_line": payload.address_line.strip(),
        "state": payload.state.strip(),
        "city": payload.city.strip(),
        "pincode": payload.pincode.strip(),
        "is_default": make_default,
        "latitude": payload.latitude,
        "longitude": payload.longitude,
    }
    background_tasks.add_task(_warm_pincode, columns["pincode"])

    resp = client.table("client_addresses").insert(columns).select("*").execute()
    rows = getattr(resp, "data", None) or []
    if not rows:
        raise HTTPException(status_code=500, detail="Could not save this address.")

    write_audit_log(
        action="CLIENT_ADDRESS_ADDED",
        actor_id=str(current_user["id"]),
        entity="client_addresses",
        entity_id=str(rows[0]["id"]),
        payload={"label": columns["label"], "city": columns["city"]},
    )

    return {"message": "Address added successfully.", "address": rows[0]}


class AddressUpdateIn(_Coordinates):
    label: str = Field(min_length=1, max_length=50)
    address_line: str = Field(min_length=1, max_length=500)
    state: str = Field(min_length=1, max_length=120)
    city: str = Field(min_length=1, max_length=120)
    pincode: str = Field(min_length=1, max_length=12)


@router.patch("/{address_id}")
async def update_address(
    address_id: str,
    payload: AddressUpdateIn,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(require_roles("user")),
):
    client = _client()
    _get_own_address_or_404(client, current_user["id"], address_id)

    columns = {
        "label": payload.label.strip(),
        "address_line": payload.address_line.strip(),
        "state": payload.state.strip(),
        "city": payload.city.strip(),
        "pincode": payload.pincode.strip(),
        # A changed address without a new pin clears the old pin, so a
        # stale location never outlives the address it belonged to.
        "latitude": payload.latitude,
        "longitude": payload.longitude,
    }
    background_tasks.add_task(_warm_pincode, columns["pincode"])
    resp = client.table("client_addresses").update(columns).eq("id", address_id).select("*").execute()
    rows = getattr(resp, "data", None) or []
    if not rows:
        raise HTTPException(status_code=500, detail="Could not update this address.")

    write_audit_log(
        action="CLIENT_ADDRESS_UPDATED",
        actor_id=str(current_user["id"]),
        entity="client_addresses",
        entity_id=address_id,
        payload=columns,
    )

    return {"message": "Address updated successfully.", "address": rows[0]}


@router.patch("/{address_id}/default")
async def set_default_address(
    address_id: str,
    current_user: dict = Depends(require_roles("user")),
):
    client = _client()
    _get_own_address_or_404(client, current_user["id"], address_id)

    _clear_existing_default(client, current_user["id"])
    resp = (
        client.table("client_addresses")
        .update({"is_default": True})
        .eq("id", address_id)
        .select("*")
        .execute()
    )
    rows = getattr(resp, "data", None) or []

    write_audit_log(
        action="CLIENT_ADDRESS_DEFAULT_SET",
        actor_id=str(current_user["id"]),
        entity="client_addresses",
        entity_id=address_id,
        payload={},
    )

    return {"message": "Default address updated.", "address": rows[0] if rows else None}


@router.delete("/{address_id}")
async def delete_address(
    address_id: str,
    current_user: dict = Depends(require_roles("user")),
):
    client = _client()
    address = _get_own_address_or_404(client, current_user["id"], address_id)

    client.table("client_addresses").delete().eq("id", address_id).execute()

    # If the deleted address was the default and other addresses remain,
    # promote the most recently added one so there's always a sensible
    # default whenever at least one address exists.
    if address.get("is_default"):
        remaining_resp = (
            client.table("client_addresses")
            .select("id")
            .eq("client_id", current_user["id"])
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
        remaining = getattr(remaining_resp, "data", None) or []
        if remaining:
            client.table("client_addresses").update({"is_default": True}).eq(
                "id", remaining[0]["id"]
            ).execute()

    write_audit_log(
        action="CLIENT_ADDRESS_DELETED",
        actor_id=str(current_user["id"]),
        entity="client_addresses",
        entity_id=address_id,
        payload={"label": address.get("label")},
    )

    return {"message": "Address deleted successfully."}
