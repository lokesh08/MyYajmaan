import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import TravelBadge from "./TravelBadge";
import OutsideRatingBadge from "./OutsideRatingBadge";
import { isBookable } from "../utils/travel";
import { withAbortGet } from "../api";
import { Loader } from "./common";
import { panditPlaceholderImage } from "../constants/visualAssets";
import { optimizedImage } from "../utils/image";
import { t } from "../i18n";
import { Star } from "lucide-react";

/**
 * Pandits component
 * - GET /pandits?limit=...
 *
 * Props:
 *  - limit: number of items to fetch (default 4)
 *  - onView: (pandit) => void
 *  - onSelect: (pandit) => void
 */
export function PanditCard({ p, onView = () => {}, onSelect = () => {} }) {
  // With a yajmaan location the server says whether this Pandit Ji can
  // reach them; unreachable ones stay visible but can't be booked.
  const bookable = isBookable(p.travel);
  return (
    <div className={`h-full rounded-[1.25rem] border bg-white p-4 shadow-card-sm ${bookable ? "border-amber-200" : "border-slate-200 opacity-80"}`}>
      <div className="flex items-center gap-4">
        <img loading="lazy" decoding="async"
          src={optimizedImage(p.image || p.avatar_url || panditPlaceholderImage)}
          alt={p.name}
          className="h-24 w-24 rounded-full object-cover"
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = panditPlaceholderImage;
          }}
        />
        <div className="flex-1">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-900">{p.name}</p>
              <p className="text-sm text-slate-500">{[[p.city, p.pin].filter(Boolean).join(" "), p.languages?.join(", ") || t("Hindi, English")].filter(Boolean).join(" · ")}</p>
              <TravelBadge travel={p.travel} className="mt-1.5" />
              <OutsideRatingBadge pandit={p} className="mt-1.5" />
            </div>
            <div className="text-right">
              {p.starting_price ? (
                <div className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-maroon">{t("Starts from ₹")}{p.starting_price}</div>
              ) : null}
              <p className="mt-1 inline-flex items-center gap-1 text-sm text-amber-500"><Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />{p.rating ?? "-"}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button onClick={() => onView(p)} className="interactive-button rounded-full border border-amber-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-maroon hover:text-maroon">{t("View")}</button>
            {/* Puja done outside the app? The Pandit Ji page opens the feedback popup. */}
            <Link
              to={`/pandit/${p.id}?review=1`}
              title={t("Had a puja with this Pandit Ji outside MyYajmaan? Rate your experience.")}
              className="interactive-button rounded-full px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              <span className="inline-flex items-center gap-1"><Star className="h-3.5 w-3.5" aria-hidden="true" />{t("Feedback")}</span>
            </Link>
            {bookable ? (
              <button onClick={() => onSelect(p)} className="interactive-button ml-auto rounded-full bg-saffron px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-500">{t("Book")}</button>
            ) : (
              <span className="ml-auto rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-500" title={t("This Pandit Ji can't come to your location.")}>
                {t("Not available at your location")}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Pandits({ limit = 4, onView, onSelect }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const { promise, controller } = withAbortGet("/pandits", { params: { limit } });

    setLoading(true);
    setError(null);

    promise
      .then((data) => setItems(Array.isArray(data) ? data : []))
      .catch((err) => {
        if (err?.isCanceled || err?.name === "CanceledError") return;
        console.error("Pandits load error:", err);
        setError(err?.message || t("Failed to load pandits"));
      })
      .finally(() => setLoading(false));

    return () => {
      try {
        controller.abort();
      } catch (_) {}
    };
  }, [limit]);

  if (loading) return <div className="p-4"><Loader variant="card" count={limit} /></div>;
  if (error) return <div className="p-4 text-center text-sm text-red-500">{t("Error loading pandits:")}{' '}{error}</div>;
  if (!items || items.length === 0) return <div className="p-4 text-center text-sm text-slate-500">{t("No pandits available.")}</div>;

  return (
    <div className="grid gap-4">
      {items.map((p) => (
        <PanditCard key={p.id || p.name} p={p} onView={onView} onSelect={onSelect} />
      ))}
    </div>
  );
}