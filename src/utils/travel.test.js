import test from "node:test";
import assert from "node:assert/strict";

import { addressLocationParams, formatDistance, isBookable, priceBreakdown, roundCoord, travelCharge, travelGroup } from "./travel.js";

test("travelGroup maps server statuses to list sections", () => {
  assert.equal(travelGroup({ status: "nearby" }), "nearby");
  assert.equal(travelGroup({ status: "travel" }), "travel");
  assert.equal(travelGroup({ status: "not_travelling" }), "unavailable");
  assert.equal(travelGroup({ status: "unknown" }), "unknown");
  assert.equal(travelGroup({ status: "no_user_location" }), null);
  assert.equal(travelGroup(undefined), null);
});

test("isBookable trusts the server and defaults to bookable", () => {
  assert.equal(isBookable(undefined), true);
  assert.equal(isBookable({ bookable: true }), true);
  assert.equal(isBookable({ bookable: false }), false);
});

test("formatDistance", () => {
  assert.equal(formatDistance(0.4), "< 1 km");
  assert.equal(formatDistance(3.24), "3.2 km");
  assert.equal(formatDistance(42.6), "43 km");
  assert.equal(formatDistance(null), "");
});

test("travelCharge only counts for travelling Pandit Ji", () => {
  assert.equal(travelCharge({ status: "travel", charge: 500 }), 500);
  assert.equal(travelCharge({ status: "nearby", charge: 0 }), 0);
  assert.equal(travelCharge({ status: "not_travelling", charge: 0 }), 0);
});

test("addressLocationParams prefers the pin, keeps the PIN code", () => {
  assert.deepEqual(addressLocationParams({ latitude: 26.449912, longitude: 74.639934, pincode: "305001" }), {
    lat: 26.45,
    lng: 74.64,
    pincode: "305001",
  });
  assert.deepEqual(addressLocationParams({ pincode: "305 001" }), { pincode: "305001" });
  assert.equal(roundCoord("x"), undefined);
  // A saved address without a map pin: use its PIN code, never 0,0.
  assert.equal(roundCoord(null), undefined);
  assert.equal(roundCoord(""), undefined);
  assert.equal(roundCoord(0), 0);
  assert.deepEqual(addressLocationParams({ latitude: null, longitude: null, pincode: "221001" }), { pincode: "221001" });
});

test("priceBreakdown: GST on platform fee + travel, coupon never touches travel", () => {
  const result = priceBreakdown({ panditPrice: 2100, discount: 200, platformFee: 200, gstPercent: 18, travelCharge: 500 });
  assert.equal(result.gstAmount, 126); // 18% of (200 + 500)
  assert.equal(result.payableAmount, 1900 + 200 + 500 + 126);

  const noTravel = priceBreakdown({ panditPrice: 2100, platformFee: 200, gstPercent: 18 });
  assert.equal(noTravel.gstAmount, 36);
  assert.equal(noTravel.payableAmount, 2336);
});
