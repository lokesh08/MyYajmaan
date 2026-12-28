import { useState } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { formatRupees, getTier, useAnimatedNumber } from "./pandit/EarningsCalculatorCard";
import { showInfo } from "../utils/toaster";
import { t } from "../i18n";
import { BadgeCheck, BellRing, ClipboardPen } from "lucide-react";
import { OmIcon } from "./icons/SacredIcons";

// Home page "Become a Pandit Ji" card: the joining bonus, a quick
// "more pujas, more earnings" estimate and the three steps to join.
//
// The bonus is real: signup_rewards.PANDIT_JOINING_BONUS, credited once
// when admin approves the profile -- keep this number in step with it.
// The earnings figure is only pujas x the Pandit Ji's own fee (no
// promise of bookings), same as EarningsCalculatorCard on the
// register page, whose levels this reuses.
const PANDIT_JOINING_BONUS = 51;

const FEE_OPTIONS = [1100, 2100, 5100];
const PUJAS_MIN = 2;
const PUJAS_MAX = 30;

const STEPS = [
  { icon: <ClipboardPen className="h-4 w-4" />, label: "Register" },
  { icon: <BadgeCheck className="h-4 w-4" />, label: "Get verified" },
  { icon: <BellRing className="h-4 w-4" />, label: "Receive bookings" },
];

export default function PanditJoinBenefits() {
  const { profile } = useAuth();
  const [pujas, setPujas] = useState(10);
  const [fee, setFee] = useState(FEE_OPTIONS[1]);

  const monthly = pujas * fee;
  const animatedMonthly = useAnimatedNumber(monthly);
  const tier = getTier(pujas);
  const percent = ((pujas - PUJAS_MIN) / (PUJAS_MAX - PUJAS_MIN)) * 100;
  const isPandit = profile?.role === "pandit";

  // Pandit Ji registration is for a new, separate account: someone
  // already logged in as a yajmaan/admin would just be bounced back.
  function handleJoin(event) {
    if (profile && !isPandit) {
      event.preventDefault();
      showInfo(t("Please log out first to register as a Pandit Ji with a separate account."));
    }
  }

  return (
    <div className="flex flex-col rounded-[1.1rem] border border-amber-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-saffron"><OmIcon className="text-sm tracking-normal" />{t("For Pandit Ji")}</p>
          <h2 className="font-serif text-lg font-semibold text-maroon">{t("Grow your seva with MyYajmaan")}</h2>
        </div>
        <Link
          to={isPandit ? "/pandit" : "/pandit/register"}
          onClick={handleJoin}
          title={isPandit ? t("Pandit Dashboard") : t("Register as a Pandit Ji")}
          className="interactive-button inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full bg-maroon px-4 text-sm font-semibold text-white shadow-sm"
        >
          {isPandit ? t("My Dashboard") : t("Become a Pandit Ji")} <span aria-hidden="true">›</span>
        </Link>
      </div>

      {/* Joining bonus */}
      <div className="mt-3 flex items-center gap-3 rounded-xl border border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-white px-3 py-2.5">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold to-saffron font-serif text-sm font-bold text-maroon shadow-glow-gold-sm ring-2 ring-white"
        >
          ₹{PANDIT_JOINING_BONUS}
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold text-maroon">{t("₹{amount} joining bonus", { amount: PANDIT_JOINING_BONUS })}</span>
          <span className="block text-xs leading-snug text-slate-600">{t("Added to your wallet as soon as your profile is approved.")}</span>
        </span>
      </div>

      {/* More pujas, more earnings */}
      <div className="mt-3 rounded-xl border border-amber-100 bg-parchment-50 px-3 py-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-600">{t("More pujas, more earnings")}</span>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors ${tier.className}`}>{t(tier.label)}</span>
        </div>

        <div className="mt-2 flex items-center gap-3">
          <input
            type="range"
            min={PUJAS_MIN}
            max={PUJAS_MAX}
            value={pujas}
            onChange={(event) => setPujas(Number(event.target.value))}
            aria-label={t("Pujas Per Month")}
            className="earnings-slider"
            style={{ background: `linear-gradient(to right, var(--color-saffron) 0%, var(--color-saffron) ${percent}%, var(--color-parchment-400) ${percent}%, var(--color-parchment-400) 100%)` }}
          />
          <span className="w-20 shrink-0 text-right text-xs text-slate-500">
            <span className="font-serif text-base font-bold text-maroon">{pujas}</span> {t("pujas/mo")}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t("Fee Per Puja")}>
          <span className="text-[11px] text-slate-500">{t("Your fee:")}</span>
          {FEE_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={fee === option}
              onClick={() => setFee(option)}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                fee === option ? "bg-maroon text-white" : "border border-amber-200 bg-white text-slate-700 hover:border-maroon"
              }`}
            >
              {formatRupees(option)}
            </button>
          ))}
        </div>

        <p className="mt-2 text-sm text-slate-600" aria-live="polite">
          ≈ <span className="font-serif text-2xl font-extrabold text-maroon">{formatRupees(animatedMonthly)}</span> {t("/ month")}
        </p>
        <p className="text-[11px] text-slate-400">{t("An estimate from your own fee -- actual earnings depend on bookings.")}</p>
      </div>

      {/* How to join */}
      <ol className="mt-3 flex items-center justify-between gap-1 text-center">
        {STEPS.map((step, index) => (
          <li key={step.label} className="flex flex-1 items-center gap-1">
            <span className="flex flex-1 flex-col items-center">
              <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-maroon to-maroon-deep text-sm text-white shadow-sm">
                {step.icon}
              </span>
              <span className="mt-1 text-[11px] font-semibold leading-tight text-slate-600">{t(step.label)}</span>
            </span>
            {index < STEPS.length - 1 && <span aria-hidden="true" className="mb-4 text-saffron">›</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
