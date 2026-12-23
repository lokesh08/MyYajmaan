/**
 * Helpers for lists that load page by page (Messaging Center folders).
 */

/** Stable identity of a list row; inbox rows mix notifications and messages. */
export function rowKey(item) {
  return item?.kind ? `${item.kind}-${item.id}` : String(item?.id);
}

/**
 * Append a freshly fetched page to what's already shown, skipping rows we
 * already have. Rows can shift between pages when something new arrives
 * at the top (live socket push, a just-sent message), so the same row may
 * come back in the next page -- it must not show twice.
 */
export function appendUnique(current, incoming) {
  if (!incoming?.length) return current;
  const seen = new Set(current.map(rowKey));
  const fresh = incoming.filter((item) => {
    const key = rowKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return fresh.length ? [...current, ...fresh] : current;
}

/** Does the server have more rows after this page? */
export function pageHasMore(data, loadedCount, pageSize, pageLength) {
  if (typeof data?.has_more === "boolean") return data.has_more;
  if (typeof data?.total === "number") return loadedCount < data.total;
  return pageLength >= pageSize;
}
