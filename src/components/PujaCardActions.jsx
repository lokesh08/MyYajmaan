import { useEffect, useId, useRef, useState } from "react";

import { t } from "../i18n";
import {
  DURATION_START_TIMES,
  clockTime,
  durationBand,
  durationEnd,
  shortDuration,
  splitDuration,
} from "../utils/pujaDuration";

// The three actions on every puja card (home page sliders, the Book a
// Puja catalogue, a Pandit Ji's pujas): Book, View Details and Duration.
//
// Duration is information, not an action, so it looks like a soft info
// chip (clock + caret) rather than a third button. It opens a panel
// inside the card (the cards clip overflow, so no popover) with a
// start -> end timeline for a chosen start time. Escape, a click
// outside, or opening another card's panel closes it.

const OPEN_EVENT = "myyajmaan:puja-duration-open";

const BAND_STYLE = {
  short: { bar: "from-emerald-400 to-emerald-500", label: "Short ritual" },
  medium: { bar: "from-amber-400 to-saffron", label: "Medium-length ritual" },
  long: { bar: "from-saffron to-maroon", label: "Long ritual" },
};

function longDuration(minutes) {
  const parts = splitDuration(minutes);
  if (!parts) return "";
  return [
    parts.days ? t(parts.days === 1 ? "{n} day" : "{n} days", { n: parts.days }) : "",
    parts.hours ? t("{n} hr", { n: parts.hours }) : "",
    parts.minutes ? t("{n} min", { n: parts.minutes }) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export default function PujaCardActions({ puja, onView, onBook }) {
  const [open, setOpen] = useState(false);
  const [startId, setStartId] = useState(DURATION_START_TIMES[0].id);
  const panelId = useId();
  const rootRef = useRef(null);

  const minutes = Number(puja?.duration_minutes) || 0;
  const hasDuration = minutes > 0;
  const band = BAND_STYLE[durationBand(minutes)];
  const start = DURATION_START_TIMES.find((s) => s.id === startId) || DURATION_START_TIMES[0];
  const end = hasDuration ? durationEnd(start.minutes, minutes) : null;

  // Only one card's panel open at a time; Escape / outside click close it.
  useEffect(() => {
    function onOtherOpened(event) {
      if (event.detail !== panelId) setOpen(false);
    }
    window.addEventListener(OPEN_EVENT, onOtherOpened);
    return () => window.removeEventListener(OPEN_EVENT, onOtherOpened);
  }, [panelId]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointer(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: panelId }));
  }

  const buttonBase = "interactive-button min-h-[44px] rounded-full px-2 py-1.5 text-xs font-semibold transition";

  return (
    <div ref={rootRef}>
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onBook(puja)}
          aria-label={t("Book {title}", { title: puja.title })}
          className={`${buttonBase} bg-maroon text-white shadow-sm hover:opacity-90`}
        >
          {t("Book")}
        </button>
        <button
          type="button"
          onClick={() => onView(puja)}
          aria-label={t("View details for {title}", { title: puja.title })}
          className={`${buttonBase} border border-amber-200 bg-white text-slate-700 hover:border-maroon hover:text-maroon`}
        >
          {t("View Details")}
        </button>
        <button
          type="button"
          onClick={toggle}
          disabled={!hasDuration}
          aria-expanded={open}
          aria-controls={panelId}
          title={hasDuration ? t("See how long this puja takes") : t("Duration not available")}
          className={`${buttonBase} inline-flex items-center justify-center gap-1 ${
            open
              ? "bg-saffron text-white shadow-sm"
              : "border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 text-maroon hover:border-saffron"
          } disabled:cursor-not-allowed disabled:opacity-50`}
        >
          <span aria-hidden="true">⏱</span>
          <span>{hasDuration ? shortDuration(minutes) : "–"}</span>
          {hasDuration && (
            <span aria-hidden="true" className={`text-[10px] transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
              ▾
            </span>
          )}
        </button>
      </div>

      {open && hasDuration && (
        <div
          id={panelId}
          role="region"
          aria-label={t("Puja duration")}
          className="mt-3 rounded-2xl border border-amber-200 bg-gradient-to-b from-amber-50 to-white p-3 text-left shadow-sm"
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-maroon">{t("Takes about {duration}", { duration: longDuration(minutes) })}</p>
            <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500 ring-1 ring-amber-200">
              {t(band.label)}
            </span>
          </div>

          {/* start ●━━━━━● end */}
          {end && (
            <div className="mt-3" aria-live="polite">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full border-2 border-white bg-emerald-500 shadow ring-1 ring-emerald-300" aria-hidden="true" />
                <div className={`relative h-2 flex-1 rounded-full bg-gradient-to-r ${band.bar}`} aria-hidden="true">
                  <span className="absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold text-slate-500">
                    {shortDuration(minutes)}
                  </span>
                </div>
                <span className="h-3 w-3 shrink-0 rounded-full border-2 border-white bg-maroon shadow ring-1 ring-maroon/30" aria-hidden="true" />
              </div>
              <div className="mt-1.5 flex justify-between text-xs">
                <span>
                  <span className="block text-[10px] uppercase text-slate-400">{t("Starts")}</span>
                  <span className="font-semibold text-slate-800">{clockTime(start.minutes)}</span>
                </span>
                <span className="text-right">
                  <span className="block text-[10px] uppercase text-slate-400">{t("Ends around")}</span>
                  <span className="font-semibold text-slate-800">{end.time}</span>
                  {end.daysLater > 0 ? (
                    <span className="block text-[10px] font-semibold text-maroon">
                      {t(end.daysLater === 1 ? "(next day)" : "({n} days later)", { n: end.daysLater })}
                    </span>
                  ) : null}
                </span>
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t("Start time")}>
            <span className="text-[11px] font-semibold text-slate-500">{t("Start in the")}</span>
            {DURATION_START_TIMES.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={option.id === startId}
                onClick={() => setStartId(option.id)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  option.id === startId ? "bg-maroon text-white" : "border border-amber-200 bg-white text-slate-700 hover:border-maroon"
                }`}
              >
                {t(option.label)}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">{t("Actual time may vary with the rituals and muhurat.")}</p>
        </div>
      )}
    </div>
  );
}
