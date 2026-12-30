import { useEffect, useState } from "react";

import { getComplaintStatusCounts, listComplaints } from "../../services/adminApi";
import ComplaintsTable from "../../components/admin/ComplaintsTable";
import ComplaintDetailModal from "../../components/admin/ComplaintDetailModal";
import Pagination from "../../components/common/Pagination";
import { useTableSort } from "../../components/common/SortableTh";

const TABS = [
  { key: "all", label: "All" },
  { key: "open", label: "Not Viewed" },
  { key: "in_progress", label: "In Progress" },
  { key: "resolved", label: "Completed" },
];

const PAGE_SIZE = 10;

export default function AdminComplaintsPage() {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  // Column sort (server-side, so it covers every page); a new sort starts at page 1.
  const { sort, onSort } = useTableSort(undefined, () => setPage(1));
  const [complaints, setComplaints] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ all: 0, open: 0, in_progress: 0, resolved: 0 });
  const [loading, setLoading] = useState(false);
  const [viewComplaintId, setViewComplaintId] = useState(null);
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
    listComplaints({ status: tab, search: debouncedSearch, page, pageSize: PAGE_SIZE, sort })
      .then((data) => {
        setComplaints(data?.items || []);
        setTotal(data?.total || 0);
      })
      .catch(() => {
        setComplaints([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, [tab, debouncedSearch, page, refreshKey, sort]);

  useEffect(() => {
    getComplaintStatusCounts(debouncedSearch).then(setCounts).catch(() => {});
  }, [debouncedSearch, refreshKey]);


  function handleChanged() {
    setRefreshKey((key) => key + 1);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-maroon">Complaints</h1>
        <p className="text-sm text-slate-500">Post-puja disputes raised by Yajmaans, for review and resolution.</p>
      </div>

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
          placeholder="Search by subject"
          className="w-full rounded-full border border-amber-200 px-4 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100 sm:w-72"
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading complaints...</p>
      ) : (
        <ComplaintsTable
          sort={sort}
          onSort={onSort} complaints={complaints} onView={(complaint) => setViewComplaintId(complaint.id)} />
      )}

      <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="complaints" />

      <ComplaintDetailModal
        complaintId={viewComplaintId}
        open={Boolean(viewComplaintId)}
        onClose={() => setViewComplaintId(null)}
        onChanged={handleChanged}
      />
    </div>
  );
}
