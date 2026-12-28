import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import iconUrl from "leaflet/dist/images/marker-icon.png";
import iconRetinaUrl from "leaflet/dist/images/marker-icon-2x.png";
import shadowUrl from "leaflet/dist/images/marker-shadow.png";

import { t } from "../i18n";
import { LocateFixed } from "lucide-react";

const pinIcon = L.icon({ iconUrl, iconRetinaUrl, shadowUrl, iconSize: [25, 41], iconAnchor: [12, 41] });

// Centre of India, for an empty picker.
const INDIA_CENTER = { lat: 22.9734, lng: 78.6569 };

function round6(value) {
  return Math.round(value * 1e6) / 1e6;
}

function ClickToPlace({ onPick }) {
  useMapEvents({
    click(event) {
      onPick({ lat: round6(event.latlng.lat), lng: round6(event.latlng.lng) });
    },
  });
  return null;
}

function FlyTo({ point, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.setView([point.lat, point.lng], Math.max(map.getZoom(), zoom), { animate: true });
  }, [point, zoom, map]);
  return null;
}

/**
 * Map with one draggable pin. Tap the map or drag the pin to the exact
 * spot; "Use my current location" asks the browser. `onSearch(query)`
 * (optional, admin) returns candidate places [{ latitude, longitude,
 * label }] to jump to before fine-tuning by hand.
 *
 * value: { lat, lng } | null   onChange(value | null)
 */
export default function LocationPicker({ value, onChange, onSearch, hint, height = 260 }) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [flyTarget, setFlyTarget] = useState(null);
  const markerRef = useRef(null);

  const center = useMemo(() => (value ? value : INDIA_CENTER), [value]);

  function place(point) {
    onChange(point);
    setFlyTarget(point);
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setGeoError(t("Your browser can't share its location. Please drop the pin on the map."));
      return;
    }
    setLocating(true);
    setGeoError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        place({ lat: round6(position.coords.latitude), lng: round6(position.coords.longitude) });
      },
      () => {
        setLocating(false);
        setGeoError(t("Couldn't get your location. Please allow location access, or drop the pin on the map."));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  async function runSearch(event) {
    event?.preventDefault();
    if (!onSearch || query.trim().length < 3) return;
    setSearching(true);
    try {
      const items = (await onSearch(query.trim())) || [];
      setResults(items);
      if (items.length === 1) {
        place({ lat: round6(items[0].latitude), lng: round6(items[0].longitude) });
        setResults([]);
      }
    } catch (error) {
      setGeoError(error?.message || t("Map search is unavailable right now. Please drop the pin by hand."));
    } finally {
      setSearching(false);
    }
  }

  const dragHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (!marker) return;
        const { lat, lng } = marker.getLatLng();
        onChange({ lat: round6(lat), lng: round6(lng) });
      },
    }),
    [onChange],
  );

  return (
    <div className="space-y-2">
      {onSearch ? (
        <div className="relative">
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") runSearch(event);
              }}
              placeholder={t("Search area, address or PIN code")}
              className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100"
            />
            <button
              type="button"
              onClick={runSearch}
              disabled={searching || query.trim().length < 3}
              className="interactive-button shrink-0 rounded-xl border border-amber-200 px-3 py-2 text-xs font-semibold text-maroon disabled:opacity-60"
            >
              {searching ? t("Searching...") : t("Find on map")}
            </button>
          </div>
          {results.length > 1 ? (
            <div className="absolute left-0 top-full z-[1000] mt-1 w-full overflow-hidden rounded-xl border border-amber-100 bg-white shadow-lg">
              {results.map((item) => (
                <button
                  key={`${item.latitude},${item.longitude}`}
                  type="button"
                  onClick={() => {
                    place({ lat: round6(item.latitude), lng: round6(item.longitude) });
                    setResults([]);
                  }}
                  className="block w-full px-3 py-2 text-left text-xs text-slate-600 hover:bg-amber-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-amber-200" style={{ height }}>
        <MapContainer center={[center.lat, center.lng]} zoom={value ? 15 : 5} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ClickToPlace onPick={place} />
          <FlyTo point={flyTarget} zoom={15} />
          {value ? <Marker position={[value.lat, value.lng]} icon={pinIcon} draggable eventHandlers={dragHandlers} ref={markerRef} /> : null}
        </MapContainer>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={locating}
          className="interactive-button rounded-full border border-amber-200 bg-white px-3 py-1.5 font-semibold text-maroon hover:bg-amber-50 disabled:opacity-60"
        >
          <span className="inline-flex items-center gap-1.5"><LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />{locating ? t("Locating...") : t("Use my current location")}</span>
        </button>
        {value ? (
          <>
            <span className="text-slate-400">
              {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
            </span>
            <button type="button" onClick={() => onChange(null)} className="font-semibold text-slate-500 underline hover:text-rose-600">
              {t("Remove pin")}
            </button>
          </>
        ) : (
          <span className="text-slate-400">{hint || t("Tap the map to drop a pin, then drag it to the exact spot.")}</span>
        )}
      </div>
      {geoError ? <p className="text-xs text-rose-600">{geoError}</p> : null}
    </div>
  );
}
