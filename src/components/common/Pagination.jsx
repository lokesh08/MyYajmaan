import { useEffect } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { t } from "../../i18n";
import { clampPage } from "../../utils/tableSort";

const buttonClass =
  "interactive-button inline-flex items-center gap-1 rounded-lg border border-amber-200 px-2.5 py-1.5 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Paging bar under every paginated list: "Showing 21-30 of 407" plus
 * First / Previous / Page x of y / Next / Last.
 *
 * `itemLabel` is appended to the count ("of 407 Pandit Ji");
 * `hideWhenSinglePage` hides the bar when everything fits on one page.
 */
export default function Pagination({ page, total, pageSize, onPageChange, itemLabel = "", hideWhenSinglePage = false, className = "" }) {
  const count = Math.max(0, Number(total) || 0);
  const totalPages = Math.max(1, Math.ceil(count / pageSize));

  // The list shrank under us (last row on the last page approved,
  // deleted, filtered away...): step back to the real last page instead
  // of staying on one that no longer exists.
  useEffect(() => {
    if (page > totalPages) onPageChange(totalPages);
  }, [page, totalPages, onPageChange]);

  if (hideWhenSinglePage && totalPages <= 1) return null;

  const from = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, count);
  const atFirst = page <= 1;
  const atLast = page >= totalPages;
  const go = (target) => onPageChange(clampPage(target, totalPages));

  return (
    <nav aria-label={t("Pagination")} className={`flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500 ${className}`}>
      <span>
        {t("Showing {from}-{to} of {total}", { from, to, total: count })}
        {itemLabel ? ` ${itemLabel}` : ""}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={atFirst} onClick={() => go(1)} className={buttonClass} aria-label={t("First page")} title={t("First page")}>
          <ChevronsLeft aria-hidden="true" className="h-4 w-4" />
          <span className="hidden sm:inline">{t("First")}</span>
        </button>
        <button type="button" disabled={atFirst} onClick={() => go(page - 1)} className={buttonClass} aria-label={t("Previous page")} title={t("Previous page")}>
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          <span className="hidden sm:inline">{t("Previous")}</span>
        </button>
        <span className="px-2 py-1.5" aria-current="page">
          {t("Page {page} of {totalPages}", { page, totalPages })}
        </span>
        <button type="button" disabled={atLast} onClick={() => go(page + 1)} className={buttonClass} aria-label={t("Next page")} title={t("Next page")}>
          <span className="hidden sm:inline">{t("Next")}</span>
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </button>
        <button type="button" disabled={atLast} onClick={() => go(totalPages)} className={buttonClass} aria-label={t("Last page")} title={t("Last page")}>
          <span className="hidden sm:inline">{t("Last")}</span>
          <ChevronsRight aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </nav>
  );
}
