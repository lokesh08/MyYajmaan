import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { clearBookingDraft } from "../utils/bookingFlowStorage";
import { formatRoleLabel } from "../utils/roleLabels";
import { getLoginPathForRole } from "../utils/roleRoutes";
import NotificationBell from "./notifications/NotificationBell";
import AccountMenu from "./AccountMenu";
import LoginChoiceModal from "./LoginChoiceModal";
import { useAuth } from "../context/AuthContext";
import { ADMIN_BASE_PATH, ADMIN_DASHBOARD_PATH } from "../constants/adminRoutes";
import Footer from "./Footer";
import MobileNav from "./MobileNav";
import { optimizedImage } from "../utils/image";
import { t } from "../i18n";
import LanguageToggle from "../i18n/LanguageToggle";

const commonLinks = [
  { label: "Home", to: "/" },
  { label: "Book Puja", to: "/book" },
  { label: "Find Pandit Ji", to: "/pandits" },
  { label: "Contact Us", to: "/contact-us" },
];

export default function Layout({ children }) {
  const navigate = useNavigate();
  const location = useLocation();

  const {
    isAuthenticated,
    role,
    userName,
    logout,
  } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // General Login buttons ask "Yajmaan or Pandit Ji?" first. They stay
  // real /login links (new tab / middle-click still work); a plain
  // click opens the choice instead.
  const [loginChoiceOpen, setLoginChoiceOpen] = useState(false);
  const openLoginChoice = useCallback((event) => {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    event?.preventDefault();
    setMenuOpen(false);
    setLoginChoiceOpen(true);
  }, []);

  // Any navigation (a menu link, the browser's Back button) closes it.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // The admin portal renders its own sidebar/topbar chrome.
  if (location.pathname.startsWith(ADMIN_BASE_PATH)) {
    return children;
  }

  // `shortLabel` is for the desktop bar (the role is in the account menu
  // there); the ☰ menu and account menu use the full label.
  const dashboardLink =
    role === "admin"
      ? { label: "Admin Dashboard", shortLabel: "Dashboard", to: ADMIN_DASHBOARD_PATH }
      : role === "pandit"
        ? { label: "Pandit Dashboard", shortLabel: "Dashboard", to: "/pandit" }
        : { label: "Yajmaan Dashboard", shortLabel: "Dashboard", to: "/dashboard" };

  const links = isAuthenticated ? [...commonLinks, dashboardLink] : commonLinks;

  async function handleLogout() {
    const destination = getLoginPathForRole(role);
    setMenuOpen(false);
    await logout();
    navigate(destination);
  }

  function handleNavLinkClick(item) {
    if (item.to === "/book") {
      clearBookingDraft();
    }
    setMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-maroon focus:shadow-card"
      >
        {t("Skip to main content")}
      </a>
      <header className="relative overflow-hidden bg-gradient-to-r from-maroon-night via-maroon-dark to-maroon-night shadow-panel-dark">
        {/* ambient golden light, like diya glow either side of a temple arch */}
        <div className="pointer-events-none absolute -left-10 -top-24 h-56 w-56 rounded-full bg-saffron/25 blur-3xl" />
        <div className="pointer-events-none absolute -right-10 -top-24 h-56 w-56 rounded-full bg-saffron/25 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 bg-glow-gold" />

        {/* thin shimmering hairline along the very top edge */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />

        <div className="relative mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link to="/" title={t("MyYajmaan home")} className="flex shrink-0 items-center gap-3">
            <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
              <div className="pointer-events-none absolute inset-0 animate-[spin_16s_linear_infinite] rounded-full border border-dashed border-amber-200/40" />
              <div className="pointer-events-none absolute -inset-1.5 animate-[spin_26s_linear_infinite_reverse] rounded-full border border-amber-200/20" />

              <div className="h-11 w-11 overflow-hidden rounded-full shadow-glow-gold">
                <img src={optimizedImage("/images/logo-mark.png")} alt={t("MyYajmaan")} className="h-full w-full object-cover" />
              </div>
            </div>

            <div>
              <p className="whitespace-nowrap font-serif text-xl font-semibold text-amber-50">
                {t("MyYajmaan")}
              </p>

              {/* Tagline only where there's room; it's what wrapped first. */}
              <p className="hidden whitespace-nowrap text-sm text-amber-200/70 sm:block lg:hidden xl:block">
                {t("Divine puja booking")}
              </p>
            </div>
          </Link>

          {/* Full bar from lg (1024px); below that the ☰ menu -- five links
              plus the account controls don't fit a tablet width. */}
          <nav className="hidden min-w-0 items-center gap-1 lg:flex xl:gap-2">
            {links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                title={item.label}
                onClick={() => {
                  if (item.to === "/book") {
                    clearBookingDraft();
                  }
                }}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium transition xl:px-4 ${
                    isActive
                      ? "bg-gradient-to-r from-saffron to-sand font-semibold text-maroon shadow-sm"
                      : "text-amber-50/80 hover:bg-white/10 hover:text-white"
                  }`
                }
              >
                {t(item.shortLabel || item.label)}
              </NavLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 xl:gap-3">
            {/* EN | हिं -- on phones it is in the ☰ menu instead (no room here). */}
            <LanguageToggle tone="dark" className="hidden sm:inline-flex" />
            {!isAuthenticated ? (
              <>
                <Link
                  to="/login"
                  title={t("Login to your account")}
                  onClick={openLoginChoice}
                  className="interactive-button hidden whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium text-amber-50 hover:bg-white/10 lg:inline-block"
                >
                  {t("Login")}
                </Link>

                <Link
                  to="/register"
                  title={t("Create a new account")}
                  className="interactive-button hidden whitespace-nowrap rounded-full bg-gradient-to-r from-saffron to-sand px-4 py-2 text-sm font-semibold text-maroon shadow-glow-gold-sm hover:shadow-glow-gold-md lg:inline-block"
                >
                  {t("Register")}
                </Link>
              </>
            ) : (
              <div className="flex items-center gap-2 xl:gap-3">
                <NotificationBell theme="dark" inboxPath={role === "pandit" ? "/pandit/messages" : "/dashboard/messages"} />

                {/* Name, role, Dashboard and Logout in one compact menu.
                    On phones/tablets these live in the ☰ menu instead. */}
                <div className="hidden lg:block">
                  <AccountMenu
                    userName={userName}
                    roleLabel={t(formatRoleLabel(role))}
                    dashboard={dashboardLink}
                    onLogout={handleLogout}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={t("Open menu")}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-200/40 text-amber-50 hover:bg-white/10 lg:hidden"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </div>
        </div>

        {/* beaded gold border, like a string of temple bells along the base */}
        <div
          className="pointer-events-none h-2 opacity-80"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--color-sand) 0 2px, transparent 2.6px)",
            backgroundSize: "16px 16px",
            backgroundPosition: "center",
          }}
        />
      </header>

      <MobileNav
        open={menuOpen}
        onClose={closeMenu}
        links={links}
        isAuthenticated={isAuthenticated}
        userName={userName}
        role={role}
        onLinkClick={handleNavLinkClick}
        onLogout={handleLogout}
        onLogin={openLoginChoice}
      />

      <LoginChoiceModal open={loginChoiceOpen} onClose={() => setLoginChoiceOpen(false)} />

      <main id="main-content" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <Footer onLogin={openLoginChoice} />
    </div>
  );
}