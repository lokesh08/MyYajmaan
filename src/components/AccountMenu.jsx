import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";

import { t } from "../i18n";
import { House } from "lucide-react";

// Desktop header account button: avatar initial (+ first name on wide
// screens) opening a small menu with the full name, role, Dashboard and
// Logout. Replaces the old "Hello, <name> / role" text + Logout button,
// which together pushed the header's links onto two lines. Phones keep
// all of this in the ☰ menu (MobileNav).
//
// Same portal + fixed-position approach as NotificationBell: the header
// clips overflow for its glow effects, so an in-place dropdown would be
// cut off at the header's bottom edge.

function initialOf(name) {
  const trimmed = String(name || "").trim();
  return trimmed ? trimmed[0].toUpperCase() : "?";
}

export default function AccountMenu({ userName, roleLabel, dashboard, onLogout }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const firstName = String(userName || "").trim().split(/\s+/)[0];

  function updatePosition() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({ top: rect.bottom + 8, right: window.innerWidth - rect.right });
  }

  function toggle() {
    if (!open) updatePosition();
    setOpen((value) => !value);
  }

  useEffect(() => {
    if (!open) return undefined;
    function onPointer(event) {
      if (buttonRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return;
      setOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    // The header isn't sticky: close on page scroll rather than chase it.
    function onScroll() {
      setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("Account menu")}
        title={userName}
        className={`interactive-button flex items-center gap-2 rounded-full border py-1 pl-1 pr-2 transition xl:pr-3 ${
          open ? "border-amber-200/70 bg-white/15" : "border-amber-200/40 hover:bg-white/10"
        }`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-saffron to-sand font-serif text-sm font-bold text-maroon shadow-glow-gold-sm">
          {initialOf(userName)}
        </span>
        <span className="hidden max-w-[8rem] truncate text-sm font-semibold text-amber-50 xl:inline">{firstName}</span>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
          className={`h-4 w-4 text-amber-100/80 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        >
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
        </svg>
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            aria-label={t("Account menu")}
            style={{ position: "fixed", top: position.top, right: position.right }}
            className="z-50 w-64 overflow-hidden rounded-2xl border border-amber-100 bg-white shadow-card-lg"
          >
            <div className="flex items-center gap-3 bg-gradient-to-r from-amber-50 to-white px-4 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-saffron to-sand font-serif text-base font-bold text-maroon">
                {initialOf(userName)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-maroon">{t("Hello,")} {userName}</span>
                <span className="block text-xs text-slate-500">{roleLabel}</span>
              </span>
            </div>
            <div className="border-t border-amber-100 py-1">
              <Link
                to={dashboard.to}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-amber-50 hover:text-maroon"
              >
                <House className="h-4 w-4" aria-hidden="true" />
                {t(dashboard.label)}
              </Link>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700"
              >
                <span aria-hidden="true">↪</span>
                {t("Logout")}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
