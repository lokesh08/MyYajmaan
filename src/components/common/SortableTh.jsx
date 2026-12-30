import { useCallback, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { t } from "../../i18n";
import { NO_SORT, nextSort } from "../../utils/tableSort";

/**
 * Sort state for one table. `onSort(key, firstDir)` is what a header
 * calls; `onChange` runs after every change (e.g. back to page 1).
 * `resetSort()` goes back to the list's default order.
 */
export function useTableSort(initial = NO_SORT, onChange) {
  const [sort, setSort] = useState(initial);
  const onSort = useCallback(
    (key, firstDir) => {
      setSort((current) => nextSort(current, key, firstDir));
      onChange?.();
    },
    [onChange],
  );
  const resetSort = useCallback(() => setSort(NO_SORT), []);
  return { sort, onSort, resetSort };
}

/**
 * A <th> whose label sorts the table: click once for `firstDir`, again to
 * reverse. Without `sortKey` it's a plain header (e.g. "Actions").
 */
export default function SortableTh({ label, sortKey, sort, onSort, firstDir = "asc", className = "", align = "left" }) {
  if (!sortKey || !onSort) return <th className={className}>{label}</th>;

  const active = sort?.key === sortKey;
  const ariaSort = active ? (sort.dir === "desc" ? "descending" : "ascending") : "none";
  const Icon = active ? (sort.dir === "desc" ? ArrowDown : ArrowUp) : ArrowUpDown;

  return (
    <th className={className} aria-sort={ariaSort}>
      <button
        type="button"
        onClick={() => onSort(sortKey, firstDir)}
        title={t("Sort by {column}", { column: typeof label === "string" ? label : "" })}
        className={`group inline-flex items-center gap-1 [text-transform:inherit] transition hover:text-maroon ${align === "right" ? "flex-row-reverse" : ""} ${
          active ? "text-maroon" : ""
        }`}
      >
        {label}
        <Icon aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${active ? "opacity-100" : "opacity-40 group-hover:opacity-80"}`} />
      </button>
    </th>
  );
}
