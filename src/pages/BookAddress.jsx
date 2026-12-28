import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BookingStepper, { PACKAGE_STEPS } from '../components/BookingStepper';
import BookingFrame from '../components/BookingFrame';
import Modal from '../components/Modal';
import ThemeDialog from '../components/ThemeDialog';
import ThemeNotice from '../components/ThemeNotice';
import { PanditDistanceWarning } from '../components/PreferredPanditDialogs';
import { getBookingDraft, saveBookingDraft } from '../utils/bookingFlowStorage';
import { BOOKING_PATHS, isPackagePuja, nextStepLabel, nextStepPath, resolveBookingData, stepNumber } from '../utils/bookingSteps';
import { useAuth } from '../context/AuthContext';
import { addMyAddress, listCities, listMyAddresses } from '../services/clientApi';
import { showError, showSuccess } from '../utils/toaster';
import { getPanditTravelQuote } from '../services/pandits';
import { addressLocationParams, formatDistance, isBookable, travelCharge } from '../utils/travel';
import { t } from "../i18n";
import { CircleX } from "lucide-react";

const LocationPicker = lazy(() => import('../components/LocationPicker'));

const emptyNewAddress = { label: '', address_line: '', state: '', city: '', pincode: '', pinPoint: null };

export default function BookAddress() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { profile } = useAuth();
  // Step 2 of the wizard (right after choosing the puja): router state
  // from the puja page, or the saved draft after a refresh / login trip.
  const draft = getBookingDraft();
  const preserved = resolveBookingData(state, draft);

  const [contact, setContact] = useState(() => ({
    name: preserved?.address?.name || profile?.full_name || '',
    phone: preserved?.address?.phone || profile?.phone || '',
  }));
  const [note, setNote] = useState(() => preserved?.address?.note || '');
  const [dialog, setDialog] = useState({ open: false, title: '', message: '' });
  const [notice, setNotice] = useState('');

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [loadingAddresses, setLoadingAddresses] = useState(true);
  const [addressesFailed, setAddressesFailed] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState(() => preserved?.address?.savedAddressId || null);

  // Fallback free-text form -- only used if the address book couldn't
  // be loaded at all, since this step is reached exclusively by a
  // logged-in customer (see RoleRoute's booking-flow login gate).
  const [fallbackForm, setFallbackForm] = useState(() => ({
    address: preserved?.address?.address || '',
    city: preserved?.address?.city || '',
    pin: preserved?.address?.pin || '',
  }));

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newAddress, setNewAddress] = useState(emptyNewAddress);
  const [cities, setCities] = useState([]);
  const [savingAddress, setSavingAddress] = useState(false);

  // Booked from a Pandit Ji's page: each saved address gets that Pandit
  // Ji's distance/travel quote from the server. An address they don't
  // travel to gets a popup -- on landing (for the pre-selected address)
  // and again on Next. `pinWarning.fromNext` means "Keep this address"
  // should carry straight on to Date & Time.
  const [preferredPandit, setPreferredPandit] = useState(() => preserved?.preferredPandit || null);
  const [pinWarning, setPinWarning] = useState(null);
  const [quotes, setQuotes] = useState({}); // address id -> travel quote
  const panditPin = preferredPandit?.pin || '';
  // Not quoted yet (or the quote failed) -> no warning; the server checks
  // again when the booking is made.
  const servesAddress = (addr) => !preferredPandit || isBookable(quotes[addr?.id]);

  function quoteAddresses(addresses) {
    if (!preferredPandit?.id || addresses.length === 0) return Promise.resolve({});
    return Promise.all(
      addresses.map((addr) =>
        getPanditTravelQuote(preferredPandit.id, addressLocationParams(addr))
          .then((data) => [addr.id, data?.travel])
          .catch(() => [addr.id, undefined]),
      ),
    ).then((pairs) => {
      const next = Object.fromEntries(pairs.filter(([, travel]) => travel));
      setQuotes((current) => ({ ...current, ...next }));
      return next;
    });
  }

  function loadAddresses() {
    setLoadingAddresses(true);
    setAddressesFailed(false);
    return listMyAddresses()
      .then((data) => {
        const addresses = data?.items || [];
        setSavedAddresses(addresses);
        return addresses;
      })
      .catch(() => {
        setAddressesFailed(true);
        return [];
      })
      .finally(() => setLoadingAddresses(false));
  }

  useEffect(() => {
    loadAddresses().then(async (addresses) => {
      const preselected = addresses.find((a) => a.id === selectedAddressId);
      const defaultAddress = preselected || addresses.find((a) => a.is_default) || addresses[0];
      if (defaultAddress) setSelectedAddressId(defaultAddress.id);
      const fresh = await quoteAddresses(addresses);
      if (defaultAddress && fresh[defaultAddress.id] && !isBookable(fresh[defaultAddress.id])) setPinWarning({ fromNext: false });
    });
    listCities()
      .then((data) => setCities(Array.isArray(data) ? data : []))
      .catch(() => setCities([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const states = useMemo(() => [...new Set(cities.map((c) => c.state))].sort(), [cities]);
  const citiesForState = useMemo(
    () => cities.filter((c) => c.state === newAddress.state).sort((a, b) => a.name.localeCompare(b.name)),
    [cities, newAddress.state],
  );

  const { puja } = preserved;

  if (!puja?.id) {
    return (
      <section className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-slate-600">{t("Please choose a puja first to start your booking.")}</p>
        <Link to={BOOKING_PATHS.choosePuja} className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-saffron px-5 py-2 font-semibold text-white">
          {t("Choose a Puja")}
        </Link>
      </section>
    );
  }

  const matchingAddresses = preferredPandit ? savedAddresses.filter((a) => quotes[a.id] && isBookable(quotes[a.id])) : [];
  const selectedSaved = savedAddresses.find((a) => a.id === selectedAddressId);

  function selectMatchingAddress(addr) {
    setSelectedAddressId(addr.id);
    setPinWarning(null);
    setNotice('');
  }

  function addAddressInPanditPin() {
    setPinWarning(null);
    setNewAddress({ ...emptyNewAddress, pincode: panditPin });
    setAddModalOpen(true);
  }

  // "Select a different Pandit Ji later": the booking goes on as a normal
  // one, choosing from the Pandit Ji who serve the address.
  function dropPreferredPandit() {
    const fromNext = pinWarning?.fromNext;
    setPinWarning(null);
    setPreferredPandit(null);
    saveBookingDraft({ preferredPandit: null });
    if (fromNext) handleNext({ skipPanditCheck: true });
  }

  function updateContact(key, value) {
    setContact((prev) => ({ ...prev, [key]: value }));
    setNotice('');
  }

  async function handleAddAddress(event) {
    event.preventDefault();
    if (!newAddress.label || !newAddress.address_line || !newAddress.state || !newAddress.city || !newAddress.pincode) {
      showError(t("Please fill in every field to save this address."));
      return;
    }

    setSavingAddress(true);
    try {
      const { pinPoint, ...fields } = newAddress;
      const result = await addMyAddress({
        ...fields,
        latitude: pinPoint?.lat ?? null,
        longitude: pinPoint?.lng ?? null,
      });
      showSuccess(t("Address saved."));
      setAddModalOpen(false);
      setNewAddress(emptyNewAddress);
      const addresses = await loadAddresses();
      const created = result?.address || addresses[0];
      if (created) setSelectedAddressId(created.id);
      const fresh = await quoteAddresses(addresses);
      if (created && fresh[created.id] && !isBookable(fresh[created.id])) setPinWarning({ fromNext: false });
    } catch (error) {
      showError(error?.data?.detail?.message || error?.message || t("Could not save this address. Please try again."));
    } finally {
      setSavingAddress(false);
    }
  }

  async function handleNext({ skipPanditCheck = false } = {}) {
    if (!contact.name || !contact.phone) {
      setNotice(t("Please enter your name and mobile number before continuing."));
      return;
    }

    let bookingAddress;
    if (savedAddresses.length > 0) {
      const selected = savedAddresses.find((a) => a.id === selectedAddressId);
      if (!selected) {
        setNotice(t("Please select an address to continue."));
        return;
      }
      bookingAddress = {
        ...contact,
        note,
        address: selected.address_line,
        city: selected.city,
        state: selected.state,
        pin: selected.pincode,
        savedAddressId: selected.id,
        // Distance to each Pandit Ji is measured from here (see
        // SelectPandit / the API's travel quote).
        latitude: selected.latitude ?? null,
        longitude: selected.longitude ?? null,
      };
    } else {
      if (!fallbackForm.address || !fallbackForm.city || !fallbackForm.pin) {
        setNotice(t("Please fill in your address, city, and pin code before continuing."));
        return;
      }
      bookingAddress = { ...contact, note, ...fallbackForm };
    }

    if (!skipPanditCheck && preferredPandit?.id) {
      let quote = bookingAddress.savedAddressId ? quotes[bookingAddress.savedAddressId] : undefined;
      if (!quote) {
        quote = await getPanditTravelQuote(preferredPandit.id, addressLocationParams({ pincode: bookingAddress.pin }))
          .then((data) => data?.travel)
          .catch(() => undefined);
      }
      if (quote && !isBookable(quote)) {
        setPinWarning({ fromNext: true, quote });
        return;
      }
    }

    // Merged into the draft, so a date/slot picked earlier (user came
    // Back to change the address) is kept for the next step.
    saveBookingDraft({ puja, address: bookingAddress });
    navigate(nextStepPath('address', puja), {
      state: { puja, address: bookingAddress },
    });
  }

  return (
    <BookingFrame
      title={t("Address & Contact")}
      description={t("Enter the address and contact details for your puja.")}
      accentImage={puja?.image || undefined}
      asideTitle={t("Service summary")}
      asideItems={[
        { label: t("Ritual: {value}", { value: puja?.title || t('Selected puja') }) },
        ...(puja?.packageName ? [{ label: t("Package: {value}", { value: t(puja.packageName) }) }] : []),
        { label: 'Next: pick a date & time' },
      ]}
    >
      <BookingStepper currentStep={stepNumber('address', puja)} steps={isPackagePuja(puja) ? PACKAGE_STEPS : undefined} />
      <p className="mt-2 text-sm text-slate-600">{t("Ritual:")}{' '}<strong>{puja?.title || t("Selected puja")}</strong></p>
      {preferredPandit && (
        <p className="mt-1 text-sm text-slate-600">
          {t("Pandit Ji:")}{' '}<strong>{preferredPandit.name}</strong>
          {preferredPandit.city ? <span className="text-slate-500"> · {t("based in {city}", { city: preferredPandit.city })}</span> : null}
        </p>
      )}

      <div className="mt-6">
        <div className="grid gap-4 md:grid-cols-2">
          <input value={contact.name} onChange={(e) => updateContact('name', e.target.value)} placeholder={t("Full name")} className="rounded-[1.1rem] border border-amber-100 bg-gradient-to-r from-amber-50/70 to-white px-3 py-2 shadow-sm transition focus:border-maroon focus:outline-none" />
          <input value={contact.phone} onChange={(e) => updateContact('phone', e.target.value)} placeholder={t("Mobile number")} className="rounded-[1.1rem] border border-amber-100 bg-gradient-to-r from-amber-50/70 to-white px-3 py-2 shadow-sm transition focus:border-maroon focus:outline-none" />
        </div>

        <div className="mt-6">
          <p className="mb-2 text-sm font-semibold text-slate-700">{t("Delivery Address")}</p>

          {loadingAddresses && <p className="text-sm text-slate-500">{t("Loading your saved addresses…")}</p>}

          {!loadingAddresses && savedAddresses.length > 0 && (
            <div role="radiogroup" aria-label={t("Choose an address")} className="grid gap-3 sm:grid-cols-2">
              {savedAddresses.map((addr) => (
                <label
                  key={addr.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-[1.1rem] border p-3 text-left text-sm transition ${
                    selectedAddressId === addr.id
                      ? 'border-maroon bg-amber-50/60 shadow-sm'
                      : 'border-amber-100 bg-white hover:border-amber-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="booking-address"
                    value={addr.id}
                    checked={selectedAddressId === addr.id}
                    onChange={() => setSelectedAddressId(addr.id)}
                    className="mt-1 h-4 w-4 shrink-0 text-maroon focus:ring-amber-200"
                  />
                  <span>
                    <span className="block font-semibold text-maroon">{t(addr.label)}{addr.is_default ? t(" (Default)") : ''}</span>
                    <span className="mt-1 block text-slate-600">{addr.address_line}</span>
                    <span className="block text-slate-500">{addr.city}, {addr.state} - {addr.pincode}</span>
                    <AddressTravelNote pandit={preferredPandit} travel={quotes[addr.id]} />
                  </span>
                </label>
              ))}
            </div>
          )}

          {preferredPandit && selectedSaved && !servesAddress(selectedSaved) && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {t("{name} doesn't travel to this address.", { name: preferredPandit.name })}{' '}
              <button type="button" onClick={() => setPinWarning({ fromNext: false })} className="font-semibold text-maroon underline">
                {t("See options")}
              </button>
            </p>
          )}

          {!loadingAddresses && savedAddresses.length === 0 && !addressesFailed && (
            <p className="mb-3 text-sm text-slate-500">{t("You don't have any saved addresses yet -- add one below.")}</p>
          )}

          {!loadingAddresses && (
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="interactive-button mt-3 rounded-[1.1rem] border border-dashed border-amber-200 bg-white px-4 py-3 text-left text-sm font-semibold text-maroon hover:border-maroon"
            >
              {t("+ Add new address")}
            </button>
          )}

          {!loadingAddresses && addressesFailed && savedAddresses.length === 0 && (
            <div className="mt-4 grid gap-4">
              <p className="text-sm text-slate-500">{t("We couldn't load your saved addresses -- enter one below for this booking.")}</p>
              <textarea
                value={fallbackForm.address}
                onChange={(e) => setFallbackForm((prev) => ({ ...prev, address: e.target.value }))}
                placeholder={t("House/Flat number, street, locality")}
                className="min-h-28 w-full rounded-[1.1rem] border border-amber-100 bg-gradient-to-r from-amber-50/70 to-white px-3 py-2 shadow-sm transition focus:border-maroon focus:outline-none"
              />
              <div className="grid gap-4 md:grid-cols-2">
                <input value={fallbackForm.city} onChange={(e) => setFallbackForm((prev) => ({ ...prev, city: e.target.value }))} placeholder={t("City")} className="rounded-[1.1rem] border border-amber-100 bg-gradient-to-r from-amber-50/70 to-white px-3 py-2 shadow-sm transition focus:border-maroon focus:outline-none" />
                <input value={fallbackForm.pin} onChange={(e) => setFallbackForm((prev) => ({ ...prev, pin: e.target.value }))} placeholder={t("Pin code")} className="rounded-[1.1rem] border border-amber-100 bg-gradient-to-r from-amber-50/70 to-white px-3 py-2 shadow-sm transition focus:border-maroon focus:outline-none" />
              </div>
            </div>
          )}
        </div>

        <textarea
          value={note}
          onChange={(e) => { setNote(e.target.value); setNotice(''); }}
          placeholder={t("Special instructions for the priest / puja timing")}
          className="mt-4 min-h-24 w-full rounded-[1.1rem] border border-amber-100 bg-gradient-to-r from-amber-50/70 to-white px-3 py-2 shadow-sm transition focus:border-maroon focus:outline-none"
        />

        {notice && <ThemeNotice type="error" title={t("Need a quick check")} message={notice} />}

        <div className="mt-6 flex gap-3">
          <button onClick={() => handleNext()} className="min-h-[44px] interactive-button rounded-full bg-saffron px-5 py-2 font-semibold text-white shadow-sm transition hover:bg-amber-500">
            {t(nextStepLabel('address', puja))}
          </button>
          <button onClick={() => navigate(-1)} className="min-h-[44px] interactive-button rounded-full border border-amber-200 bg-white px-5 py-2 text-slate-700 hover:border-maroon hover:text-maroon">{t("Back")}</button>
        </div>
      </div>

      <Modal open={addModalOpen} onClose={() => setAddModalOpen(false)} title={t("Add a new address")}>
        <form onSubmit={handleAddAddress} className="grid gap-3">
          <input
            value={newAddress.label}
            onChange={(e) => setNewAddress((prev) => ({ ...prev, label: e.target.value }))}
            placeholder={t("Label (e.g. Home, Office)")}
            className="rounded-xl border border-amber-100 px-3 py-2 text-sm outline-none focus:border-maroon"
          />
          <textarea
            value={newAddress.address_line}
            onChange={(e) => setNewAddress((prev) => ({ ...prev, address_line: e.target.value }))}
            placeholder={t("House/Flat number, street, locality")}
            className="min-h-20 rounded-xl border border-amber-100 px-3 py-2 text-sm outline-none focus:border-maroon"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={newAddress.state}
              onChange={(e) => setNewAddress((prev) => ({ ...prev, state: e.target.value, city: '' }))}
              title={t("Select state")}
              className="rounded-xl border border-amber-100 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-maroon"
            >
              <option value="">{t("Select State")}</option>
              {states.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
            <select
              value={newAddress.city}
              onChange={(e) => setNewAddress((prev) => ({ ...prev, city: e.target.value }))}
              disabled={!newAddress.state}
              title={newAddress.state ? t("Select city") : t("Select a state first")}
              className="rounded-xl border border-amber-100 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-maroon disabled:bg-slate-50"
            >
              <option value="">{newAddress.state ? t("Select City") : t("Select a state first")}</option>
              {citiesForState.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <input
            value={newAddress.pincode}
            onChange={(e) => setNewAddress((prev) => ({ ...prev, pincode: e.target.value }))}
            placeholder={t("Pin code")}
            className="rounded-xl border border-amber-100 px-3 py-2 text-sm outline-none focus:border-maroon"
          />
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-600">
              {t("Pin the exact location")} <span className="font-normal text-slate-400">{t("(recommended -- gives the right distance to Pandit Ji)")}</span>
            </p>
            <Suspense fallback={<p className="text-xs text-slate-400">{t("Loading map...")}</p>}>
              <LocationPicker
                value={newAddress.pinPoint}
                onChange={(point) => setNewAddress((prev) => ({ ...prev, pinPoint: point }))}
                height={200}
              />
            </Suspense>
          </div>

          <div className="mt-2 flex gap-3">
            <button
              type="submit"
              disabled={savingAddress}
              className="min-h-[44px] interactive-button rounded-full bg-maroon px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingAddress ? t("Saving...") : t("Save address")}
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="min-h-[44px] rounded-full border border-amber-200 bg-white px-5 py-2 text-sm font-semibold text-slate-700"
            >
              {t("Cancel")}
            </button>
          </div>
        </form>
      </Modal>

      <PanditDistanceWarning
        open={Boolean(pinWarning)}
        pandit={preferredPandit}
        travel={pinWarning?.quote || (selectedSaved ? quotes[selectedSaved.id] : undefined)}
        matchingAddresses={matchingAddresses}
        onUseAddress={selectMatchingAddress}
        onAddAddress={addAddressInPanditPin}
        onChooseAnother={() => setPinWarning(null)}
        onChangePandit={dropPreferredPandit}
      />

      <ThemeDialog
        open={dialog.open}
        title={dialog.title}
        message={dialog.message}
        onClose={() => setDialog((prev) => ({ ...prev, open: false }))}
      />
    </BookingFrame>
  );
}

// Under each saved address when booking a specific Pandit Ji: can they
// come here, and at what travel charge?
function AddressTravelNote({ pandit, travel }) {
  if (!pandit || !travel) return null;
  const distance = formatDistance(travel.distance_km);
  if (travel.status === 'nearby') {
    return <span className="mt-1 block text-xs font-semibold text-emerald-700">✓ {t("{name} serves here · {distance} · no travel charge", { name: pandit.name, distance })}</span>;
  }
  if (travel.status === 'travel') {
    return <span className="mt-1 block text-xs font-semibold text-sky-700">✓ {t("{name} travels here · {distance} · +₹{charge} travel", { name: pandit.name, distance, charge: travelCharge(travel) })}</span>;
  }
  if (travel.status === 'not_travelling' || travel.status === 'out_of_range') {
    return <span className="mt-1 block text-xs font-semibold text-rose-600"><CircleX className="mr-1 inline h-3.5 w-3.5 -translate-y-px" aria-hidden="true" />{t("{name} doesn't travel here ({distance})", { name: pandit.name, distance })}</span>;
  }
  return null;
}
