/**
 * Pandit Ji travel/distance helpers -- the server decides (see the API's
 * geo.py travel_quote); these only describe its answer for the screens.
 *
 * travel = { status, distance_km, charge, bookable, approximate }
 *   status: nearby | travel | not_travelling | unknown | no_user_location
 */

export const TRAVEL_GROUPS = ["nearby", "travel", "unavailable", "unknown"];

/** Which list section a Pandit Ji falls in; null when no location was used. */
export function travelGroup(travel) {
  switch (travel?.status) {
    case "nearby":
      return "nearby";
    case "travel":
      return "travel";
    case "not_travelling":
    case "out_of_range":
      return "unavailable";
    case "unknown":
      return "unknown";
    default:
      return null;
  }
}

/** Bookable unless the server said otherwise (no quote = no restriction). */
export function isBookable(travel) {
  return !travel || travel.bookable !== false;
}

export function formatDistance(km) {
  const value = Number(km);
  if (km === null || km === undefined || Number.isNaN(value)) return "";
  if (value < 1) return "< 1 km";
  return value < 10 ? `${value.toFixed(1)} km` : `${Math.round(value)} km`;
}

export function travelCharge(travel) {
  const charge = Number(travel?.charge);
  return travel?.status === "travel" && charge > 0 ? charge : 0;
}

/** ~100 m precision: enough for distance bands, kinder to privacy and caching. */
export function roundCoord(value) {
  // Number(null) and Number("") are 0 -- a missing coordinate must stay
  // missing, not become the point 0,0 in the ocean.
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num * 1000) / 1000 : undefined;
}

/** Query params describing where a saved address is (pin first, else PIN code). */
export function addressLocationParams(address) {
  if (!address) return {};
  const lat = roundCoord(address.latitude);
  const lng = roundCoord(address.longitude);
  const pincode = String(address.pincode || address.address_pincode || "").replace(/\s/g, "") || undefined;
  if (lat !== undefined && lng !== undefined) return { lat, lng, pincode };
  return { pincode };
}

/** Sum the payable total: GST covers the platform fee and the travel charge. */
export function priceBreakdown({ panditPrice = 0, premiumFee = 0, discount = 0, platformFee = 0, gstPercent = 0, travelCharge: travel = 0 }) {
  const round2 = (n) => Math.round(n * 100) / 100;
  const subtotal = Number(panditPrice) + Number(premiumFee);
  const discountedSubtotal = Math.max(0, subtotal - Number(discount));
  const taxable = Number(platformFee) + Number(travel);
  const gstAmount = round2((taxable * Number(gstPercent)) / 100);
  const payableAmount = round2(discountedSubtotal + Number(platformFee) + Number(travel) + gstAmount);
  return { subtotal, discountedSubtotal, gstAmount, payableAmount };
}
