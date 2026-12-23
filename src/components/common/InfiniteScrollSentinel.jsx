import { useEffect, useRef } from "react";

import { t } from "../../i18n";

/**
 * Invisible marker at the end of a lazily loaded list. When it scrolls
 * within 240px of the bottom edge of `rootRef` (a scrolling pane) or of
 * the window (no rootRef), the next chunk is requested. The observer is
 * rebuilt after every chunk, so if a chunk still doesn't fill the pane the
 * marker is seen again straight away and the next chunk follows.
 */
export default function InfiniteScrollSentinel({ rootRef, hasMore, loading, count, onLoadMore }) {
  const markerRef = useRef(null);
  const loadRef = useRef(onLoadMore);
  loadRef.current = onLoadMore;

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || !hasMore || loading) return undefined;
    if (typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadRef.current();
      },
      // No rootRef: the page itself scrolls (window viewport).
      { root: rootRef?.current || null, rootMargin: "0px 0px 240px 0px" },
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, [rootRef, hasMore, loading, count]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-400" role="status">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-200 border-t-maroon" aria-hidden="true" />
        {t("Loading more...")}
      </div>
    );
  }

  if (hasMore) {
    // Fallback button for browsers without IntersectionObserver; normally
    // the observer fires before the user ever sees it.
    return (
      <div ref={markerRef}>
        <button type="button" onClick={() => loadRef.current()} className="interactive-button w-full py-3 text-center text-xs font-semibold text-maroon hover:bg-amber-50">
          {t("Load more")}
        </button>
      </div>
    );
  }

  return <p className="py-4 text-center text-[11px] text-slate-300">{t("That's everything")}</p>;
}
