"""
Distance-based Pandit Ji discovery: straight-line distance, the
admin-configured travel-charge bands, and PIN code -> location lookup.

Where a point comes from, best first:
  * a pin dropped on the map (pandits.latitude/longitude set by admin,
    client_addresses.latitude/longitude from "Use my location" / pin);
  * the centre of its PIN code (pincode_locations), as an approximation.

PIN centres are cached in pincode_locations. They come from the India
Post directory import (scripts/import_pincode_locations.py) or, for a
PIN not in it yet, from OpenStreetMap's Nominatim. Nominatim's usage
policy allows at most 1 request a second with an identifying
User-Agent, so remote lookups are serialised and throttled here, and
list endpoints only ever read the cache (see bulk_pincode_points).
"""

import logging
import math
import os
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional, Tuple

import httpx

from app_settings import get_setting
from db import service_supabase

logger = logging.getLogger(__name__)

TRAVEL_BANDS_KEY = "travel_charge_bands"
DEFAULT_TRAVEL_CONFIG = {
    "free_km": 10,
    "bands": [
        {"up_to_km": 25, "charge": 300},
        {"up_to_km": 50, "charge": 500},
        {"up_to_km": 100, "charge": 1000},
    ],
}
MAX_SUPPORTED_KM = 500

# Travel status of one Pandit Ji for one yajmaan location.
NEARBY = "nearby"                    # within the free base radius
TRAVEL = "travel"                    # further, Pandit Ji travels: + charge
NOT_TRAVELLING = "not_travelling"    # further, Pandit Ji doesn't travel
OUT_OF_RANGE = "out_of_range"        # beyond the last band: never shown
UNKNOWN = "unknown"                  # Pandit Ji's location isn't known
NO_USER_LOCATION = "no_user_location"  # yajmaan's location isn't known

BOOKABLE_STATUSES = {NEARBY, TRAVEL, NO_USER_LOCATION}

PINCODE_RE = re.compile(r"^[1-9][0-9]{5}$")
NOMINATIM_URL = os.getenv("NOMINATIM_URL", "https://nominatim.openstreetmap.org")
# Nominatim requires an identifying User-Agent; set GEOCODER_USER_AGENT
# to your app name + contact URL in production.
GEOCODER_USER_AGENT = os.getenv("GEOCODER_USER_AGENT", "pandit-booking-platform/1.0")
GEOCODER_ENABLED = os.getenv("GEOCODER_ENABLED", "true").lower() not in ("0", "false", "no")
NOT_FOUND_RETRY_DAYS = 30

_remote_lock = threading.Lock()
_last_remote_call = 0.0


# ---------------------------------------------------------------- distance

def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Straight-line ("as the crow flies") distance in km."""
    radius = 6371.0088
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(a)))


def as_point(lat, lng) -> Optional[Tuple[float, float]]:
    try:
        lat_f, lng_f = float(lat), float(lng)
    except (TypeError, ValueError):
        return None
    if not (-90 <= lat_f <= 90 and -180 <= lng_f <= 180) or (lat_f == 0 and lng_f == 0):
        return None
    return lat_f, lng_f


def clean_pincode(value) -> Optional[str]:
    pin = "".join(str(value or "").split())
    return pin if PINCODE_RE.match(pin) else None


# ------------------------------------------------------------- travel bands

def validate_travel_config(config: dict) -> dict:
    """Normalised copy of a travel config, or ValueError explaining what's wrong."""
    if not isinstance(config, dict):
        raise ValueError("Travel settings must be an object.")
    try:
        free_km = float(config.get("free_km"))
    except (TypeError, ValueError):
        raise ValueError("Free distance must be a number.")
    if not (0 <= free_km <= MAX_SUPPORTED_KM):
        raise ValueError(f"Free distance must be between 0 and {MAX_SUPPORTED_KM} km.")

    bands = []
    previous = free_km
    for index, band in enumerate(config.get("bands") or [], start=1):
        try:
            up_to = float(band.get("up_to_km"))
            charge = float(band.get("charge"))
        except (TypeError, ValueError, AttributeError):
            raise ValueError(f"Band {index}: distance and charge must be numbers.")
        if up_to <= previous:
            raise ValueError(f"Band {index}: 'up to' distance must be more than {previous:g} km.")
        if up_to > MAX_SUPPORTED_KM:
            raise ValueError(f"Band {index}: distance can't be more than {MAX_SUPPORTED_KM} km.")
        if not (0 <= charge <= 100000):
            raise ValueError(f"Band {index}: charge must be between 0 and 100000.")
        bands.append({"up_to_km": up_to, "charge": round(charge, 2)})
        previous = up_to

    return {"free_km": free_km, "bands": bands}


def get_travel_config() -> dict:
    stored = get_setting(TRAVEL_BANDS_KEY, None)
    if stored:
        try:
            return validate_travel_config(stored)
        except ValueError:
            logger.warning("Stored travel bands are invalid; using defaults.")
    return validate_travel_config(DEFAULT_TRAVEL_CONFIG)


def max_reach_km(config: dict) -> float:
    bands = config.get("bands") or []
    return bands[-1]["up_to_km"] if bands else config["free_km"]


def travel_quote(distance_km: Optional[float], travels_outstation: bool, config: dict) -> dict:
    """
    What a Pandit Ji at `distance_km` from the yajmaan means for them:
    status (see the constants above), the charge, and whether they can be
    booked. Band edges are inclusive: exactly 10 km is still free.
    """
    if distance_km is None:
        return {"status": UNKNOWN, "distance_km": None, "charge": 0.0, "bookable": False}

    distance = round(float(distance_km), 1)
    base = {"distance_km": distance, "charge": 0.0}
    if distance <= config["free_km"]:
        return {**base, "status": NEARBY, "bookable": True}

    band = next((b for b in config.get("bands") or [] if distance <= b["up_to_km"]), None)
    if band is None:
        return {**base, "status": OUT_OF_RANGE, "bookable": False}
    if not travels_outstation:
        return {**base, "status": NOT_TRAVELLING, "bookable": False}
    return {**base, "status": TRAVEL, "charge": float(band["charge"]), "bookable": True}


def no_location_quote() -> dict:
    return {"status": NO_USER_LOCATION, "distance_km": None, "charge": 0.0, "bookable": True}


# ------------------------------------------------------------ PIN lookups

def bulk_pincode_points(pincodes: Iterable) -> dict:
    """{pincode: (lat, lng)} from the cache only -- never calls out."""
    pins = sorted({p for p in (clean_pincode(v) for v in pincodes) if p})
    if not pins or service_supabase is None:
        return {}
    points = {}
    try:
        for start in range(0, len(pins), 200):
            resp = (
                service_supabase.table("pincode_locations")
                .select("pincode, latitude, longitude")
                .in_("pincode", pins[start : start + 200])
                .execute()
            )
            for row in getattr(resp, "data", None) or []:
                point = as_point(row.get("latitude"), row.get("longitude"))
                if point:
                    points[row["pincode"]] = point
    except Exception:
        logger.exception("Could not read pincode_locations.")
    return points


def _cached_row(pin: str) -> Optional[dict]:
    if service_supabase is None:
        return None
    try:
        resp = (
            service_supabase.table("pincode_locations")
            .select("pincode, latitude, longitude, source, updated_at")
            .eq("pincode", pin)
            .limit(1)
            .execute()
        )
        rows = getattr(resp, "data", None) or []
        return rows[0] if rows else None
    except Exception:
        logger.exception("Could not read pincode_locations for %s.", pin)
        return None


def _store(pin: str, point: Optional[Tuple[float, float]], place_name: Optional[str], source: str):
    if service_supabase is None:
        return
    try:
        service_supabase.table("pincode_locations").upsert(
            {
                "pincode": pin,
                "latitude": point[0] if point else None,
                "longitude": point[1] if point else None,
                "place_name": place_name,
                "source": source,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            on_conflict="pincode",
        ).execute()
    except Exception:
        logger.exception("Could not cache pincode location for %s.", pin)


def _nominatim_get(path: str, params: dict) -> list:
    """One throttled Nominatim request (max 1/second across this process)."""
    global _last_remote_call
    with _remote_lock:
        wait = 1.1 - (time.monotonic() - _last_remote_call)
        if wait > 0:
            time.sleep(wait)
        try:
            response = httpx.get(
                f"{NOMINATIM_URL}{path}",
                params={**params, "format": "jsonv2"},
                headers={"User-Agent": GEOCODER_USER_AGENT, "Accept-Language": "en"},
                timeout=6.0,
            )
            response.raise_for_status()
            data = response.json()
            return data if isinstance(data, list) else []
        finally:
            _last_remote_call = time.monotonic()


def resolve_pincode(value, allow_remote: bool = True) -> Optional[Tuple[float, float]]:
    """
    Centre of a PIN code: from the cache, else (allow_remote) looked up on
    Nominatim and cached -- including "not found", which is retried only
    after NOT_FOUND_RETRY_DAYS so a bad PIN can't trigger a call each time.
    """
    pin = clean_pincode(value)
    if not pin:
        return None

    row = _cached_row(pin)
    if row:
        point = as_point(row.get("latitude"), row.get("longitude"))
        if point:
            return point
        if row.get("source") == "not_found":
            try:
                checked = datetime.fromisoformat(str(row.get("updated_at")).replace("Z", "+00:00"))
                if datetime.now(timezone.utc) - checked < timedelta(days=NOT_FOUND_RETRY_DAYS):
                    return None
            except ValueError:
                pass

    if not (allow_remote and GEOCODER_ENABLED):
        return None

    try:
        results = _nominatim_get("/search", {"postalcode": pin, "countrycodes": "in", "limit": 1})
    except Exception:
        logger.warning("PIN code lookup failed for %s.", pin, exc_info=True)
        return None

    point = as_point(results[0].get("lat"), results[0].get("lon")) if results else None
    _store(pin, point, results[0].get("display_name") if results else None, "nominatim" if point else "not_found")
    return point


def search_places(query: str, limit: int = 5) -> list:
    """Free-text place search for admin's pin picker ("find on map")."""
    q = (query or "").strip()
    if not q or not GEOCODER_ENABLED:
        return []
    results = _nominatim_get("/search", {"q": q, "countrycodes": "in", "limit": max(1, min(limit, 8))})
    places = []
    for item in results:
        point = as_point(item.get("lat"), item.get("lon"))
        if point:
            places.append({"latitude": point[0], "longitude": point[1], "label": item.get("display_name")})
    return places


# ------------------------------------------------------------ Pandit Ji

def pandit_point(pandit: dict, pin_points: dict) -> Tuple[Optional[Tuple[float, float]], Optional[str]]:
    """(point, precision) -- 'exact' for a dropped pin, 'approx' for the PIN centre."""
    point = as_point(pandit.get("latitude"), pandit.get("longitude"))
    if point:
        return point, "exact"
    pin = clean_pincode(pandit.get("pin"))
    if pin and pin in pin_points:
        return pin_points[pin], "approx"
    return None, None


def quote_for_pandit(pandit: dict, user_point, pin_points: dict, config: dict) -> dict:
    if not user_point:
        return no_location_quote()
    point, precision = pandit_point(pandit, pin_points)
    distance = haversine_km(user_point[0], user_point[1], point[0], point[1]) if point else None
    quote = travel_quote(distance, bool(pandit.get("travels_outstation", True)), config)
    quote["approximate"] = precision == "approx"
    return quote


def address_point(address: dict) -> Optional[Tuple[float, float]]:
    """A saved address's pin, else its PIN centre (looked up if needed)."""
    if not address:
        return None
    return as_point(address.get("latitude"), address.get("longitude")) or resolve_pincode(
        address.get("pincode") or address.get("address_pincode")
    )
