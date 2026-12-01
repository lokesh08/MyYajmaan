import { useState } from "react";

import { respondToBooking } from "../../services/panditApi";
import { showError, showSuccess } from "../../utils/toaster";
import ConfirmDialog from "../admin/ConfirmDialog";
import { t } from "../../i18n";

// Confirm / Decline for a booking awaiting this Pandit Ji's response
// (status "pending_pandit"). Shared by the Dashboard's Upcoming Bookings
// and Manage Bookings so both behave the same: Decline always asks for a
// reason (admin uses it to arrange another Pandit Ji). `onDone` runs
// after either succeeds, so the page can reload its lists and counts.
export default function BookingResponseActions({ booking, onDone }) {
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");

  async function accept() {
    setBusy(true);
    try {
      await respondToBooking(booking.id, "accept");
      showSuccess(t("Booking confirmed."));
      onDone?.();
    } catch (error) {
      showError(error?.message || t("Could not accept this booking."));
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    if (!reason.trim()) {
      showError(t("Please enter a reason for declining."));
      return;
    }
    setBusy(true);
    try {
      await respondToBooking(booking.id, "decline", reason.trim());
      showSuccess(t("Booking declined."));
      setDeclining(false);
      setReason("");
      onDone?.();
    } catch (error) {
      showError(error?.message || t("Could not decline this booking."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={accept}
          className="interactive-button rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {t("Confirm")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setDeclining(true)}
          className="interactive-button rounded-full border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
        >
          {t("Decline")}
        </button>
      </div>

      <ConfirmDialog
        open={declining}
        title={t("Decline Booking")}
        message={t("Please share a reason. Admin will be notified to arrange another Pandit Ji for the customer.")}
        confirmLabel={t("Decline Booking")}
        confirmClassName="bg-rose-600 hover:bg-rose-700"
        loading={busy}
        onConfirm={decline}
        onClose={() => {
          setDeclining(false);
          setReason("");
        }}
      >
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          placeholder={t("e.g. Not available at this time slot")}
          className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100"
        />
      </ConfirmDialog>
    </>
  );
}
