// How long a puja takes, for the Duration button on puja cards (see
// components/PujaCardActions.jsx). No React/DOM imports, so it is unit
// tested with `node --test` (see pujaDuration.test.js).

// Start times offered in the "if it starts at…" picker, 24h minutes.
export const DURATION_START_TIMES = [
  { id: "morning", label: "Morning", minutes: 7 * 60 },
  { id: "noon", label: "Noon", minutes: 12 * 60 },
  { id: "evening", label: "Evening", minutes: 18 * 60 },
];

// 90 -> { days: 0, hours: 1, minutes: 30 }; null for missing/invalid.
export function splitDuration(totalMinutes) {
  const total = Math.round(Number(totalMinutes));
  if (!Number.isFinite(total) || total <= 0) return null;
  return {
    days: Math.floor(total / 1440),
    hours: Math.floor((total % 1440) / 60),
    minutes: total % 60,
  };
}

// Short form for the button: 45 -> "45m", 90 -> "1h 30m", 120 -> "2h",
// 1440 -> "1d", 1500 -> "1d 1h".
export function shortDuration(totalMinutes) {
  const parts = splitDuration(totalMinutes);
  if (!parts) return "";
  const out = [];
  if (parts.days) out.push(`${parts.days}d`);
  if (parts.hours) out.push(`${parts.hours}h`);
  if (parts.minutes && !parts.days) out.push(`${parts.minutes}m`);
  return out.join(" ") || `${parts.minutes}m`;
}

// "7:00 AM" for minutes after midnight (wraps past midnight).
export function clockTime(minutesAfterMidnight) {
  const m = ((Math.round(minutesAfterMidnight) % 1440) + 1440) % 1440;
  const hours = Math.floor(m / 60);
  const mins = String(m % 60).padStart(2, "0");
  return `${hours % 12 || 12}:${mins} ${hours >= 12 ? "PM" : "AM"}`;
}

// When a puja of `duration` minutes ends if it starts at `start`
// (minutes after midnight): end clock time and how many days later.
export function durationEnd(start, duration) {
  const parts = splitDuration(duration);
  if (!parts) return null;
  const end = start + Math.round(Number(duration));
  return { time: clockTime(end), daysLater: Math.floor(end / 1440) };
}

// Rough size of the ritual, for the colour of the bar.
export function durationBand(totalMinutes) {
  const total = Number(totalMinutes) || 0;
  if (total <= 60) return "short";
  if (total <= 180) return "medium";
  return "long";
}
