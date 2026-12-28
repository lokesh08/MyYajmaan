import { useEffect, useMemo, useState } from "react";

import Modal from "./Modal";
import {
  MAX_OUTSIDE_REVIEW_PHOTOS,
  MIN_OUTSIDE_REVIEW_LENGTH,
  submitOutsideReview,
} from "../services/outsideReviews";
import { showError, showSuccess } from "../utils/toaster";
import { t } from "../i18n";
import { X } from "lucide-react";

const RATING_WORDS = ["", "Poor", "Below average", "Good", "Very good", "Excellent"];

/**
 * Popup for a Yajmaan to rate a Pandit Ji for a puja done outside the
 * app. Rating and feedback are required, photos optional (max 3).
 * onDone(result) gets the server answer ({status: "pending"|"approved"}).
 */
export default function OutsideReviewDialog({ open, pandit, onClose, onDone }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [pujaName, setPujaName] = useState("");
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setRating(0);
      setComment("");
      setPujaName("");
      setFiles([]);
    }
  }, [open]);

  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  function addFiles(event) {
    const chosen = Array.from(event.target.files || []).filter((file) => file.type.startsWith("image/"));
    event.target.value = "";
    const next = [...files, ...chosen];
    if (next.length > MAX_OUTSIDE_REVIEW_PHOTOS) {
      showError(t("Please choose at most {count} photos.", { count: MAX_OUTSIDE_REVIEW_PHOTOS }));
    }
    setFiles(next.slice(0, MAX_OUTSIDE_REVIEW_PHOTOS));
  }

  async function handleSubmit() {
    const text = comment.trim();
    if (!rating) {
      showError(t("Please select a rating."));
      return;
    }
    if (text.length < MIN_OUTSIDE_REVIEW_LENGTH) {
      showError(t("Please write at least {count} characters of feedback.", { count: MIN_OUTSIDE_REVIEW_LENGTH }));
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitOutsideReview(pandit.id, { rating, comment: text, pujaName: pujaName.trim(), photos: files });
      showSuccess(
        result?.status === "approved"
          ? t("Thank you! Your feedback is now live on the Pandit Ji's profile.")
          : t("Thank you! Your feedback has been sent to our team for review."),
      );
      onDone?.(result);
      onClose();
    } catch (error) {
      if (error?.code === "ALREADY_REVIEWED") {
        showError(t("You have already shared feedback for this Pandit Ji."));
        onDone?.({ status: "pending", already: true });
        onClose();
      } else {
        showError(error?.message || t("Could not submit your feedback."));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const name = pandit?.display_name || pandit?.name || t("Pandit Ji");
  const remaining = MAX_OUTSIDE_REVIEW_PHOTOS - files.length;

  return (
    <Modal open={open} onClose={submitting ? () => {} : onClose} title={t("Share your puja experience")} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          {t("Did {name} perform a puja for you outside MyYajmaan? Your honest feedback helps other Yajmaan choose with confidence.", { name })}
        </p>

        <div>
          <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("Rating *")}</span>
          <div className="flex items-center gap-2">
            <div className="flex gap-1" role="radiogroup" aria-label={t("Rating *")}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  role="radio"
                  aria-checked={star === rating}
                  onClick={() => setRating(star)}
                  className={`text-3xl leading-none transition ${star <= rating ? "text-amber-400" : "text-slate-200 hover:text-amber-200"}`}
                  aria-label={`${star} star`}
                >
                  ★
                </button>
              ))}
            </div>
            {rating ? <span className="text-sm font-semibold text-slate-600">{t(RATING_WORDS[rating])}</span> : null}
          </div>
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("Which puja? (optional)")}</span>
          <input
            value={pujaName}
            onChange={(e) => setPujaName(e.target.value)}
            maxLength={120}
            placeholder={t("e.g. Griha Pravesh, Satyanarayan Katha")}
            className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">{t("Your Feedback *")}</span>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={4}
            maxLength={1000}
            placeholder={t("How was the puja? Was Pandit Ji on time and were the rituals explained well?")}
            className="w-full rounded-xl border border-amber-200 px-3 py-2 text-sm outline-none focus:border-maroon focus:ring-2 focus:ring-amber-100"
          />
          <span className="mt-0.5 block text-right text-[11px] text-slate-400">{comment.trim().length}/1000</span>
        </label>

        <div>
          <span className="mb-1 block text-xs font-semibold uppercase text-slate-500">
            {t("Photos (optional, up to {count})", { count: MAX_OUTSIDE_REVIEW_PHOTOS })}
          </span>
          <div className="flex flex-wrap gap-2">
            {previews.map((url, index) => (
              <div key={url} className="relative h-20 w-20 overflow-hidden rounded-xl border border-amber-100">
                <img src={url} alt="" className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs text-white"
                  aria-label={t("Remove photo")}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
            {remaining > 0 && (
              <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-amber-200 text-xs font-semibold text-maroon hover:bg-amber-50">
                <span className="text-xl leading-none">+</span>
                {t("Add photo")}
                <input type="file" accept="image/*" multiple onChange={addFiles} className="sr-only" />
              </label>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="interactive-button rounded-full border border-amber-200 px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-amber-50"
        >
          {t("Cancel")}
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting}
          className="interactive-button rounded-full bg-maroon px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? t("Submitting...") : t("Submit Feedback")}
        </button>
      </div>
    </Modal>
  );
}
