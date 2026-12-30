import { useEffect, useState } from "react";
import useLiveRefresh from "../../hooks/useLiveRefresh";

import { usePanditPortal } from "../../context/PanditPortalContext";
import { getMyWallet, requestWithdrawal } from "../../services/panditApi";
import { showError, showSuccess } from "../../utils/toaster";
import LockedNotice from "../../components/pandit/LockedNotice";
import { t } from "../../i18n";
import SortableTh, { useTableSort } from "../../components/common/SortableTh";
import { sortRows } from "../../utils/tableSort";

const WITHDRAWAL_STATUS_STYLES = {
  pending: "bg-amber-50 text-amber-700",
  approved: "bg-sky-50 text-sky-700",
  paid: "bg-emerald-50 text-emerald-700",
  rejected: "bg-rose-50 text-rose-600",
};

const REASON_LABELS = {
  pandit_booking_earning: "Puja earning",
  pandit_joining_bonus: "Joining bonus",
  outside_review_reward: "Yajmaan review reward",
  wallet_withdrawal_paid: "Paid to bank account",
};

export default function PanditWalletPage() {
  // Click a column header to sort (rows already loaded, so in the browser).
  const { sort, onSort } = useTableSort();
  const { stage, rejectionReason } = usePanditPortal();
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function load({ silent = false } = {}) {
    if (!silent) setLoading(true);
    getMyWallet({ page: 1, pageSize: 20 })
      .then(setWallet)
      .catch(() => {
        if (!silent) showError(t("Could not load your wallet."));
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (stage === "approved") load();
  }, [stage]);

  useLiveRefresh(() => {
    if (stage === "approved") load({ silent: true });
  });

  if (stage !== "approved") {
    return <LockedNotice stage={stage} rejectionReason={rejectionReason} />;
  }

  async function handleWithdraw() {
    const value = Number(amount);
    if (!amount || value <= 0) {
      showError(t("Please enter a valid amount."));
      return;
    }
    setSubmitting(true);
    try {
      await requestWithdrawal(value);
      showSuccess(t("Withdrawal request submitted. Admin will process it shortly."));
      setAmount("");
      load();
    } catch (error) {
      showError(error?.message || t("Could not submit your withdrawal request."));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !wallet) {
    return <p className="py-10 text-center text-sm text-slate-400">{t("Loading your wallet...")}</p>;
  }

  const sortedTransactions = sortRows(wallet?.transactions, sort, {
    date: (b) => b.created_at,
    reason: (b) => b.reason,
    type: (b) => b.type,
    amount: (b) => b.amount,
    balance_after: (b) => b.balance_after,
  });
  return (
    <div className="space-y-4">
      <h1 className="font-serif text-2xl font-semibold text-maroon">{t("My Wallet")}</h1>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-maroon to-maroon p-6 text-white shadow-sm">
          <p className="text-xs font-semibold uppercase text-amber-100/80">{t("Wallet Balance")}</p>
          <p className="mt-2 font-serif text-3xl font-semibold">{t("Rs.")}{' '}{Number(wallet.balance || 0).toFixed(2)}</p>
          {wallet.available_balance !== undefined && Number(wallet.available_balance) !== Number(wallet.balance || 0) && (
            <p className="mt-1 text-xs text-amber-100/90">{t("Rs. {amount} available (rest is in a pending withdrawal)", { amount: Number(wallet.available_balance).toFixed(2) })}</p>
          )}
          {Number(wallet.awaiting_release_amount || 0) > 0 && (
            <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-xs text-amber-50">
              {t(wallet.awaiting_release_count === 1 ? "Rs. {amount} from {count} completed puja will be added once admin releases it." : "Rs. {amount} from {count} completed pujas will be added once admin releases it.", { amount: Number(wallet.awaiting_release_amount).toFixed(2), count: wallet.awaiting_release_count })}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-amber-100 bg-white p-6 shadow-sm">
          <p className="mb-2 text-xs font-semibold uppercase text-slate-500">{t("Move to Bank Account")}</p>
          {!wallet.has_bank_details ? (
            <p className="text-sm text-amber-700">
              {t("Please add your bank details under")}{' '}<span className="font-semibold">{t("My Profile → Bank Details")}</span>{' '}{t("before requesting a withdrawal.")}
            </p>
          ) : (
            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={t("Amount (Rs.)")}
                className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100"
              />
              <button
                type="button"
                onClick={handleWithdraw}
                disabled={submitting}
                className="interactive-button shrink-0 rounded-xl bg-maroon px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "..." : t("Withdraw")}
              </button>
            </div>
          )}
        </div>
      </div>

      {wallet.withdrawal_requests?.length > 0 && (
        <div className="rounded-2xl border border-amber-100 bg-white p-5 shadow-sm">
          <h2 className="mb-3 font-serif text-lg font-semibold text-maroon">{t("Withdrawal Requests")}</h2>
          <div className="space-y-2">
            {wallet.withdrawal_requests.map((req) => (
              <div key={req.id} className="rounded-xl border border-amber-50 bg-cream/40 px-4 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span>{t("Rs.")}{' '}{Number(req.amount).toFixed(2)}</span>
                  <span className="text-xs text-slate-400">{new Date(req.requested_at).toLocaleDateString()}</span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${WITHDRAWAL_STATUS_STYLES[req.status] || "bg-slate-100 text-slate-500"}`}>
                    {t(req.status)}
                  </span>
                </div>
                {req.payout_reference && (
                  <p className="mt-1 break-all text-xs text-emerald-700">
                    {t("Sent via {method} · Ref {reference}", { method: (req.payout_method || "").toUpperCase(), reference: req.payout_reference })}
                  </p>
                )}
                {req.status === "rejected" && req.admin_notes && <p className="mt-1 text-xs text-rose-600">{t("Reason:")}{' '}{req.admin_notes}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-amber-100 bg-white shadow-sm">
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead className="bg-amber-50/60 text-xs uppercase text-slate-500">
            <tr>
              <SortableTh label={t("Date")} sortKey="date" firstDir="desc" sort={sort} onSort={onSort} className="px-4 py-3" />
              <SortableTh label={t("Reason")} sortKey="reason" sort={sort} onSort={onSort} className="px-4 py-3" />
              <SortableTh label={t("Type")} sortKey="type" sort={sort} onSort={onSort} className="px-4 py-3" />
              <SortableTh label={t("Amount")} sortKey="amount" firstDir="desc" align="right" sort={sort} onSort={onSort} className="px-4 py-3 text-right" />
              <SortableTh label={t("Balance After")} sortKey="balance_after" firstDir="desc" align="right" sort={sort} onSort={onSort} className="px-4 py-3 text-right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-50">
            {(wallet.transactions || []).length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-400">
                  {t("No transactions yet.")}
                </td>
              </tr>
            ) : (
              sortedTransactions.map((txn) => (
                <tr key={txn.id}>
                  <td className="px-4 py-3 text-slate-500">{new Date(txn.created_at).toLocaleDateString()}</td>
                  <td className="px-4 py-3 capitalize text-slate-700">{t(REASON_LABELS[txn.reason] || (txn.reason || "").replace(/_/g, " "))}</td>
                  <td className="px-4 py-3 capitalize">{t(txn.type)}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${txn.type === "credit" ? "text-emerald-600" : "text-rose-500"}`}>
                    {txn.type === "credit" ? "+" : "-"}{t("Rs.")}{' '}{Number(txn.amount).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-500">{t("Rs.")}{' '}{Number(txn.balance_after || 0).toFixed(2)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
