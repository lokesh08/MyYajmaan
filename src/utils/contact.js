// Call / WhatsApp links for a phone number as people type it in India
// ("98765 43210", "+91-9876543210", "09876543210"). No React/DOM
// imports, so it is unit tested with `node --test` (see contact.test.js).

// Digits with the country code: "919876543210"; null if it doesn't look
// like a phone number.
export function normalizeIndianPhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function telLink(phone) {
  const digits = normalizeIndianPhone(phone);
  return digits ? `tel:+${digits}` : null;
}

// wa.me chat with an optional pre-filled message.
export function whatsappLink(phone, text) {
  const digits = normalizeIndianPhone(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
