// Run with: npm run test:unit
import assert from "node:assert/strict";
import { test } from "node:test";

import { normalizeIndianPhone, telLink, whatsappLink } from "./contact.js";

test("phone numbers normalise to digits with country code", () => {
  assert.equal(normalizeIndianPhone("9876543210"), "919876543210");
  assert.equal(normalizeIndianPhone("98765 43210"), "919876543210");
  assert.equal(normalizeIndianPhone("+91-98765-43210"), "919876543210");
  assert.equal(normalizeIndianPhone("09876543210"), "919876543210");
  assert.equal(normalizeIndianPhone("919876543210"), "919876543210");
  assert.equal(normalizeIndianPhone("12345"), null);
  assert.equal(normalizeIndianPhone(null), null);
});

test("call and WhatsApp links", () => {
  assert.equal(telLink("9876543210"), "tel:+919876543210");
  assert.equal(whatsappLink("9876543210"), "https://wa.me/919876543210");
  assert.equal(whatsappLink("9876543210", "Namaste 🙏"), "https://wa.me/919876543210?text=Namaste%20%F0%9F%99%8F");
  assert.equal(telLink(""), null);
  assert.equal(whatsappLink("abc", "hi"), null);
});
