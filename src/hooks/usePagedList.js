import { useCallback, useEffect, useRef, useState } from "react";

import { appendUnique, pageHasMore } from "../utils/pagedList";

/**
 * Loads a server list in chunks of `pageSize` (offset/limit). Used by the
 * Messaging Center's Sent and Drafts folders: nothing is fetched until the
 * folder is opened (`enabled`), then one page at a time as the user scrolls.
 *
 * A generation counter drops late responses from an older reload, so a
 * slow page can never overwrite a fresher list.
 */
export default function usePagedList(fetchPage, { pageSize = 20, enabled = true, onError } = {}) {
  const [items, setItems] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Everything else the last page response carried (total, location...).
  const [meta, setMeta] = useState(null);

  const itemsRef = useRef(items);
  const loadingRef = useRef(false);
  const hasMoreRef = useRef(false);
  const generationRef = useRef(0);
  const fetchRef = useRef(fetchPage);
  const errorRef = useRef(onError);
  fetchRef.current = fetchPage;
  errorRef.current = onError;
  itemsRef.current = items;

  const fetchChunk = useCallback(
    (reset) => {
      const generation = reset ? ++generationRef.current : generationRef.current;
      const offset = reset ? 0 : itemsRef.current.length;
      loadingRef.current = true;
      setLoading(true);
      fetchRef
        .current({ offset, limit: pageSize })
        .then((data) => {
          if (generation !== generationRef.current) return;
          const page = data?.items || [];
          const next = reset ? page : appendUnique(itemsRef.current, page);
          const more = pageHasMore(data, offset + page.length, pageSize, page.length);
          itemsRef.current = next;
          hasMoreRef.current = more;
          setItems(next);
          setHasMore(more);
          setLoaded(true);
          if (data && typeof data === "object") {
            const { items: _items, ...rest } = data;
            setMeta(rest);
          }
        })
        .catch((error) => {
          if (generation !== generationRef.current) return;
          if (error?.isCanceled || error?.name === "CanceledError") return;
          if (reset) {
            itemsRef.current = [];
            hasMoreRef.current = false;
            setItems([]);
            setHasMore(false);
          }
          errorRef.current?.(error);
        })
        .finally(() => {
          if (generation !== generationRef.current) return;
          loadingRef.current = false;
          setLoading(false);
        });
    },
    [pageSize],
  );

  const reload = useCallback(() => fetchChunk(true), [fetchChunk]);

  const loadMore = useCallback(() => {
    if (loadingRef.current || !hasMoreRef.current) return;
    fetchChunk(false);
  }, [fetchChunk]);

  const removeItem = useCallback((predicate) => {
    setItems((current) => {
      const next = current.filter((item) => !predicate(item));
      itemsRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  useEffect(
    () => () => {
      // Unmount: invalidate any in-flight request.
      generationRef.current += 1;
    },
    [],
  );

  return { items, hasMore, loading, loaded, meta, loadMore, reload, removeItem };
}
