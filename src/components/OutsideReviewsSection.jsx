import { useCallback, useEffect, useState } from "react";

import { listOutsideReviews } from "../services/outsideReviews";
import { t } from "../i18n";

const PAGE_SIZE = 6;

function formatDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}

/**
 * Approved feedback from Yajmaan whose puja this Pandit Ji did outside the
 * app. `refreshKey` reloads the list (e.g. after the visitor's own review
 * went live). Renders nothing while there are none.
 */
export default function OutsideReviewsSection({ panditId, refreshKey = 0 }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [zoomed, setZoomed] = useState(null);

  const load = useCallback(
    (nextPage) => {
      setLoading(true);
      return listOutsideReviews(panditId, { page: nextPage, pageSize: PAGE_SIZE })
        .then((data) => {
          setItems((current) => (nextPage === 1 ? data?.items || [] : [...current, ...(data?.items || [])]));
          setTotal(data?.total || 0);
          setPage(nextPage);
        })
        .catch(() => nextPage === 1 && setItems([]))
        .finally(() => setLoading(false));
    },
    [panditId],
  );

  useEffect(() => {
    load(1);
  }, [load, refreshKey]);

  if (!items.length) return null;

  return (
    <div className="mt-8 rounded-[1.5rem] border border-amber-100 bg-white p-5 shadow-card-sm sm:p-6">
      <h2 className="font-serif text-xl font-semibold text-maroon">{t("Yajmaan reviews")}</h2>
      <p className="mt-1 text-sm text-slate-500">
        {t("From Yajmaan who booked this Pandit Ji directly. Each review is checked by the MyYajmaan team.")}
      </p>

      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-2xl border border-amber-100 bg-cream/50 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-800">{item.reviewer_name}</p>
                {item.puja_name ? <p className="text-xs text-slate-500">{item.puja_name}</p> : null}
              </div>
              <div className="text-right">
                <p className="text-sm text-amber-400" aria-label={t("{rating} out of 5 stars", { rating: item.rating })}>
                  {"★".repeat(item.rating)}
                  <span className="text-slate-200">{"★".repeat(5 - item.rating)}</span>
                </p>
                <p className="text-[11px] text-slate-400">{formatDate(item.approved_at)}</p>
              </div>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{item.comment}</p>
            {item.photo_urls?.length > 0 && (
              <div className="mt-3 flex gap-2">
                {item.photo_urls.map((url) => (
                  <button key={url} type="button" onClick={() => setZoomed(url)} className="h-16 w-16 overflow-hidden rounded-lg border border-amber-100">
                    <img src={url} alt={t("Puja photo")} loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>

      {items.length < total && (
        <button
          type="button"
          onClick={() => load(page + 1)}
          disabled={loading}
          className="interactive-button mt-4 rounded-full border border-amber-200 px-5 py-2 text-sm font-semibold text-maroon disabled:opacity-60"
        >
          {loading ? t("Loading more...") : t("Show more reviews")}
        </button>
      )}

      {zoomed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setZoomed(null)} role="dialog" aria-modal="true">
          <img src={zoomed} alt={t("Puja photo")} className="max-h-[85vh] max-w-full rounded-xl object-contain" />
        </div>
      )}
    </div>
  );
}
