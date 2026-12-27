import { get, post } from "../api";

// Yajmaan feedback for a puja done outside the app ("outside reviews").
// Separate from booking reviews (clientApi.submitReview).

const MULTIPART_CONFIG = { headers: { "Content-Type": undefined } };

export const MAX_OUTSIDE_REVIEW_PHOTOS = 3;
export const MIN_OUTSIDE_REVIEW_LENGTH = 10;

export function submitOutsideReview(panditId, { rating, comment, pujaName, photos }) {
  const formData = new FormData();
  formData.append("rating", rating);
  formData.append("comment", comment);
  if (pujaName) formData.append("puja_name", pujaName);
  (photos || []).forEach((file) => formData.append("photos", file));
  return post(`/pandits/${panditId}/outside-reviews`, formData, MULTIPART_CONFIG);
}

export function getMyOutsideReview(panditId) {
  return get(`/pandits/${panditId}/outside-reviews/mine`);
}

export function listOutsideReviews(panditId, { page = 1, pageSize = 6 } = {}) {
  return get(`/pandits/${panditId}/outside-reviews`, { params: { page, page_size: pageSize } });
}
