"""
Fill pincode_locations, the PIN code -> approximate location table the
distance-based Find Pandit Ji page uses until a Pandit Ji / address has
an exact map pin.

1) Bulk import from the India Post "All India Pincode Directory" CSV
   (data.gov.in, free). It has one row per post office with `pincode`,
   `latitude`, `longitude` columns; offices of one PIN are averaged and
   obviously wrong coordinates (outside India, "NA") are skipped:

       python scripts/import_pincode_locations.py --csv path/to/pincode_directory.csv

2) Look up, one per second on OpenStreetMap, every PIN that a Pandit Ji
   or saved address uses but the table doesn't have yet:

       python scripts/import_pincode_locations.py --lookup-missing

3) Or import the GeoNames India postal code file (free, no key, CC BY 4.0
   - credit "GeoNames" where the distances are shown). Download
   https://download.geonames.org/export/zip/IN.zip, unzip, then:

       python scripts/import_pincode_locations.py --geonames path/to/IN.txt

4) Or download the India Post directory straight from the data.gov.in API
   (key from data.gov.in -> My Account, kept in .env as DATA_GOV_IN_API_KEY):

       python scripts/import_pincode_locations.py --api

Add --sql-out DIR to also write ready-to-paste SQL files (INSERT ... ON
CONFLICT) for running the import in another environment's SQL editor.

These can be combined; run from the myyajmaan-api folder with the target
environment's SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.
"""

import argparse
import csv
import os
import statistics
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone

import logging

import httpx
from dotenv import load_dotenv

# httpx logs full request URLs, which would print the API key.
logging.getLogger("httpx").setLevel(logging.WARNING)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import geo  # noqa: E402
from db import service_supabase  # noqa: E402

# Pick up DATA_GOV_IN_API_KEY from the repo-root .env too (never overrides).
load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".env"))

# India Post "All India Pincode Directory till last month" on data.gov.in.
DEFAULT_RESOURCE_ID = "5c2f62fe5afa4119a499fec9d604d5bd"
API_URL = "https://api.data.gov.in/resource/{resource_id}"
API_PAGE_SIZE = 1000

# Generous bounding box around India; anything outside is a data error.
LAT_RANGE = (6.0, 37.5)
LNG_RANGE = (68.0, 97.5)


def _float(value):
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def _column(fieldnames, *candidates):
    lowered = {name.lower().strip(): name for name in fieldnames or []}
    for candidate in candidates:
        if candidate in lowered:
            return lowered[candidate]
    return None


def _in_india(lat, lng) -> bool:
    return LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LNG_RANGE[0] <= lng <= LNG_RANGE[1]


def _office_point(lat_raw, lng_raw):
    """One post office's (lat, lng), or None. Swapped columns are a common
    data-entry error in this directory, and India's lat/lng ranges don't
    overlap, so a swapped pair is recognised and fixed."""
    lat, lng = _float(lat_raw), _float(lng_raw)
    if lat is None or lng is None:
        return None
    if _in_india(lat, lng):
        return lat, lng
    if _in_india(lng, lat):
        return lng, lat
    return None


def collect_points(records, pin_key, lat_key, lng_key, points=None):
    points = points if points is not None else defaultdict(list)
    for row in records:
        pin = geo.clean_pincode(row.get(pin_key))
        point = _office_point(row.get(lat_key), row.get(lng_key))
        if pin and point:
            points[pin].append(point)
    return points


def to_rows(points, source="india_post"):
    """Median of a PIN's offices: one mistyped office can't drag the centre
    hundreds of km away the way an average would."""
    now = datetime.now(timezone.utc).isoformat()
    return [
        {
            "pincode": pin,
            "latitude": round(statistics.median(p[0] for p in pts), 6),
            "longitude": round(statistics.median(p[1] for p in pts), 6),
            "source": source,
            "updated_at": now,
        }
        for pin, pts in sorted(points.items())
    ]


def _kept_pins():
    """PIN codes already placed by an OpenStreetMap lookup. A bulk import
    only adds new PINs and replaces "not found" rows; it never overwrites
    those."""
    kept, start = set(), 0
    while True:
        page = (
            service_supabase.table("pincode_locations")
            .select("pincode")
            .eq("source", "nominatim")
            .range(start, start + 999)
            .execute()
            .data
            or []
        )
        kept.update(r["pincode"] for r in page)
        if len(page) < 1000:
            return kept
        start += 1000


def save_rows(rows) -> int:
    kept = _kept_pins()
    rows = [r for r in rows if r["pincode"] not in kept]
    if kept:
        print(f"  keeping {len(kept)} PIN codes already placed by OpenStreetMap")
    for start in range(0, len(rows), 500):
        service_supabase.table("pincode_locations").upsert(rows[start : start + 500], on_conflict="pincode").execute()
        print(f"  saved {min(start + 500, len(rows))}/{len(rows)}")
    return len(rows)


def read_csv(path: str):
    with open(path, newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        pin_col = _column(reader.fieldnames, "pincode", "pin", "pin code")
        lat_col = _column(reader.fieldnames, "latitude", "lat")
        lng_col = _column(reader.fieldnames, "longitude", "long", "lng", "lon")
        if not (pin_col and lat_col and lng_col):
            raise SystemExit(f"CSV needs pincode, latitude and longitude columns; found {reader.fieldnames}")
        return collect_points(reader, pin_col, lat_col, lng_col)


def read_geonames(path: str):
    """GeoNames postal code dump: tab separated, no header; column 2 is the
    PIN, 10 and 11 are latitude / longitude."""
    with open(path, newline="", encoding="utf-8") as handle:
        rows = (
            {"pincode": cols[1], "latitude": cols[9], "longitude": cols[10]}
            for cols in csv.reader(handle, delimiter="\t", quoting=csv.QUOTE_NONE)
            if len(cols) >= 11 and cols[0] == "IN"
        )
        return collect_points(rows, "pincode", "latitude", "longitude")


def read_api(resource_id: str):
    api_key = (os.getenv("DATA_GOV_IN_API_KEY") or "").strip()
    if not api_key:
        raise SystemExit("Set DATA_GOV_IN_API_KEY in .env (data.gov.in -> My Account -> API key).")
    url = API_URL.format(resource_id=resource_id)
    points = defaultdict(list)
    offset, total = 0, None
    with httpx.Client(timeout=120) as client:
        while True:
            params = {"api-key": api_key, "format": "json", "limit": API_PAGE_SIZE, "offset": offset}
            for attempt in range(4):
                try:
                    response = client.get(url, params=params)
                    response.raise_for_status()
                    body = response.json()
                    break
                except (httpx.HTTPError, ValueError) as exc:
                    if attempt == 3:
                        # Never echo the URL: it carries the API key.
                        raise SystemExit(f"data.gov.in request failed at offset {offset}: {type(exc).__name__}")
                    time.sleep(5 * (attempt + 1))
            if body.get("status") not in (None, "ok"):
                raise SystemExit(f"data.gov.in error: {body.get('message') or body.get('status')}")
            records = body.get("records") or []
            if total is None:
                total = int(body.get("total") or 0)
                fields = [f.get("id") for f in body.get("field") or []]
                print(f"Resource: {body.get('title')} ({total} rows)")
                if not {"pincode", "latitude", "longitude"} <= set(fields or ["pincode", "latitude", "longitude"]):
                    raise SystemExit(f"Resource has no pincode/latitude/longitude columns: {fields}")
            if not records:
                break
            collect_points(records, "pincode", "latitude", "longitude", points)
            offset += len(records)
            print(f"  downloaded {offset}/{total} rows, {len(points)} PIN codes so far")
            if total and offset >= total:
                break
    return points


def write_sql(rows, out_dir: str, per_file: int = 5000) -> int:
    os.makedirs(out_dir, exist_ok=True)
    files = 0
    for start in range(0, len(rows), per_file):
        chunk = rows[start : start + per_file]
        files += 1
        values = ",\n".join(
            f"('{r['pincode']}',{r['latitude']},{r['longitude']},'{r['source']}',now())" for r in chunk
        )
        path = os.path.join(out_dir, f"pincode_locations_{files:02d}.sql")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(
                f"-- pincode_locations part {files}: {len(chunk)} PIN codes\n"
                "INSERT INTO public.pincode_locations (pincode, latitude, longitude, source, updated_at) VALUES\n"
                f"{values}\n"
                "ON CONFLICT (pincode) DO UPDATE SET latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude,\n"
                "  source = EXCLUDED.source, place_name = NULL, updated_at = EXCLUDED.updated_at\n"
                "WHERE pincode_locations.source <> 'nominatim';\n"
            )
        print(f"  wrote {path}")
    return files


def lookup_missing() -> int:
    pins = set()
    for row in service_supabase.table("pandits").select("pin").execute().data or []:
        pins.add(geo.clean_pincode(row.get("pin")))
    for row in service_supabase.table("client_addresses").select("pincode").execute().data or []:
        pins.add(geo.clean_pincode(row.get("pincode")))
    pins.discard(None)

    known = set(geo.bulk_pincode_points(pins))
    missing = sorted(pins - known)
    print(f"{len(pins)} PIN codes in use, {len(missing)} without a location.")
    found = 0
    for index, pin in enumerate(missing, start=1):
        point = geo.resolve_pincode(pin)
        found += 1 if point else 0
        print(f"  [{index}/{len(missing)}] {pin}: {point or 'not found'}")
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", help="India Post pincode directory CSV to import")
    parser.add_argument("--geonames", help="GeoNames IN.txt postal code file to import")
    parser.add_argument("--api", action="store_true", help="download the directory from the data.gov.in API")
    parser.add_argument("--resource-id", default=DEFAULT_RESOURCE_ID, help="data.gov.in resource id for --api")
    parser.add_argument("--sql-out", help="also write ready-to-paste SQL files into this folder")
    parser.add_argument("--no-save", action="store_true", help="don't write to the database (only --sql-out)")
    parser.add_argument("--lookup-missing", action="store_true", help="look up PINs in use but not in the table")
    args = parser.parse_args()
    if not (args.csv or args.geonames or args.api or args.lookup_missing):
        parser.error("give --csv, --geonames, --api and/or --lookup-missing")
    if service_supabase is None and not args.no_save:
        raise SystemExit("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not configured.")

    # India Post (office level) wins over GeoNames for a PIN both have.
    by_pin = {}
    if args.geonames:
        by_pin.update((r["pincode"], r) for r in to_rows(read_geonames(args.geonames), "geonames"))
    india_post = defaultdict(list)
    if args.csv:
        for pin, pts in read_csv(args.csv).items():
            india_post[pin].extend(pts)
    if args.api:
        for pin, pts in read_api(args.resource_id).items():
            india_post[pin].extend(pts)
    by_pin.update((r["pincode"], r) for r in to_rows(india_post))
    rows = [by_pin[pin] for pin in sorted(by_pin)]
    if rows:
        print(f"{len(rows)} PIN codes with a location.")
        if args.sql_out:
            print(f"Wrote {write_sql(rows, args.sql_out)} SQL file(s) to {args.sql_out}.")
        if not args.no_save:
            print(f"Saved {save_rows(rows)} PIN codes to pincode_locations.")
    if args.lookup_missing:
        print(f"Looked up {lookup_missing()} more PIN codes on OpenStreetMap.")


if __name__ == "__main__":
    main()
