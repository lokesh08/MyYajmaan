"""
Distance-based Pandit Ji discovery and travel charges:

  - geo: straight-line distance, the admin travel bands, band edges.
  - /pandits/browse with a yajmaan location: nearest first, bookable
    before "won't travel", unknown location last, >100 km left out,
    coordinates never exposed.
  - /pandits (booking Pandit step) and /pandits/{id}/travel.
  - Booking creation re-checks the Pandit Ji can serve the address and
    the travel charge wasn't under-shown.
  - Admin travel settings validation.
"""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

import geo
import permissions
from models import BookingIn
from routers import admin_settings, bookings, client_addresses, pandits
from tests.test_pandit_browse import FakeSupabase

CONFIG = geo.validate_travel_config(geo.DEFAULT_TRAVEL_CONFIG)

# Ajmer, roughly. 0.18 deg of latitude ~= 20 km.
HOME = (26.4499, 74.6399)


def _at(km_north):
    return HOME[0] + km_north / 111.2, HOME[1]


def _pandit(pid, km_north=None, travels=True, pin=None, created_at=0):
    lat, lng = _at(km_north) if km_north is not None else (None, None)
    return {
        "id": pid,
        "name": pid,
        "display_name": pid,
        "pin": pin,
        "latitude": lat,
        "longitude": lng,
        "travels_outstation": travels,
        "is_active": True,
        "verification_status": "approved",
        "created_at": created_at,
    }


# ---------------------------------------------------------------- geo

def test_haversine_matches_a_known_distance():
    # Ajmer -> Jaipur is ~ 125 km straight-line.
    assert 120 < geo.haversine_km(26.4499, 74.6399, 26.9124, 75.7873) < 130
    assert geo.haversine_km(*HOME, *HOME) == 0


@pytest.mark.parametrize(
    "distance, travels, status, charge",
    [
        (3, True, geo.NEARBY, 0),
        (10, True, geo.NEARBY, 0),  # band edge is inclusive
        (10.2, True, geo.TRAVEL, 300),
        (25, True, geo.TRAVEL, 300),
        (40, True, geo.TRAVEL, 500),
        (99, True, geo.TRAVEL, 1000),
        (40, False, geo.NOT_TRAVELLING, 0),
        (5, False, geo.NEARBY, 0),  # non-travellers still serve nearby
        (101, True, geo.OUT_OF_RANGE, 0),
        (None, True, geo.UNKNOWN, 0),
    ],
)
def test_travel_quote_bands(distance, travels, status, charge):
    quote = geo.travel_quote(distance, travels, CONFIG)
    assert quote["status"] == status
    assert quote["charge"] == charge
    assert quote["bookable"] == (status in (geo.NEARBY, geo.TRAVEL))


def test_validate_travel_config_rejects_unordered_bands():
    with pytest.raises(ValueError):
        geo.validate_travel_config({"free_km": 10, "bands": [{"up_to_km": 50, "charge": 500}, {"up_to_km": 25, "charge": 300}]})
    with pytest.raises(ValueError):
        geo.validate_travel_config({"free_km": 30, "bands": [{"up_to_km": 25, "charge": 300}]})
    with pytest.raises(ValueError):
        geo.validate_travel_config({"free_km": 10, "bands": [{"up_to_km": 25, "charge": -1}]})


def test_clean_pincode():
    assert geo.clean_pincode(" 305 001 ") == "305001"
    assert geo.clean_pincode("3050") is None
    assert geo.clean_pincode("005001") is None


# ------------------------------------------------------ browse by distance

TABLES = {
    "pandits": [
        _pandit("far-150km", 150, created_at=1),
        _pandit("travel-40km", 40, created_at=2),
        _pandit("near-2km", 2, created_at=3),
        _pandit("home-pin-approx", None, pin="305001", created_at=4),
        _pandit("no-travel-30km", 30, travels=False, created_at=5),
        _pandit("unknown", None, pin="999999", created_at=6),
        _pandit("travel-60km", 60, created_at=7),
    ],
    "pandit_puja": [
        {"pandit_id": "near-2km", "puja_id": "a", "price_override": 3100, "active": True},
        {"pandit_id": "travel-40km", "puja_id": "a", "price_override": 1100, "active": True},
        {"pandit_id": "travel-60km", "puja_id": "a", "price_override": 2100, "active": True},
        {"pandit_id": "no-travel-30km", "puja_id": "a", "price_override": 500, "active": True},
    ],
    "pujas": [{"id": "a", "base_price": 2000}],
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(pandits, "_anon_client", lambda: FakeSupabase(TABLES))
    monkeypatch.setattr(pandits, "convert_records_image_fields", lambda *_a, **_k: None)
    # PIN 305001's centre is ~5 km from HOME; 999999 is unknown.
    monkeypatch.setattr(geo, "bulk_pincode_points", lambda pins: {"305001": _at(5)})
    monkeypatch.setattr(geo, "resolve_pincode", lambda pin, **_k: _at(0) if pin == "305001" else None)
    monkeypatch.setattr(geo, "get_travel_config", lambda: CONFIG)
    app = FastAPI()
    app.include_router(pandits.router)
    return TestClient(app)


def _ids(resp):
    return [item["id"] for item in resp.json()["items"]]


def test_browse_by_distance_orders_groups_and_drops_far_pandits(client):
    resp = client.get("/pandits/browse", params={"lat": HOME[0], "lng": HOME[1]})
    assert resp.status_code == 200, resp.text
    assert _ids(resp) == ["near-2km", "home-pin-approx", "travel-40km", "travel-60km", "no-travel-30km", "unknown"]

    body = resp.json()
    assert body["total"] == 6
    assert body["location"]["source"] == "coords"
    assert body["location"]["free_km"] == 10 and body["location"]["max_km"] == 100
    travel = {item["id"]: item["travel"] for item in body["items"]}
    assert travel["near-2km"]["status"] == "nearby" and travel["near-2km"]["charge"] == 0
    assert travel["home-pin-approx"]["approximate"] is True
    assert travel["travel-40km"]["charge"] == 500
    assert travel["travel-60km"]["charge"] == 1000
    assert travel["no-travel-30km"]["status"] == "not_travelling" and travel["no-travel-30km"]["bookable"] is False
    assert travel["unknown"]["status"] == "unknown" and travel["unknown"]["bookable"] is False


def test_browse_never_exposes_pandit_coordinates(client):
    for item in client.get("/pandits/browse", params={"lat": HOME[0], "lng": HOME[1]}).json()["items"]:
        assert "latitude" not in item and "longitude" not in item


def test_browse_by_full_pincode_uses_its_centre(client):
    resp = client.get("/pandits/browse", params={"pincode": "305001"})
    assert resp.json()["location"]["source"] == "pincode"
    assert _ids(resp)[0] == "near-2km"


def test_browse_price_sort_keeps_unavailable_last(client):
    resp = client.get("/pandits/browse", params={"lat": HOME[0], "lng": HOME[1], "sort": "price_asc"})
    # Bookable by price (unpriced last within the group), then the rest.
    assert _ids(resp) == ["travel-40km", "travel-60km", "near-2km", "home-pin-approx", "no-travel-30km", "unknown"]


def test_browse_pages_in_distance_order(client):
    first = client.get("/pandits/browse", params={"lat": HOME[0], "lng": HOME[1], "page_size": 4})
    second = client.get("/pandits/browse", params={"lat": HOME[0], "lng": HOME[1], "page_size": 4, "page": 2})
    assert _ids(first) + _ids(second) == ["near-2km", "home-pin-approx", "travel-40km", "travel-60km", "no-travel-30km", "unknown"]


def test_browse_without_location_lists_everyone(client):
    resp = client.get("/pandits/browse")
    assert resp.json()["location"] is None
    assert len(_ids(resp)) == 7


def test_booking_pandit_step_gets_travel_and_order(client):
    resp = client.get("/pandits", params={"puja_id": "a", "lat": HOME[0], "lng": HOME[1]})
    assert resp.status_code == 200, resp.text
    rows = resp.json()
    assert [r["id"] for r in rows] == ["near-2km", "travel-40km", "travel-60km", "no-travel-30km"]
    assert rows[1]["travel"]["charge"] == 500 and rows[1]["price"] == 1100


def test_single_pandit_travel_quote(client):
    resp = client.get("/pandits/travel-40km/travel", params={"lat": HOME[0], "lng": HOME[1]})
    assert resp.status_code == 200
    assert resp.json()["travel"]["charge"] == 500
    assert "latitude" not in resp.json()

    unknown_user = client.get("/pandits/travel-40km/travel").json()
    assert unknown_user["travel"]["status"] == "no_user_location" and unknown_user["travel"]["bookable"] is True

    assert client.get("/pandits/missing/travel").status_code == 404


# ------------------------------------------------------------ booking check

class _Db:
    def __init__(self, tables):
        self.fake = FakeSupabase(tables)

    def table(self, name):
        return self.fake.table(name)


def _booking_payload(**overrides):
    return BookingIn(
        pandit_id=overrides.pop("pandit_id", "travel-40km"),
        date="2027-01-10",
        timeslot="10:00 AM",
        address_id=overrides.pop("address_id", "addr-1"),
        **overrides,
    )


@pytest.fixture
def booking_db(monkeypatch):
    tables = {
        "pandits": TABLES["pandits"],
        "client_addresses": [
            {"id": "addr-1", "client_id": "u1", "latitude": HOME[0], "longitude": HOME[1], "pincode": "305001"},
            {"id": "addr-x", "client_id": "someone-else", "latitude": _at(40)[0], "longitude": HOME[1], "pincode": "305001"},
        ],
    }
    monkeypatch.setattr(bookings, "service_supabase", _Db(tables))
    monkeypatch.setattr(geo, "bulk_pincode_points", lambda pins: {})
    monkeypatch.setattr(geo, "resolve_pincode", lambda pin, **_k: None)
    monkeypatch.setattr(geo, "get_travel_config", lambda: CONFIG)


def test_booking_travel_charge_computed_on_server(booking_db):
    travel = bookings._booking_travel("u1", _booking_payload(travel_charge=500))
    assert travel == {"travel_distance_km": 40.0, "travel_charge": 500.0}


def test_booking_rejects_undercharged_travel(booking_db):
    with pytest.raises(HTTPException) as exc:
        bookings._booking_travel("u1", _booking_payload(travel_charge=0))
    assert exc.value.status_code == 409
    assert exc.value.detail["code"] == "TRAVEL_CHARGE_CHANGED"


def test_booking_rejects_pandit_who_does_not_travel(booking_db):
    with pytest.raises(HTTPException) as exc:
        bookings._booking_travel("u1", _booking_payload(pandit_id="no-travel-30km"))
    assert exc.value.status_code == 400
    assert exc.value.detail["code"] == "PANDIT_NOT_SERVING_ADDRESS"


def test_booking_ignores_someone_elses_address_id(booking_db):
    # addr-x isn't u1's, so it's not used; the payload PIN can't be
    # located either -> no charge rather than a blocked booking.
    travel = bookings._booking_travel("u1", _booking_payload(address_id="addr-x", address_pincode="305001"))
    assert travel == {"travel_distance_km": None, "travel_charge": 0}


# ------------------------------------------------------------ settings + /me

class _AdminRoles:
    def table(self, _name):
        return FakeSupabase({"admin_roles": [{"user_id": "a1", "role_type": "super_admin"}]}).table("admin_roles")


def test_admin_travel_settings_validate_and_save(monkeypatch):
    saved = {}
    monkeypatch.setattr(admin_settings, "set_setting", lambda key, value, _by=None: saved.update({key: value}))
    monkeypatch.setattr(admin_settings, "write_audit_log", lambda **_k: None)
    monkeypatch.setattr(permissions, "service_supabase", _AdminRoles())
    app = FastAPI()
    app.include_router(admin_settings.router)
    app.dependency_overrides[permissions.get_current_user] = lambda: {"id": "a1", "role": "admin"}
    http = TestClient(app)

    bad = {"free_km": 10, "bands": [{"up_to_km": 50, "charge": 500}, {"up_to_km": 25, "charge": 300}]}
    good = {"free_km": 10, "bands": [{"up_to_km": 25, "charge": 350}, {"up_to_km": 100, "charge": 1200}]}
    assert http.put("/admin/settings/travel", json=bad).status_code == 400
    assert saved == {}
    resp = http.put("/admin/settings/travel", json=good)
    assert resp.status_code == 200, resp.text
    assert saved[geo.TRAVEL_BANDS_KEY]["bands"][0]["charge"] == 350


def test_default_location_uses_address_pin_rounded(monkeypatch):
    tables = {
        "client_addresses": [
            {"id": "a1", "client_id": "u1", "label": "Home", "city": "Ajmer", "pincode": "305001",
             "latitude": 26.449912, "longitude": 74.639934, "is_default": True, "created_at": 1},
        ]
    }
    monkeypatch.setattr(client_addresses, "service_supabase", FakeSupabase(tables))
    app = FastAPI()
    app.include_router(client_addresses.router)
    app.dependency_overrides[permissions.get_current_user] = lambda: {"id": "u1", "role": "user"}
    body = TestClient(app).get("/me/addresses/default-location").json()
    assert body["address_id"] == "a1"
    assert (body["latitude"], body["longitude"]) == (26.45, 74.64)
