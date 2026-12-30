// Column sorting for the app's tables. Kept free of React so it can be
// unit tested with `node --test` (see tableSort.test.js).
//
// A sort is { key, dir } with dir "asc" | "desc"; key null = the list's
// own default order.

export const NO_SORT = { key: null, dir: null };

// Next sort after a click on `key`'s header: the same column flips
// direction, a new column starts at `firstDir` (dates and amounts read
// best newest / largest first, text A-Z).
export function nextSort(current, key, firstDir = "asc") {
  if (current?.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: firstDir === "desc" ? "desc" : "asc" };
}

// Query params for server-sorted lists: ?sort_by=&sort_dir= (the API
// whitelists the keys; see myyajmaan-api/sorting.py).
export function sortQuery(sort) {
  if (!sort?.key) return {};
  return { sort_by: sort.key, sort_dir: sort.dir === "desc" ? "desc" : "asc" };
}

function comparable(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" || typeof value === "boolean") return Number(value);
  if (value instanceof Date) return value.getTime();
  const text = String(value).trim();
  // Numbers and ISO dates sent as strings sort by value, not as text.
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const time = Date.parse(text);
    if (!Number.isNaN(time)) return time;
  }
  return text.toLowerCase();
}

// Sort rows already loaded in the browser (small, unpaginated tables).
// `getters` maps a sort key to (row) => value. Empty values go last in
// both directions; ties keep their original order.
export function sortRows(rows, sort, getters) {
  const list = Array.isArray(rows) ? rows : [];
  const getter = sort?.key ? getters?.[sort.key] : null;
  if (!getter) return list;
  const direction = sort.dir === "desc" ? -1 : 1;
  return list
    .map((row, index) => ({ row, index, value: comparable(getter(row)) }))
    .sort((a, b) => {
      if (a.value === null && b.value === null) return a.index - b.index;
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      if (a.value < b.value) return -direction;
      if (a.value > b.value) return direction;
      return a.index - b.index;
    })
    .map((entry) => entry.row);
}

// The pages a pagination bar can jump to, clamped to 1..totalPages.
export function clampPage(page, totalPages) {
  const last = Math.max(1, Number(totalPages) || 1);
  const value = Math.floor(Number(page) || 1);
  return Math.min(last, Math.max(1, value));
}
