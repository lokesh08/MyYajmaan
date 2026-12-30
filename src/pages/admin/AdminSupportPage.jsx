import { useEffect, useState } from "react";

import { getSupportStatusCounts, listSupportRequests } from "../../services/adminApi";
import SupportTable from "../../components/admin/SupportTable";
import SupportViewModal from "../../components/admin/SupportViewModal";
import Pagination from "../../components/common/Pagination";
import { useTableSort } from "../../components/common/SortableTh";

const TABS = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "in_progress", label: "In Progress" },
  { key: "resolved", label: "Resolved" },
];

const PAGE_SIZE = 10;

export default function AdminSupportPage() {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  // Column sort (server-side, so it covers every page); a new sort starts at page 1.
  const { sort, onSort } = useTableSort(undefined, () => setPage(1));
  const [requests, setRequests] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ all: 0, new: 0, in_progress: 0, resolved: 0 });
  const [loading, setLoading] = useState(false);
  const [viewMessageId, setViewMessageId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [tab, debouncedSearch]);

  useEffect(() => {
    setLoading(true);
    listSupportRequests({ status: tab, search: debouncedSearch, page, pageSize: PAGE_SIZE, sort })
      .then((data) => {
        setRequests(data?.items || []);
        setTotal(data?.total || 0);
      })
      .catch(() => {
        setRequests([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [tab, debouncedSearch, page, refreshKey, sort]);

  useEffect(() => {
    getSupportStatusCounts(debouncedSearch).then(setCounts).catch(() => {});
  }, [debouncedSearch, refreshKey]);


  function handleChanged() {
    setRefreshKey((key) => key + 1);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 rounded-full border border-amber-100 bg-white p-1">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                tab === item.key ? "bg-maroon text-white" : "text-slate-600 hover:bg-amber-50"
              }`}
            >
              {item.label} ({counts[item.key] ?? 0})
            </button>
          ))}
        </div>

        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name, email or message"
          className="w-full rounded-full border border-amber-200 px-4 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100 sm:w-72"
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading support requests...</p>
      ) : (
        <SupportTable
          sort={sort}
          onSort={onSort} requests={requests} onView={(request) => setViewMessageId(request.id)} />
      )}

      <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="requests" />

      <SupportViewModal
        messageId={viewMessageId}
        open={Boolean(viewMessageId)}
        onClose={() => setViewMessageId(null)}
        onChanged={handleChanged}
      />
    </div>
  );
}
