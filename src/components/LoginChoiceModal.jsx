import { useNavigate } from "react-router-dom";

import Modal from "./Modal";
import { t } from "../i18n";
import { HandHeart } from "lucide-react";
import { OmIcon } from "./icons/SacredIcons";

// "Log in as Yajmaan or Pandit Ji?" -- opened by the general Login
// buttons (header, ☰ menu, footer) so the Pandit Ji login (/pandit/login)
// is as easy to find as the yajmaan one. Contextual links (booking
// redirects, "Already registered?") still go straight to their screen.

const CHOICES = [
  {
    id: "yajmaan",
    icon: <HandHeart className="h-6 w-6" />,
    title: "Yajmaan",
    description: "Book pujas, track your bookings, wallet and rewards.",
    loginPath: "/login",
    registerPath: "/register",
    registerLabel: "New here? Register",
  },
  {
    id: "pandit",
    icon: <OmIcon className="text-2xl" />,
    title: "Pandit Ji",
    description: "Manage puja requests, your availability and earnings.",
    loginPath: "/pandit/login",
    registerPath: "/pandit/register",
    registerLabel: "Join as Pandit Ji",
  },
];

export default function LoginChoiceModal({ open, onClose }) {
  const navigate = useNavigate();

  function go(path) {
    onClose();
    navigate(path);
  }

  return (
    <Modal open={open} onClose={onClose} title={t("Log in to MyYajmaan")} size="md">
      <p className="text-sm text-slate-600">{t("How would you like to log in?")}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {CHOICES.map((choice) => (
          <div
            key={choice.id}
            className="group flex flex-col rounded-2xl border-2 border-amber-100 bg-gradient-to-b from-amber-50/70 to-white p-4 transition hover:border-saffron hover:shadow-card-sm"
          >
            <button
              type="button"
              onClick={() => go(choice.loginPath)}
              className="flex flex-1 flex-col items-start text-left focus:outline-none"
            >
              <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-saffron to-sand text-2xl shadow-sm">
                {choice.icon}
              </span>
              <span className="mt-3 font-serif text-lg font-semibold text-maroon">{t("Log in as {role}", { role: t(choice.title) })}</span>
              <span className="mt-1 text-sm text-slate-600">{t(choice.description)}</span>
              <span className="interactive-button mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-maroon px-4 text-sm font-semibold text-white group-hover:opacity-95">
                {t("Continue as {role}", { role: t(choice.title) })} →
              </span>
            </button>
            <button
              type="button"
              onClick={() => go(choice.registerPath)}
              className="mt-2 self-center text-xs font-semibold text-saffron hover:text-maroon"
            >
              {t(choice.registerLabel)}
            </button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
