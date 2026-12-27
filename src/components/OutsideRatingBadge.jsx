import { t } from "../i18n";

/**
 * "★ 4.8 · 5 Yajmaan reviews" -- the rating from Yajmaan whose puja the
 * Pandit Ji did outside the app (admin-approved). Shown separately from
 * the in-app rating; renders nothing until there's at least one.
 */
export default function OutsideRatingBadge({ pandit, className = "" }) {
  const count = Number(pandit?.outside_rating_count) || 0;
  const avg = Number(pandit?.outside_rating_avg);
  if (!count || !Number.isFinite(avg)) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 ${className}`}
      title={t("Rating from Yajmaan who booked this Pandit Ji directly, verified by MyYajmaan")}
    >
      <span aria-hidden="true">★</span>
      {avg.toFixed(1)}
      <span className="font-medium text-emerald-600">· {count === 1 ? t("1 Yajmaan review") : t("{count} Yajmaan reviews", { count })}</span>
    </span>
  );
}
