import { useCallback, useEffect, useState } from "react";

import ConfirmDialog from "../../components/admin/ConfirmDialog";
import {
  approveOutsideReview,
  hideOutsideReview,
  listOutsideReviewsAdmin,
  rejectOutsideReview,
} from "../../services/adminApi";
import { showError, showSuccess } from "../../utils/toaster";

const PAGE_SIZE = 10;
const TABS = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "hidden", label: "Hidden" },
];

const SKIPPED_LABELS = {
  monthly_cap: "No reward: monthly limit reached",
  admin_choice: "Approved without reward",
  no_account: "No reward: Pandit Ji has no login",
  wallet_error: "Reward failed: check wallet",
};

function Stars({ rating }) {
  return (
    <span className="text-sm text-saffron" aria-label={`${rating} out of 5 stars`}>
      {"★".repeat(rating)}
      <span className="text-slate-300">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  } catch {
    return iso;
  }
}

/**
 * Admin -> Outside Reviews: Yajmaan feedback for pujas Pandit Ji did
 * outside the app. Approve (with or without the wallet reward), reject,
 * or hide an approved one. Kept apart from booking Testimonials.
 */
export default function AdminOutsideReviewsPage() {
  const [status, setStatus] = useState("pending");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, counts: {}, settings: null });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [payReward, setPayReward] = useState({});
  const [confirm, setConfirm] = useState(null); // {kind: "reject"|"hide", review}
  const [note, setNote] = useState("");
  const [zoomed, setZoomed] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => setPage(1), [debouncedSearch, status]);

  const load = useCallback(() => {
    setLoading(true);
    return listOutsideReviewsAdmin({ status, search: debouncedSearch, page, pageSize: PAGE_SIZE })
      .then((result) => setData({ items: result?.items || [], total: result?.total || 0, counts: result?.counts || {}, settings: result?.settings || null }))
      .catch((error) => {
        showError(error?.message || "Could not load outside reviews.");
        setData((current) => ({ ...current, items: [], total: 0 }));
      })
      .finally(() => setLoading(false));
  }, [status, debouncedSearch, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleApprove(review) {
    setBusyId(review.id);
    try {
      const result = await approveOutsideReview(review.id, { payReward: payReward[review.id] ?? !review.reward_paid_at });
      showSuccess(result?.message || "Review approved.");
      await load();
    } catch (error) {
      showError(error?.message || "Could not approve the review.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirm() {
    const { kind, review } = confirm;
    setBusyId(review.id);
    try {
      const result = kind === "reject" ? await rejectOutsideReview(review.id, note) : await hideOutsideReview(review.id, note);
      showSuccess(result?.message || "Done.");
      setConfirm(null);
      setNote("");
      await load();
    } catch (error) {
      showError(error?.message || "Could not update the review.");
    } finally {
      setBusyId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const reward = data.settings?.reward_amount ?? 51;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-maroon">Outside Reviews</h1>
        <p className="mt-1 text-sm text-slate-500">
          Feedback from Yajmaan for pujas a Pandit Ji did outside the app. Approving publishes it on the Pandit Ji&apos;s
          profile and credits Rs. {reward} to their wallet (up to {data.settings?.monthly_reward_cap ?? 10} per Pandit Ji
          per month).{" "}
          {data.settings?.auto_credit
            ? "Auto-credit is ON: 4-5 star reviews are published and paid automatically."
            : "Auto-credit is OFF: every review waits here."}{" "}
          Change this in Settings.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatus(tab.key)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold ${status === tab.key ? "bg-maroon text-white" : "border border-amber-200 bg-white text-slate-600 hover:bg-amber-50"}`}
            >
              {tab.label} <span className="opacity-75">({data.counts?.[tab.key] ?? 0})</span>
            </button>
          ))}
        </div>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search Pandit Ji, Yajmaan name or phone"
          className="w-full rounded-full border border-amber-200 px-4 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100 sm:w-80"
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">Loading reviews...</p>
      ) : data.items.length === 0 ? (
        <div className="rounded-2xl border border-amber-100 bg-white p-10 text-center text-sm text-slate-400">No {status} reviews.</div>
      ) : (
        <div className="space-y-3">
          {data.items.map((review) => {
            const busy = busyId === review.id;
            const pandit = review.pandit || {};
            const yajmaan = review.yajmaan || {};
            const willPay = payReward[review.id] ?? !review.reward_paid_at;
            return (
              <div key={review.id} className="rounded-2xl border border-amber-100 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5 text-sm">
                    <p className="font-semibold text-slate-800">
                      For: {pandit.display_name || pandit.name || "Pandit Ji"}
                      {pandit.city ? <span className="font-normal text-slate-500"> · {pandit.city}</span> : null}
                    </p>
                    <p className="text-slate-600">
                      By: {yajmaan.full_name || "Yajmaan"}
                      {yajmaan.phone ? <span className="text-slate-500"> · {yajmaan.phone}</span> : null}
                      {yajmaan.email ? <span className="text-slate-500"> · {yajmaan.email}</span> : null}
                    </p>
                    <p className="text-xs text-slate-400">
                      Yajmaan joined {formatDateTime(yajmaan.created_at)} · review {formatDateTime(review.created_at)}
                    </p>
                  </div>
                  <div className="text-right">
                    <Stars rating={review.rating} />
                    {review.auto_approved ? <p className="mt-1 text-xs font-semibold text-sky-700">Auto-approved</p> : null}
                    {review.reward_paid_at ? (
                      <p className="mt-1 text-xs font-semibold text-emerald-700">Rs. {Number(review.reward_amount)} paid</p>
                    ) : review.reward_skipped_reason ? (
                      <p className="mt-1 text-xs font-semibold text-slate-500">{SKIPPED_LABELS[review.reward_skipped_reason] || review.reward_skipped_reason}</p>
                    ) : null}
                  </div>
                </div>

                {review.puja_name ? <p className="mt-3 text-xs font-semibold uppercase text-slate-500">Puja: {review.puja_name}</p> : null}
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{review.comment}</p>

                {review.photo_urls?.length > 0 && (
                  <div className="mt-3 flex gap-2">
                    {review.photo_urls.map((url) => (
                      <button key={url} type="button" onClick={() => setZoomed(url)} className="h-20 w-20 overflow-hidden rounded-lg border border-amber-100">
                        <img src={url} alt="Review" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}

                {review.admin_note ? <p className="mt-2 text-xs text-slate-500">Admin note: {review.admin_note}</p> : null}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-amber-50 pt-3">
                  {review.status !== "approved" && (
                    <>
                      <label className="mr-2 flex items-center gap-2 text-sm text-slate-600">
                        <input
                          type="checkbox"
                          checked={willPay}
                          disabled={busy || Boolean(review.reward_paid_at)}
                          onChange={(e) => setPayReward((current) => ({ ...current, [review.id]: e.target.checked }))}
                          className="h-4 w-4 accent-maroon"
                        />
                        {review.reward_paid_at ? "Reward already paid" : `Credit Rs. ${reward} to Pandit Ji`}
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleApprove(review)}
                        className="interactive-button rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
                      >
                        {busy ? "Saving..." : "Approve"}
                      </button>
                    </>
                  )}
                  {review.status === "pending" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirm({ kind: "reject", review })}
                      className="interactive-button rounded-full border border-rose-200 px-4 py-1.5 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  )}
                  {review.status === "approved" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirm({ kind: "hide", review })}
                      className="interactive-button rounded-full border border-slate-200 px-4 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                    >
                      Hide from profile
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
        <span>
          {data.total} {status} review(s)
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            className="interactive-button rounded-lg border border-amber-200 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <span className="px-2 py-1.5">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            className="interactive-button rounded-lg border border-amber-200 px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.kind === "reject" ? "Reject this review?" : "Hide this review?"}
        message={
          confirm?.kind === "reject"
            ? "It will never be shown and no reward is paid."
            : "It will be removed from the Pandit Ji's profile and rating. Any reward already paid stays with the Pandit Ji."
        }
        confirmLabel={confirm?.kind === "reject" ? "Reject" : "Hide"}
        confirmClassName="bg-rose-600 hover:bg-rose-700"
        onConfirm={handleConfirm}
        onClose={() => {
          setConfirm(null);
          setNote("");
        }}
        loading={Boolean(confirm && busyId === confirm.review.id)}
      >
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Reason (optional, for admin records)"
          className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon"
        />
      </ConfirmDialog>

      {zoomed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setZoomed(null)} role="dialog" aria-modal="true">
          <img src={zoomed} alt="Review" className="max-h-[85vh] max-w-full rounded-xl object-contain" />
        </div>
      )}
    </div>
  );
}
