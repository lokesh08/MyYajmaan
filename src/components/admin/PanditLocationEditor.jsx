import { lazy, Suspense, useState } from "react";

import { searchMapPlaces, updatePanditLocation } from "../../services/adminApi";
import { showError, showSuccess } from "../../utils/toaster";

const LocationPicker = lazy(() => import("../LocationPicker"));

/**
 * Admin: where this Pandit Ji lives (map pin) and whether they travel
 * beyond the free radius. Distance to every yajmaan is measured from the
 * pin; without one, their registered PIN code's area is used (shown to
 * the yajmaan as an approximate distance).
 */
export default function PanditLocationEditor({ pandit, onSaved }) {
  const initialPoint =
    pandit?.latitude != null && pandit?.longitude != null ? { lat: Number(pandit.latitude), lng: Number(pandit.longitude) } : null;
  const [point, setPoint] = useState(initialPoint);
  const [travels, setTravels] = useState(pandit?.travels_outstation !== false);
  const [saving, setSaving] = useState(false);

  const changed =
    travels !== (pandit?.travels_outstation !== false) ||
    (point?.lat ?? null) !== (initialPoint?.lat ?? null) ||
    (point?.lng ?? null) !== (initialPoint?.lng ?? null);

  async function search(query) {
    const data = await searchMapPlaces(query);
    return data?.items || [];
  }

  async function save() {
    setSaving(true);
    try {
      const result = await updatePanditLocation(pandit.id, {
        latitude: point?.lat ?? null,
        longitude: point?.lng ?? null,
        travelsOutstation: travels,
      });
      showSuccess("Location and travel preference saved.");
      onSaved?.(result);
    } catch (error) {
      showError(error?.data?.detail?.[0]?.msg || error?.message || "Could not save the location.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-amber-100 bg-amber-50/40 px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase text-slate-500">Location &amp; Travel</p>
        {pandit?.location_confirmed_at ? (
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            Pin confirmed {new Date(pandit.location_confirmed_at).toLocaleDateString()}
          </span>
        ) : (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
            No pin yet{pandit?.pin ? ` -- using PIN ${pandit.pin} area` : " -- not shown by distance"}
          </span>
        )}
      </div>

      <Suspense fallback={<p className="text-xs text-slate-400">Loading map...</p>}>
        <LocationPicker
          value={point}
          onChange={setPoint}
          onSearch={search}
          hint="Search the Pandit Ji's area, then drag the pin to their home."
          height={240}
        />
      </Suspense>

      <label className="mt-3 flex cursor-pointer items-start gap-2">
        <input
          type="checkbox"
          checked={travels}
          onChange={(event) => setTravels(event.target.checked)}
          className="mt-0.5 h-4 w-4 text-maroon focus:ring-amber-200"
        />
        <span>
          <span className="font-semibold text-slate-700">Ready to travel for pujas</span>
          <span className="block text-xs text-slate-500">
            On: bookable up to the farthest travel band (with travel charge). Off: bookable only within the free radius;
            shown as &quot;not available&quot; to yajmaan further away.
          </span>
        </span>
      </label>

      <button
        type="button"
        onClick={save}
        disabled={saving || !changed}
        className="interactive-button mt-3 rounded-full bg-maroon px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? "Saving..." : "Save location"}
      </button>
    </div>
  );
}
