import { useEffect, useState } from "react";

import { getTravelChargeSettings, updateTravelChargeSettings } from "../../services/adminApi";
import { showError, showSuccess } from "../../utils/toaster";

const inputClass =
  "w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100 disabled:opacity-60";

/**
 * Admin Settings -> Travel Charges. Free up to `free_km`, then a flat
 * charge per distance band; Pandit Ji beyond the last band are not shown
 * to the yajmaan at all. Straight-line distance, measured from the
 * Pandit Ji's map pin (or PIN code area) to the yajmaan's address.
 */
export default function TravelChargeSettings() {
  const [freeKm, setFreeKm] = useState("10");
  const [bands, setBands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getTravelChargeSettings()
      .then((data) => {
        setFreeKm(String(data?.free_km ?? 10));
        setBands((data?.bands || []).map((band) => ({ upTo: String(band.up_to_km), charge: String(band.charge) })));
      })
      .catch(() => showError("Could not load travel charge settings."))
      .finally(() => setLoading(false));
  }, []);

  function updateBand(index, key, value) {
    setBands((current) => current.map((band, i) => (i === index ? { ...band, [key]: value } : band)));
  }

  function addBand() {
    setBands((current) => {
      const last = Number(current[current.length - 1]?.upTo || freeKm || 0);
      return [...current, { upTo: String(last + 25), charge: "" }];
    });
  }

  function removeBand(index) {
    setBands((current) => current.filter((_, i) => i !== index));
  }

  async function handleSave(event) {
    event.preventDefault();
    const free = Number(freeKm);
    const parsed = bands.map((band) => ({ up_to_km: Number(band.upTo), charge: Number(band.charge) }));
    if (!Number.isFinite(free) || free < 0) {
      showError("Free distance must be 0 km or more.");
      return;
    }
    let previous = free;
    for (const [index, band] of parsed.entries()) {
      if (!Number.isFinite(band.up_to_km) || band.up_to_km <= previous) {
        showError(`Band ${index + 1}: "up to" distance must be more than ${previous} km.`);
        return;
      }
      if (!Number.isFinite(band.charge) || band.charge < 0) {
        showError(`Band ${index + 1}: please enter a charge of Rs. 0 or more.`);
        return;
      }
      previous = band.up_to_km;
    }

    setSaving(true);
    try {
      await updateTravelChargeSettings({ freeKm: free, bands: parsed });
      showSuccess("Travel charges updated.");
    } catch (error) {
      showError(error?.data?.detail || error?.message || "Could not save travel charges.");
    } finally {
      setSaving(false);
    }
  }

  const maxKm = bands.length ? bands[bands.length - 1].upTo : freeKm;

  return (
    <div className="rounded-2xl border border-amber-100 bg-white p-5 shadow-sm">
      <h2 className="font-serif text-lg font-semibold text-maroon">Travel Charges</h2>
      <p className="mt-1 text-sm text-slate-500">
        Straight-line distance from the Pandit Ji's location to the puja address. Collected by MyYajmaan with the booking
        (GST applies like the platform fee; coupons never reduce it). How much goes to the Pandit Ji is decided when you
        release their earning.
      </p>

      {loading ? (
        <p className="mt-3 text-sm text-slate-400">Loading...</p>
      ) : (
        <form onSubmit={handleSave} className="mt-4 grid gap-4 rounded-xl border border-amber-100 bg-cream px-4 py-4">
          <label className="block max-w-xs">
            <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">No travel charge up to (km)</span>
            <input type="number" min={0} step="1" value={freeKm} onChange={(e) => setFreeKm(e.target.value)} disabled={saving} className={inputClass} />
          </label>

          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase text-slate-500">Distance bands</span>
            {bands.map((band, index) => {
              const from = index === 0 ? freeKm : bands[index - 1].upTo;
              return (
                <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-24 text-slate-500">
                    {from || 0} km to
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={band.upTo}
                    onChange={(e) => updateBand(index, "upTo", e.target.value)}
                    disabled={saving}
                    aria-label={`Band ${index + 1} up to km`}
                    className={`${inputClass} w-24`}
                  />
                  <span className="text-slate-500">km &rarr; Rs.</span>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={band.charge}
                    onChange={(e) => updateBand(index, "charge", e.target.value)}
                    disabled={saving}
                    aria-label={`Band ${index + 1} charge`}
                    className={`${inputClass} w-28`}
                  />
                  <button
                    type="button"
                    onClick={() => removeBand(index)}
                    disabled={saving}
                    className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={addBand}
              disabled={saving || bands.length >= 10}
              className="interactive-button rounded-full border border-dashed border-amber-300 px-3 py-1.5 text-xs font-semibold text-maroon disabled:opacity-50"
            >
              + Add band
            </button>
          </div>

          <p className="text-xs text-slate-500">
            Pandit Ji further than <strong>{maxKm || 0} km</strong> are not shown to the yajmaan. Pandit Ji marked
            &quot;doesn&apos;t travel&quot; are shown beyond {freeKm || 0} km as not available, and can&apos;t be booked there.
          </p>

          <button
            type="submit"
            disabled={saving}
            className="interactive-button w-fit rounded-full bg-maroon px-6 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Travel Charges"}
          </button>
        </form>
      )}
    </div>
  );
}
