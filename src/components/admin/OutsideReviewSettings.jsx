import { useEffect, useState } from "react";

import { getOutsideReviewSettings, updateOutsideReviewSettings } from "../../services/adminApi";
import { showError, showSuccess } from "../../utils/toaster";

const inputClass =
  "w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100 disabled:opacity-60";

/**
 * Admin Settings -> Outside Reviews: the reward a Pandit Ji earns when a
 * Yajmaan's feedback for a puja done outside the app is approved, the
 * monthly limit, and whether 4-5 star reviews skip admin approval.
 */
export default function OutsideReviewSettings() {
  const [autoCredit, setAutoCredit] = useState(false);
  const [amount, setAmount] = useState("51");
  const [cap, setCap] = useState("10");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getOutsideReviewSettings()
      .then((data) => {
        setAutoCredit(Boolean(data?.auto_credit));
        setAmount(String(data?.reward_amount ?? 51));
        setCap(String(data?.monthly_reward_cap ?? 10));
      })
      .catch(() => showError("Could not load outside review settings."))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(event) {
    event.preventDefault();
    const rewardAmount = Number(amount);
    const monthlyRewardCap = Number(cap);
    if (!Number.isFinite(rewardAmount) || rewardAmount < 0 || rewardAmount > 10000) {
      showError("Reward must be between Rs. 0 and Rs. 10,000.");
      return;
    }
    if (!Number.isInteger(monthlyRewardCap) || monthlyRewardCap < 0 || monthlyRewardCap > 1000) {
      showError("Monthly limit must be a whole number from 0 to 1000.");
      return;
    }
    setSaving(true);
    try {
      await updateOutsideReviewSettings({ autoCredit, rewardAmount, monthlyRewardCap });
      showSuccess("Outside review settings updated.");
    } catch (error) {
      showError(error?.message || "Could not save outside review settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-amber-100 bg-white p-5 shadow-sm">
      <h2 className="font-serif text-lg font-semibold text-maroon">Outside Reviews</h2>
      <p className="mt-1 text-sm text-slate-500">
        Feedback from Yajmaan whose puja a Pandit Ji did outside the app. Each Yajmaan can review a Pandit Ji once; every
        approved review earns the Pandit Ji a wallet reward, up to the monthly limit.
      </p>

      {loading ? (
        <p className="mt-3 text-sm text-slate-400">Loading...</p>
      ) : (
        <form onSubmit={handleSave} className="mt-4 grid gap-4 rounded-xl border border-amber-100 bg-cream px-4 py-4">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={autoCredit}
              onChange={(e) => setAutoCredit(e.target.checked)}
              disabled={saving}
              className="mt-1 h-4 w-4 accent-maroon"
            />
            <span className="text-sm text-slate-700">
              <span className="font-semibold">Credit the reward directly (no admin approval) for 4-5 star reviews</span>
              <span className="mt-0.5 block text-xs text-slate-500">
                When ticked, 4-5 star reviews go live and the reward is credited immediately. 1-3 star reviews always wait for
                admin approval. When not ticked, every review waits for admin approval.
              </span>
            </span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Reward per approved review (Rs.)</span>
              <input type="number" min={0} step="1" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={saving} className={inputClass} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Max paid reviews per Pandit Ji per month</span>
              <input type="number" min={0} step="1" value={cap} onChange={(e) => setCap(e.target.value)} disabled={saving} className={inputClass} />
            </label>
          </div>
          <p className="text-xs text-slate-500">
            Reviews past the monthly limit are still published, just without a reward. The month follows India time.
          </p>

          <button
            type="submit"
            disabled={saving}
            className="interactive-button w-fit rounded-full bg-maroon px-6 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Outside Review Settings"}
          </button>
        </form>
      )}
    </div>
  );
}
