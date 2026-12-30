import { useEffect, useRef, useState } from "react";
import useLiveRefresh from "../../hooks/useLiveRefresh";
import { useSearchParams } from "react-router-dom";

import { usePanditPortal } from "../../context/PanditPortalContext";
import { completeBooking, getMyBookingInvoiceUrl, getMyBookingTabCounts, listMyBookings, listMyDeclinedHistory } from "../../services/panditApi";
import { showError, showSuccess } from "../../utils/toaster";
import LockedNotice from "../../components/pandit/LockedNotice";
import BookingResponseActions from "../../components/pandit/BookingResponseActions";
import { t as tt } from "../../i18n";
import { NotebookPen, TriangleAlert } from "lucide-react";
import Pagination from "../../components/common/Pagination";
import SortableTh, { useTableSort } from "../../components/common/SortableTh";

const TABS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "declined", label: "Declined" },
];

const PAGE_SIZE = 10;

function StatusPill({ status }) {
  const styles = {
    pending_pandit: "bg-amber-50 text-amber-700",
    confirmed: "bg-sky-50 text-sky-700",
    completed: "bg-emerald-50 text-emerald-700",
    cancelled: "bg-slate-100 text-slate-500",
    declined: "bg-rose-50 text-rose-600",
  };
  const labels = {
    pending_pandit: "Awaiting your response",
    confirmed: "Confirmed",
    completed: "Completed",
    cancelled: "Cancelled",
    declined: "Declined",
  };
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] || "bg-slate-100 text-slate-500"}`}>
      {labels[status] || status}
    </span>
  );
}

export default function PanditBookingsPage() {
  const { stage, rejectionReason } = usePanditPortal();
  // Lets the dashboard's stat tiles deep-link straight to a tab
  // (e.g. /pandit/bookings?tab=completed) instead of always landing
  // on "Upcoming".
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(() => {
    const requested = searchParams.get("tab");
    return TABS.some((t) => t.key === requested) ? requested : "upcoming";
  });
  const [page, setPage] = useState(1);
  // Column sort (server-side, so it covers every page); a new sort starts at page 1.
  const { sort, onSort, resetSort } = useTableSort(undefined, () => setPage(1));
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ upcoming: 0, completed: 0, cancelled: 0 });
  const [declinedCount, setDeclinedCount] = useState(0);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const silentRef = useRef(false);

  // A new booking request / cancellation notification reloads the
  // list quietly, keeping the current rows on screen meanwhile.
  useLiveRefresh(() => {
    silentRef.current = true;
    setRefreshKey((k) => k + 1);
  });

  // The Declined tab has different columns: a new tab starts with the default order.
  useEffect(() => {
    setPage(1);
    resetSort();
  }, [tab, resetSort]);

  useEffect(() => {
    if (stage !== "approved") return;
    if (!silentRef.current) setLoading(true);
    const request = tab === "declined"
      ? listMyDeclinedHistory({ page, pageSize: PAGE_SIZE, sort })
      : listMyBookings({ tab, page, pageSize: PAGE_SIZE, sort });
    request
      .then((data) => {
        setItems(data?.items || []);
        setTotal(data?.total || 0);
      })
      .catch(() => {
        if (!silentRef.current) showError(tt("Could not load your bookings."));
      })
      .finally(() => {
        setLoading(false);
        silentRef.current = false;
      });
  }, [stage, tab, page, refreshKey, sort]);

  useEffect(() => {
    if (stage !== "approved") return;
    getMyBookingTabCounts().then(setCounts).catch(() => {});
  }, [stage, refreshKey]);

  // Own small fetch (not tied to which tab is active) so the "declined
  // in a row" streak and the Declined tab's count badge are both
  // always current, not just when the pandit happens to open that tab.
  useEffect(() => {
    if (stage !== "approved") return;
    listMyDeclinedHistory({ page: 1, pageSize: 1 })
      .then((data) => {
        setDeclinedCount(data?.total || 0);
        setCurrentStreak(Number.isFinite(data?.current_streak) ? data.current_streak : 0);
      })
      .catch(() => {});
  }, [stage, refreshKey]);

  if (stage !== "approved") {
    return <LockedNotice stage={stage} rejectionReason={rejectionReason} />;
  }


  async function handleComplete(booking) {
    setActionLoading(true);
    try {
      await completeBooking(booking.id);
      showSuccess(tt("Booking marked as completed."));
      setRefreshKey((k) => k + 1);
    } catch (error) {
      showError(error?.message || tt("Could not update this booking."));
    } finally {
      setActionLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="font-serif text-2xl font-semibold text-maroon">{tt("Manage Bookings")}</h1>

      {currentStreak >= 2 && (
        <div className={`rounded-2xl border px-4 py-3 text-sm font-medium ${currentStreak >= 3 ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
          {currentStreak >= 3 ? <TriangleAlert className="mr-1.5 inline h-4 w-4 -translate-y-px" aria-hidden="true" /> : null}
          {tt(currentStreak === 1 ? "You've declined {count} booking in a row." : "You've declined {count} bookings in a row.", { count: currentStreak })}
          {currentStreak >= 3 ? tt(" Please accept bookings when you can -- admin has been notified.") : tt(" One more decline will flag this to admin.")}
        </div>
      )}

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
            {tt(item.label)} ({item.key === "declined" ? declinedCount : counts[item.key] ?? 0})
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">{tt("Loading bookings...")}</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-amber-100 bg-white p-8 text-center text-sm text-slate-400">
          {tt("No {tab} bookings right now.", { tab: tt(tab) })}
        </div>
      ) : tab === "declined" ? (
        <div className="overflow-x-auto rounded-2xl border border-amber-100 bg-white shadow-sm">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-amber-50/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{tt("Puja")}</th>
                <th className="px-4 py-3">{tt("Original Date")}</th>
                <SortableTh label={tt("Declined On")} sortKey="declined_on" firstDir="desc" sort={sort} onSort={onSort} className="px-4 py-3" />
                <th className="px-4 py-3">{tt("Your Reason")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-50">
              {items.map((entry) => (
                <tr key={entry.booking?.id}>
                  <td className="px-4 py-3 font-medium text-slate-700">
                    {(entry.booking?.notes || "").replace(/^Puja:\s*/, "") || tt("Puja")}
                  </td>
                  <td className="px-4 py-3">
                    {entry.booking?.booking_date || entry.booking?.date || "—"} · {entry.booking?.muhurat_time_slot || entry.booking?.timeslot || ""}
                  </td>
                  <td className="px-4 py-3">{entry.declined_at ? new Date(entry.declined_at).toLocaleDateString() : "—"}</td>
                  <td className="max-w-xs px-4 py-3 italic text-slate-500">"{entry.decline_reason || tt("No reason given")}"</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-amber-100 bg-white shadow-sm">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-amber-50/60 text-xs uppercase text-slate-500">
              <tr>
                <SortableTh label={tt("Customer")} sortKey="customer" sort={sort} onSort={onSort} className="px-4 py-3" />
                <SortableTh label={tt("Date")} sortKey="date" firstDir="desc" sort={sort} onSort={onSort} className="px-4 py-3" />
                <SortableTh label={tt("Timeslot")} sortKey="timeslot" sort={sort} onSort={onSort} className="px-4 py-3" />
                <SortableTh label={tt("Amount")} sortKey="amount" firstDir="desc" sort={sort} onSort={onSort} className="px-4 py-3" />
                <SortableTh label={tt("Status")} sortKey="status" sort={sort} onSort={onSort} className="px-4 py-3" />
                <th className="px-4 py-3 text-right">{tt("Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-50">
              {items.map((booking) => (
                <tr key={booking.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-700">{booking.customer_name || tt("Customer")}</p>
                    <p className="text-xs text-slate-400">{booking.customer_phone || booking.customer_email || ""}</p>
                    {booking.special_instructions && (
                      <p className="mt-1 max-w-xs text-xs italic text-amber-700" title={booking.special_instructions}>
                        <NotebookPen className="mr-1 inline h-3.5 w-3.5 -translate-y-px" aria-hidden="true" />{booking.special_instructions}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">{booking.booking_date || booking.date || "—"}</td>
                  <td className="px-4 py-3">{booking.muhurat_time_slot || booking.timeslot || "—"}</td>
                  <td className="px-4 py-3">{tt("Rs.")}{' '}{Number(booking.amount || 0).toFixed(2)}</td>
                  <td className="px-4 py-3">
                    <StatusPill status={booking.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {booking.status === "pending_pandit" ? (
                      <BookingResponseActions booking={booking} onDone={() => setRefreshKey((k) => k + 1)} />
                    ) : booking.status === "confirmed" ? (
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleComplete(booking)}
                        className="interactive-button rounded-full border border-amber-200 px-3 py-1.5 text-xs font-semibold text-maroon hover:bg-amber-50 disabled:opacity-60"
                      >
                        {tt("Mark Completed")}
                      </button>
                    ) : booking.status === "completed" ? (
                      <a
                        href={getMyBookingInvoiceUrl(booking.id)}
                        target="_blank"
                        rel="noreferrer"
                        title={tt("Download payment statement")}
                        className="interactive-button rounded-full border border-amber-200 px-3 py-1.5 text-xs font-semibold text-maroon hover:bg-amber-50"
                      >
                        {tt("Download Invoice")}
                      </a>
                    ) : booking.status === "declined" && booking.cancelled_reason ? (
                      <span className="text-xs italic text-slate-400">"{booking.cancelled_reason}"</span>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} hideWhenSinglePage />
    </div>
  );
}
