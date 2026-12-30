import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { PanditCard } from "../components/Pandits";
import { Loader } from "../components/common";
import InfiniteScrollSentinel from "../components/common/InfiniteScrollSentinel";
import usePagedList from "../hooks/usePagedList";
import { browsePandits, getMyDefaultLocation } from "../services/pandits";
import { listMyAddresses } from "../services/clientApi";
import { addressLocationParams, roundCoord, travelGroup } from "../utils/travel";
import { t } from "../i18n";
import { LocateFixed, MapPin, MapPinOff } from "lucide-react";

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 400;

const SORTS_WITH_LOCATION = [
  { value: "distance", label: "Nearest first" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
];
const SORTS_WITHOUT_LOCATION = [
  { value: "recommended", label: "Recommended" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
];

const GROUP_HEADINGS = {
  nearby: { title: "Near you", note: "Within {km} km · no travel charge" },
  travel: { title: "Will travel to you", note: "A small travel charge is added at checkout" },
  unavailable: { title: "Not available at your location", note: "These Pandit Ji don't travel this far" },
  unknown: { title: "Location not confirmed yet", note: "Our team is still confirming where these Pandit Ji serve" },
};

const inputClass =
  "w-full rounded-full border border-amber-200 bg-white px-4 py-2.5 text-sm text-slate-700 shadow-sm transition focus:border-maroon focus:outline-none";

const isCanceled = (err) => err?.isCanceled || err?.name === "CanceledError";

/**
 * "Find Pandit Ji" -- nearest first.
 *
 * The location distance is measured from lives in the URL (?lat=&lng=
 * or ?pin=, plus ?near= for its label) so Back from a Pandit Ji's page
 * lands on the same list. A logged-in visitor without one gets their
 * default address; anyone can switch to a saved address, their current
 * location or a PIN code. ?loc=none means "show everyone" and stops the
 * default from being applied again.
 *
 * Results load 12 at a time as the page is scrolled: bookable Pandit Ji
 * (near, then travelling for a charge), then those who don't travel this
 * far, then those whose location isn't confirmed; >100 km never shown.
 */
export default function PanditsListPage() {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, role } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const name = searchParams.get("q") || "";
  const lat = searchParams.get("lat") || "";
  const lng = searchParams.get("lng") || "";
  const pin = searchParams.get("pin") || "";
  const near = searchParams.get("near") || "";
  const locationOff = searchParams.get("loc") === "none";
  const hasLocation = Boolean((lat && lng) || pin);
  const sortOptions = hasLocation ? SORTS_WITH_LOCATION : SORTS_WITHOUT_LOCATION;
  const sortParam = searchParams.get("sort") || "";
  const sort = sortOptions.some((option) => option.value === sortParam) ? sortParam : sortOptions[0].value;

  const [nameInput, setNameInput] = useState(name);
  const [resolvingDefault, setResolvingDefault] = useState(!hasLocation && !locationOff);
  // True while the list is for the yajmaan's default address (applied
  // automatically below); a location they pick themselves clears it.
  const [usingDefaultAddress, setUsingDefaultAddress] = useState(false);

  const updateParams = useCallback(
    (changes) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(changes).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== "") next.set(key, String(value));
            else next.delete(key);
          });
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setLocation = useCallback(
    (location) => {
      // One location at a time: coordinates or a PIN, never both stale.
      updateParams({
        lat: location?.lat,
        lng: location?.lng,
        pin: location?.lat !== undefined ? undefined : location?.pincode,
        near: location?.label,
        loc: location ? undefined : "none",
        sort: undefined,
      });
    },
    [updateParams],
  );

  // Logged in, no location chosen yet: use the default address, once.
  useEffect(() => {
    if (!resolvingDefault || authLoading) return undefined;
    if (!isAuthenticated) {
      setResolvingDefault(false);
      return undefined;
    }
    const controller = new AbortController();
    getMyDefaultLocation({ signal: controller.signal })
      .then((data) => {
        const label = [data?.label, data?.city].filter(Boolean).join(", ") || undefined;
        if (data?.latitude != null && data?.longitude != null) {
          setLocation({ lat: roundCoord(data.latitude), lng: roundCoord(data.longitude), label });
          setUsingDefaultAddress(true);
        } else if (data?.pincode) {
          setLocation({ pincode: data.pincode, label: label || `PIN ${data.pincode}` });
          setUsingDefaultAddress(true);
        }
      })
      .catch((err) => {
        if (!isCanceled(err)) console.warn("Default location lookup failed:", err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setResolvingDefault(false);
      });
    return () => controller.abort();
  }, [resolvingDefault, authLoading, isAuthenticated, setLocation]);

  // Debounce the name box into the URL.
  useEffect(() => {
    if (nameInput.trim() === name) return undefined;
    const timer = setTimeout(() => updateParams({ q: nameInput.trim() }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [nameInput, name, updateParams]);
  useEffect(() => setNameInput((current) => (current.trim() === name ? current : name)), [name]);

  const fetchPage = useCallback(
    ({ offset, limit }) =>
      browsePandits({
        page: Math.floor(offset / limit) + 1,
        pageSize: limit,
        name,
        sort,
        lat: lat || undefined,
        lng: lng || undefined,
        pincode: pin || undefined,
      }),
    [name, sort, lat, lng, pin],
  );

  const [error, setError] = useState(null);
  const list = usePagedList(fetchPage, {
    pageSize: PAGE_SIZE,
    enabled: false,
    onError: (err) => {
      console.error("Pandit Ji list load error:", err);
      setError(err?.message || t("Failed to load pandits"));
    },
  });
  const { reload } = list;

  useEffect(() => {
    if (resolvingDefault) return;
    setError(null);
    reload();
  }, [fetchPage, resolvingDefault, reload]);

  const total = Number(list.meta?.total) || 0;
  const freeKm = list.meta?.location?.free_km;
  const maxKm = list.meta?.location?.max_km;

  const handleView = (pandit) => navigate(`/pandit/${pandit.id}`);
  const handleSelect = (pandit) => navigate(`/pandit/${pandit.id}`, { state: { scrollToPujas: true } });

  const firstLoad = resolvingDefault || (list.loading && list.items.length === 0);

  // Insert a section heading wherever the availability group changes.
  const rows = useMemo(() => {
    const out = [];
    let previous = null;
    list.items.forEach((pandit) => {
      const group = travelGroup(pandit.travel);
      if (group && group !== previous) {
        out.push({ heading: group });
        previous = group;
      }
      out.push({ pandit });
    });
    return out;
  }, [list.items]);

  const locationLabel = near || (pin ? `PIN ${pin}` : t("Selected location"));

  // No Pandit Ji can come to the default address: nobody nearby or
  // travelling there (within max_km, 100 km). Bookable Pandit Ji are
  // listed first, so the first result tells; the "location not
  // confirmed" ones are listed everywhere and don't count.
  const firstGroup = list.items.length ? travelGroup(list.items[0].travel) : null;
  const hasBookablePandit = firstGroup === "nearby" || firstGroup === "travel";
  const defaultNotServiceable = usingDefaultAddress && hasLocation && !name && !firstLoad && !error && !list.loading && !hasBookablePandit;

  const chooseLocation = (location) => {
    setUsingDefaultAddress(false);
    setLocation(location);
  };

  return (
    <section className="mx-auto max-w-[1320px] px-4 py-5 sm:px-6 lg:px-8">
      <div className="rounded-[1.8rem] border border-amber-200 bg-parchment-50 p-4 shadow-card sm:p-6">
        <h1 className="font-serif text-[1.8rem] font-semibold text-maroon sm:text-[2rem]">{t("Find Pandit Ji")}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {t("Verified Pandit Ji near you, nearest first. Many also travel further for a small travel charge.")}
        </p>

        {defaultNotServiceable ? (
          <div role="status" className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 shadow-sm sm:p-4">
            <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <MapPinOff className="h-4 w-4" />
            </span>
            <span>
              <span className="block font-semibold">{t("Your default area is not serviceable yet.")}</span>
              <span className="block text-amber-800">
                {t("We are expanding our services and will cover your area soon. Meanwhile, you can change to an address that is serviceable.")}
              </span>
            </span>
          </div>
        ) : null}

        {/* Location */}
        <div className="mt-5 rounded-2xl border border-amber-200 bg-white p-3 shadow-sm sm:p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-100 to-orange-100 text-maroon" aria-hidden="true">
              <MapPin className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              {resolvingDefault ? (
                <p className="text-sm text-slate-500">{t("Finding your location...")}</p>
              ) : hasLocation ? (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t("Showing Pandit Ji near")}</p>
                  <p className="truncate font-semibold text-slate-800">{locationLabel}</p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-slate-800">{t("Set your location to see Pandit Ji near you")}</p>
                  <p className="text-xs text-slate-500">{t("Showing all Pandit Ji for now.")}</p>
                </>
              )}
            </div>
          </div>

          {/* Always open: current location or a PIN code, no extra
              "Set location" tap first. */}
          {!resolvingDefault ? (
            <LocationChooser
              canUseAddresses={isAuthenticated && role === "user"}
              hasLocation={hasLocation}
              currentLabel={hasLocation ? near : ""}
              onChoose={chooseLocation}
            />
          ) : null}

          {hasLocation && freeKm != null ? (
            <p className="mt-3 border-t border-amber-50 pt-3 text-xs text-slate-500">
              {t("No travel charge within {free} km. Pandit Ji who travel come up to {max} km for a small charge.", { free: freeKm, max: maxKm })}
            </p>
          ) : null}
        </div>

        {/* Name + sort */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <label className="block">
            <span className="sr-only">{t("Search by name")}</span>
            <input type="search" value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder={t("Search by name")} className={inputClass} />
          </label>
          <label className="block">
            <span className="sr-only">{t("Sort by")}</span>
            <select
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value === sortOptions[0].value ? "" : e.target.value })}
              className={inputClass}
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!firstLoad && !error ? (
          <p className="mt-4 text-sm font-semibold text-slate-700">
            {hasLocation
              ? t("{count} Pandit Ji within {max} km", { count: total, max: maxKm ?? 100 })
              : t("{count} Pandit Ji found", { count: total })}
          </p>
        ) : null}

        <div className="mt-4">
          {firstLoad ? (
            <Loader variant="card" count={4} />
          ) : error ? (
            <div className="p-4 text-center text-sm text-red-500">
              {t("Error loading pandits:")} {error}
            </div>
          ) : list.items.length === 0 ? (
            <div className="rounded-[1.25rem] border border-dashed border-amber-200 bg-white p-8 text-center">
              {/* The notice at the top already explains an unserviceable default address. */}
              {defaultNotServiceable ? null : (
                <p className="text-sm text-slate-500">
                  {hasLocation ? t("No Pandit Ji serve this location yet.") : t("No Pandit Ji found for these filters.")}
                </p>
              )}
              {hasLocation ? (
                <button
                  type="button"
                  onClick={() => chooseLocation(null)}
                  className="interactive-button mt-3 rounded-full bg-saffron px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500"
                >
                  {t("Show all Pandit Ji")}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {rows.map((row) =>
                row.heading ? (
                  <div key={`h-${row.heading}`} className="col-span-full mt-2 first:mt-0">
                    <h2 className="font-serif text-lg font-semibold text-maroon">{t(GROUP_HEADINGS[row.heading].title)}</h2>
                    <p className="text-xs text-slate-500">{t(GROUP_HEADINGS[row.heading].note, { km: freeKm ?? 10 })}</p>
                  </div>
                ) : (
                  <PanditCard key={row.pandit.id} p={row.pandit} onView={handleView} onSelect={handleSelect} />
                ),
              )}
              <div className="col-span-full">
                <InfiniteScrollSentinel hasMore={list.hasMore} loading={list.loading} count={list.items.length} onLoadMore={list.loadMore} />
              </div>
            </div>
          )}
          {/* Required credit: approximate distances use GeoNames PIN code locations (CC BY 4.0). */}
          {hasLocation && (
            <p className="mt-6 text-center text-[11px] text-slate-400">
              PIN code locations ©{" "}
              <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-500">
                GeoNames
              </a>{" "}
              (
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-500">
                CC BY 4.0
              </a>
              )
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Saved address / current location / PIN code chooser under the location bar. */
function LocationChooser({ canUseAddresses, hasLocation, currentLabel, onChoose }) {
  const [addresses, setAddresses] = useState([]);
  const [pinInput, setPinInput] = useState("");
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!canUseAddresses) return;
    listMyAddresses()
      .then((data) => setAddresses(Array.isArray(data?.items) ? data.items : []))
      .catch(() => setAddresses([]));
  }, [canUseAddresses]);

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setMessage(t("Your browser can't share its location. Please enter a PIN code."));
      return;
    }
    setLocating(true);
    setMessage("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        onChoose({
          lat: roundCoord(position.coords.latitude),
          lng: roundCoord(position.coords.longitude),
          label: t("Your current location"),
        });
      },
      () => {
        setLocating(false);
        setMessage(t("Couldn't get your location. Please allow location access, or enter a PIN code."));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  function choosePin(event) {
    event.preventDefault();
    if (!/^[1-9][0-9]{5}$/.test(pinInput)) {
      setMessage(t("Please enter a valid 6-digit PIN code."));
      return;
    }
    onChoose({ pincode: pinInput, label: `PIN ${pinInput}` });
  }

  return (
    <div className="mt-3 space-y-3 border-t border-amber-50 pt-3">
      {addresses.length > 0 ? (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">{t("Your saved addresses")}</p>
          <div className="flex flex-wrap gap-2">
            {addresses.map((address) => {
              const params = addressLocationParams(address);
              const label = [address.label, address.city].filter(Boolean).join(", ");
              // Highlight the address the list is showing now.
              const selected = Boolean(currentLabel) && currentLabel === label;
              return (
                <button
                  key={address.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setMessage("");
                    onChoose({
                      ...(params.lat !== undefined ? { lat: params.lat, lng: params.lng } : { pincode: params.pincode }),
                      label,
                    });
                  }}
                  className={`interactive-button rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    selected ? "border-maroon bg-maroon text-white" : "border-amber-200 bg-amber-50/60 text-maroon hover:bg-amber-100"
                  }`}
                >
                  {address.label}
                  <span className={`ml-1 font-normal ${selected ? "text-amber-100" : "text-slate-500"}`}>
                    {address.city} {address.pincode}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={locating}
          className="interactive-button rounded-full border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-maroon hover:bg-amber-50 disabled:opacity-60"
        >
          <span className="inline-flex items-center gap-1.5"><LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />{locating ? t("Locating...") : t("Use my current location")}</span>
        </button>
        <span className="text-xs text-slate-400">{t("or")}</span>
        <form onSubmit={choosePin} className="flex items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
            placeholder={t("PIN code")}
            className="w-28 rounded-full border border-amber-200 px-3 py-2 text-xs outline-none focus:border-maroon"
          />
          <button type="submit" className="interactive-button rounded-full bg-saffron px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500">
            {t("Go")}
          </button>
        </form>
        {hasLocation ? (
          <button type="button" onClick={() => onChoose(null)} className="ml-auto text-xs font-semibold text-slate-500 underline hover:text-maroon">
            {t("Show all Pandit Ji")}
          </button>
        ) : null}
      </div>
      {message ? <p className="text-xs text-rose-600">{message}</p> : null}
    </div>
  );
}
