import { useEffect, useState } from 'react';
import OutsideRatingBadge from "../components/OutsideRatingBadge";
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import BookingStepper from '../components/BookingStepper';
import BookingFrame from '../components/BookingFrame';
import SelectionCard from '../components/SelectionCard';
import TravelBadge from '../components/TravelBadge';
import { fetchAvailablePandits, getPanditTravelQuote } from '../services/pandits';
import { addressLocationParams, isBookable, travelCharge } from '../utils/travel';
import { getBookingDraft, saveBookingDraft } from '../utils/bookingFlowStorage';
import { missingStepPath, resolveBookingData, stepNumber } from '../utils/bookingSteps';
import { t } from "../i18n";
import { Star, UserRound } from "lucide-react";

export default function SelectPandit() {
  const { state } = useLocation();
  const navigate = useNavigate();

  const draft = getBookingDraft();
  const preserved = resolveBookingData(state, draft);
  const date = preserved.date;
  const slot = preserved.slot;
  const address = preserved.address;
  const puja = preserved.puja;
  const missingPath = missingStepPath('pandit', preserved);
  // Distance to each Pandit Ji is measured from the booking address: its
  // map pin when it has one, else its PIN code.
  const location = addressLocationParams({ latitude: address?.latitude, longitude: address?.longitude, pincode: address?.pin });
  const hasLocation = Boolean(location.pincode || location.lat !== undefined);

  // Booked from a Pandit Ji's page and kept through Date & Time (see
  // BookDateTime): only that Pandit Ji is offered, already selected.
  // "Choose a different Pandit Ji" drops them and lists everyone free.
  const [preferredPandit, setPreferredPandit] = useState(() => preserved.preferredPandit || null);

  const [pandits, setPandits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(() => preserved.preferredPandit || draft.pandit || null);

  // Load available pandits for date & slot (with cancellation)
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    async function load() {
      // Earlier step missing (redirecting below) -- nothing to fetch
      if (missingPath) {
        if (mounted) {
          setPandits([]);
          setLoading(false);
        }
        return;
      }

      if (preferredPandit) {
        // Their travel charge for this address (the address step already
        // made sure they can come; the server checks again at booking).
        let travel;
        if (hasLocation) {
          travel = await getPanditTravelQuote(preferredPandit.id, location, { signal: controller.signal })
            .then((data) => data?.travel)
            .catch(() => undefined);
        }
        if (!mounted) return;
        const withTravel = travel ? { ...preferredPandit, travel } : preferredPandit;
        setPandits([withTravel]);
        setSelected(isBookable(travel) ? withTravel : null);
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setPandits([]);

      try {
        // Server/Supabase now filters to only pandits who actually
        // offer this puja and prices them at exactly what they charge
        // for it (pandit_puja.price_override, falling back to the
        // puja's base_price) -- no more generic-price fallback needed,
        // p.price is always the real per-puja price when present at all.
        // With a location, Pandit Ji from other cities who travel here are
        // included (nearest first), so the city filter is only a fallback.
        const res = await fetchAvailablePandits(puja?.id, date, slot.time, {
          city: hasLocation ? undefined : address?.city,
          location: hasLocation ? location : undefined,
          signal: controller.signal,
        });
        if (!mounted) return;

        const rows = Array.isArray(res?.pandits) ? res.pandits : [];
        setPandits(rows);
        setLoading(false);

        // Keep the selection only if it's still listed and bookable, with
        // its fresh travel quote (the charge can differ per address).
        const fresh = selected && rows.find((p) => p.id === selected.id);
        setSelected(fresh && isBookable(fresh.travel) ? fresh : null);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.isCanceled) {
          // request aborted - ignore
          return;
        }
        console.error('Failed to fetch available pandits', err);
        if (mounted) {
          // Fall back to mock may already be returned by service; if not, show error
          setPandits((prev) => prev || []);
          setError(err);
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      mounted = false;
      controller.abort();
    };
    // Note: selected intentionally not in deps to avoid clearing selection while user interacts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, slot?.time, puja?.id, address?.city, address?.pin, address?.latitude, address?.longitude, preferredPandit]);

  function choosePanditFromList() {
    setPreferredPandit(null);
    setSelected(null);
    saveBookingDraft({ preferredPandit: null, pandit: null });
  }

  useEffect(() => {
    if (missingPath) return;
    saveBookingDraft({ puja, date, slot, pandit: selected });
  }, [puja, date, slot, selected, missingPath]);

  if (missingPath) {
    return <Navigate to={missingPath} replace state={puja ? { puja } : undefined} />;
  }

  return (
    <BookingFrame
      title={t("Select Pandit Ji")}
      description={t("Choose a trusted priest for your selected date and time slot.")}
      accentImage={puja.image || undefined}
      asideTitle={t("Your match summary")}
      asideItems={[
        { label: t("Ritual: {value}", { value: puja.title }) },
        { label: t("Date: {value}", { value: date }) },
        { label: t("Time: {value}", { value: slot.time }) },
      ]}
    >
      <BookingStepper currentStep={stepNumber('pandit', puja)} />
      <p className="mt-2 text-sm text-slate-600">{t("Ritual:")}{' '}<strong>{t(puja.title)}</strong></p>
      <p className="mt-1 text-sm text-slate-600">{t("Selected:")}{' '}<strong>{date}</strong> • <strong>{slot.time}</strong></p>

      {preferredPandit && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-slate-700">
          <span>{t("You're booking with {name}, available at your selected date & time.", { name: preferredPandit.name })}</span>
          <button type="button" onClick={choosePanditFromList} className="font-semibold text-maroon underline">
            {t("Choose a different Pandit Ji")}
          </button>
        </div>
      )}

      <div className="mt-6 space-y-4">
        {loading && <p className="text-sm text-slate-500">{t("Loading available pandits…")}</p>}

        {!loading && error && (
          <p className="text-sm text-red-600">{t("Failed to load available pandits. Please try again.")}</p>
        )}

        {!loading && !error && pandits.length === 0 && (
          <p className="text-sm text-slate-500">
            {address?.city
              ? t("No Pandit Ji available in {city} for this date/time. Try a different date, time, or address.", { city: address.city })
              : t("No pandits available for the selected date/time.")}
          </p>
        )}

        {!loading && pandits.map((p) => {
          const bookable = isBookable(p.travel);
          return (
          <SelectionCard
            key={p.id}
            ariaLabel={t("Select {name}", { name: p.name })}
            ariaPressed={selected?.id === p.id}
            selected={selected?.id === p.id}
            onClick={() => (bookable ? setSelected(p) : null)}
            className={`p-4 ${bookable ? '' : 'cursor-not-allowed opacity-60'}`}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-maroon to-saffron text-white"><UserRound className="h-7 w-7" aria-hidden="true" /></div>
                <div>
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-sm text-slate-500">
                    {[(p.languages || []).join(', '), p.experience != null ? `${p.experience} ${t("yrs")}` : '', p.city].filter(Boolean).join(' • ')}
                  </p>
                  <TravelBadge travel={p.travel} className="mt-1" />
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  {p.price != null ? <p className="font-semibold text-maroon">₹{p.price}</p> : null}
                  {travelCharge(p.travel) > 0 ? <p className="text-xs text-sky-700">{t("+₹{charge} travel", { charge: travelCharge(p.travel) })}</p> : null}
                  <p className="inline-flex items-center gap-1 text-sm text-amber-500"><Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />{p.rating ?? '-'}</p>
                  <OutsideRatingBadge pandit={p} className="mt-1" />
                </div>
                {bookable ? (
                  <span className={`rounded-full px-3 py-1.5 text-sm font-semibold ${selected?.id === p.id ? 'bg-maroon text-white shadow-sm' : 'bg-amber-50 text-slate-700 group-hover:bg-maroon group-hover:text-white'}`}>
                    {selected?.id === p.id ? t("Selected") : t("Select")}
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500">{t("Not available")}</span>
                )}
              </div>
            </div>
          </SelectionCard>
          );
        })}
      </div>

      <div className="mt-6 flex gap-3">
        <button
          disabled={!selected}
          onClick={() => {
            saveBookingDraft({ puja, date, slot, pandit: selected, address });
            navigate('/book/payment', { state: { date, slot, puja, pandit: selected, address } });
          }}
          className={`min-h-[44px] rounded-full px-5 py-2 font-semibold text-white shadow-sm ${!selected ? 'bg-gray-300' : 'bg-saffron'}`}
        >
          {t("Next: Payment")}
        </button>
        <button onClick={() => navigate(-1)} className="min-h-[44px] rounded-full border px-5 py-2">{t("Back")}</button>
      </div>
    </BookingFrame>
  );
}