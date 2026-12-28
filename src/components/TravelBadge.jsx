import { formatDistance, travelGroup } from "../utils/travel";
import { t } from "../i18n";
import { Ban, Car, MapPin } from "lucide-react";

/**
 * Distance + travel status pill for a Pandit Ji, from the server's
 * travel quote. Renders nothing when no yajmaan location was used.
 */
export default function TravelBadge({ travel, className = "" }) {
  const group = travelGroup(travel);
  if (!group) return null;

  const distance = formatDistance(travel.distance_km);
  const approx = travel.approximate ? "~" : "";

  const styles = {
    nearby: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    travel: "bg-sky-50 text-sky-700 ring-sky-200",
    unavailable: "bg-rose-50 text-rose-700 ring-rose-200",
    unknown: "bg-slate-100 text-slate-500 ring-slate-200",
  };

  let label;
  const Icon = { nearby: MapPin, travel: Car, unavailable: Ban }[group];
  if (group === "nearby") label = t("{distance} away · No travel charge", { distance: `${approx}${distance}` });
  else if (group === "travel") label = t("{distance} away · +₹{charge} travel", { distance: `${approx}${distance}`, charge: travel.charge });
  else if (group === "unavailable") label = t("{distance} away · Doesn't travel this far", { distance: `${approx}${distance}` });
  else label = t("Location not confirmed yet");

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${styles[group]} ${className}`}
      title={travel.approximate ? t("Approximate distance, from the Pandit Ji's PIN code area.") : undefined}
    >
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
      {label}
    </span>
  );
}
