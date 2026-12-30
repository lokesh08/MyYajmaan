import SortableTh, { useTableSort } from "../common/SortableTh";
import { sortRows } from "../../utils/tableSort";

const STATUS_STYLES = {
  confirmed: "bg-sky-100 text-sky-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-rose-100 text-rose-700",
  pending: "bg-amber-100 text-amber-700",
};

export default function RecentBookingsTable({ bookings = [] }) {
  // Click a column header to sort (rows already loaded, so in the browser).
  const { sort, onSort } = useTableSort();
  const sortedBookings = sortRows(bookings, sort, {
    user: (b) => b.client_name,
    pandit: (b) => b.pandit_name,
    date: (b) => b.date_display,
    amount: (b) => b.amount,
    status: (b) => b.status,
  });
  return (
    <div className="rounded-2xl border border-amber-100 bg-white p-4 shadow-sm">
      <p className="mb-3 text-sm font-semibold text-maroon">Recent Bookings</p>

      {bookings.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">No bookings yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-400">
                <SortableTh label="User" sortKey="user" sort={sort} onSort={onSort} className="pb-2 font-medium" />
                <SortableTh label="Pandit Ji" sortKey="pandit" sort={sort} onSort={onSort} className="pb-2 font-medium" />
                <SortableTh label="Date" sortKey="date" firstDir="desc" sort={sort} onSort={onSort} className="pb-2 font-medium" />
                <SortableTh label="Amount" sortKey="amount" firstDir="desc" sort={sort} onSort={onSort} className="pb-2 font-medium" />
                <SortableTh label="Status" sortKey="status" sort={sort} onSort={onSort} className="pb-2 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-amber-50">
              {sortedBookings.map((booking) => (
                <tr key={booking.id}>
                  <td className="py-2 font-medium text-slate-700">{booking.client_name || "N/A"}</td>
                  <td className="py-2 text-slate-600">{booking.pandit_name || "N/A"}</td>
                  <td className="py-2 text-slate-500">{booking.date_display || "-"}</td>
                  <td className="py-2 text-slate-700">₹{booking.amount ?? 0}</td>
                  <td className="py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLES[booking.status] || "bg-slate-100 text-slate-600"}`}>
                      {booking.status || "unknown"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
