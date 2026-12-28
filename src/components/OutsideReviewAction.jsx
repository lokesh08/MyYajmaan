import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import OutsideReviewDialog from "./OutsideReviewDialog";
import { useAuth } from "../context/AuthContext";
import { getMyOutsideReview } from "../services/outsideReviews";
import { t } from "../i18n";
import { Check, Star } from "lucide-react";

/**
 * "Give feedback" for a puja this Pandit Ji did outside the app.
 *  - Logged out: goes to the Yajmaan login and comes back with the popup open.
 *  - Pandit Ji / admin accounts: nothing shown (only Yajmaan can review).
 *  - Already reviewed: a small "feedback shared" note instead.
 * `autoOpen` opens the popup on arrival (the page's ?review=1 link).
 */
export default function OutsideReviewAction({ pandit, autoOpen = false, onSubmitted }) {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, role } = useAuth();
  const [mine, setMine] = useState(undefined); // undefined = not checked yet
  const [open, setOpen] = useState(false);

  const isYajmaan = isAuthenticated && role === "user";
  const returnPath = `/pandit/${pandit.id}?review=1`;

  useEffect(() => {
    if (!isYajmaan) {
      setMine(null);
      return undefined;
    }
    let active = true;
    getMyOutsideReview(pandit.id)
      .then((data) => active && setMine(data?.review || null))
      .catch(() => active && setMine(null));
    return () => {
      active = false;
    };
  }, [isYajmaan, pandit.id]);

  useEffect(() => {
    if (!autoOpen || authLoading) return;
    if (!isAuthenticated) {
      navigate("/login", { state: { from: returnPath }, replace: true });
    } else if (isYajmaan && mine === null) {
      setOpen(true);
    }
    // Only on arrival / once the review lookup is known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen, authLoading, isAuthenticated, isYajmaan, mine]);

  if (authLoading || (isAuthenticated && !isYajmaan)) return null;

  if (mine) {
    return (
      <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-emerald-50 px-4 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200">
        <Check className="h-4 w-4" aria-hidden="true" /> {mine.status === "approved" ? t("Your feedback is live") : mine.status === "pending" ? t("Feedback under review") : t("Feedback shared")}
      </span>
    );
  }

  function handleClick() {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: returnPath } });
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={isYajmaan && mine === undefined}
        className="min-h-[44px] rounded-full border border-emerald-300 bg-emerald-50 px-5 py-2.5 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
        title={t("Had a puja with this Pandit Ji outside MyYajmaan? Rate your experience.")}
      >
        <span className="inline-flex items-center gap-1.5"><Star className="h-4 w-4 fill-amber-400 text-amber-500" aria-hidden="true" />{t("Give feedback")}</span>
      </button>
      <OutsideReviewDialog
        open={open}
        pandit={pandit}
        onClose={() => setOpen(false)}
        onDone={(result) => {
          setMine({ status: result?.status || "pending" });
          onSubmitted?.(result);
        }}
      />
    </>
  );
}
