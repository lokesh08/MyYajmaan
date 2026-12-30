import { useEffect, useRef, useState } from "react";
import useLiveRefresh from "../../hooks/useLiveRefresh";

import { getPackageBookingStatusCounts, listPackageBookings } from "../../services/adminApi";
import PackageBookingsTable from "../../components/admin/PackageBookingsTable";
import PackageBookingDetailModal from "../../components/admin/PackageBookingDetailModal";
import Pagination from "../../components/common/Pagination";
import { useTableSort } from "../../components/common/SortableTh";

const TABS = [
  { key: "all", label: "All" },
  { key: "pending_review", label: "Pending Review" },
  { key: "quoted", label: "Quoted" },
  { key: "paid_pending_assignment", label: "Awaiting Assignment" },
];

const PAGE_SIZE = 10;

export default function AdminPackagePujaBookingsPage() {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  // Column sort (server-side, so it covers every page); a new sort starts at page 1.
  const { sort, onSort } = useTableSort(undefined, () => setPage(1));
  const [bookings, setBookings] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ all: 0, pending_review: 0, quoted: 0, paid_pending_assignment: 0 });
  const [loading, setLoading] = useState(false);
  const [viewBookingId, setViewBookingId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [tab, debouncedSearch]);

  const silentRef = useRef(false);

  useLiveRefresh(() => {
    silentRef.current = true;
    setRefreshKey((key) => key + 1);
  });

  useEffect(() => {
    if (!silentRef.current) setLoading(true);
    listPackageBookings({ status: tab, search: debouncedSearch, page, pageSize: PAGE_SIZE, sort })
      .then((data) => {
        setBookings(data?.items || []);
        setTotal(data?.total || 0);
      })
      .catch(() => {
        if (silentRef.current) return;
        setBookings([]);
        setTotal(0);
      })
      .finally(() => {
        setLoading(false);
        silentRef.current = false;
      });
  }, [tab, debouncedSearch, page, refreshKey, sort]);

  useEffect(() => {
    getPackageBookingStatusCounts(debouncedSearch).then(setCounts).catch(() => {});
  }, [debouncedSearch, refreshKey]);


  function handleChanged() {
    setRefreshKey((key) => key + 1);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-maroon">Package Pujas</h1>
        <p className="text-sm text-slate-500">
          Custom-quoted puja requests -- review, call the Yajmaan, share a price, and assign a Pandit Ji once paid.
        </p>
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
          placeholder="Search by name, phone, or requirements"
          className="w-full rounded-full border border-amber-200 px-4 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100 sm:w-72"
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading package puja requests...</p>
      ) : (
        <PackageBookingsTable
          sort={sort}
          onSort={onSort} bookings={bookings} onView={(booking) => setViewBookingId(booking.id)} />
      )}

      <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="requests" />

      <PackageBookingDetailModal
        bookingId={viewBookingId}
        open={Boolean(viewBookingId)}
        onClose={() => setViewBookingId(null)}
        onChanged={handleChanged}
      />
    </div>
  );
}
