import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";

import { withAbortGet } from "../api";
import PujaSlider from "../components/PujaSlider";
import AppInfoStats from "../components/AppInfoStats";
import OutsideRatingBadge from "../components/OutsideRatingBadge";
import OutsideReviewAction from "../components/OutsideReviewAction";
import OutsideReviewsSection from "../components/OutsideReviewsSection";
import Loader from "../components/common/Loader";
import StickyActionBar from "../components/common/StickyActionBar";
import Seo from "../components/Seo";
import { getSiteUrl } from "../seo/seoHead";
import { toSnippet } from "../seo/siteConfig";
import { breadcrumbSchema, panditSchema } from "../seo/structuredData";
import NotFound from "../components/common/NotFound";
import { panditPlaceholderImage } from "../constants/visualAssets";
import { optimizedImage } from "../utils/image";
import { t } from "../i18n";
import { BadgeCheck, IdCard, Star } from "lucide-react";
import { OmIcon } from "../components/icons/SacredIcons";

export default function PanditDetailPage() {
  const { id } = useParams();

  const [pandit, setPandit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const actionsRef = useRef(null);
  const pujasRef = useRef(null);
  const location = useLocation();
  // ?review=1 (e.g. a link Pandit Ji shares with their own Yajmaan) opens
  // the "Give feedback" popup straight away.
  const [searchParams] = useSearchParams();
  const openReview = searchParams.get("review") === "1";
  const [reviewsKey, setReviewsKey] = useState(0);

  useEffect(() => {
    const { promise, controller } = withAbortGet(`/pandits/${id}`);

    setLoading(true);
    setNotFound(false);

    promise
      .then((data) => setPandit(data))
      .catch((err) => {
        if (err?.isCanceled || err?.name === "CanceledError") return;
        setNotFound(true);
      })
      .finally(() => setLoading(false));

    return () => {
      try {
        controller.abort();
      } catch (_) {
        /* ignore */
      }
    };
  }, [id]);

  // Home page "Popular Pandit Ji -> Select" lands here to pick a puja.
  const scrollToPujas = Boolean(location.state?.scrollToPujas);
  useEffect(() => {
    if (scrollToPujas && pandit) {
      pujasRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [scrollToPujas, pandit]);

  if (loading) {
    return (
      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <Loader variant="card" count={1} />
      </section>
    );
  }

  if (notFound || !pandit) {
    return (
      <NotFound
        title={t("Pandit not found")}
        message={t("The pandit profile you are looking for does not exist or is no longer available.")}
      />
    );
  }

  const name = pandit.display_name || pandit.name || "Pandit Ji";

  // Booking starts from a puja, so "Select this pandit" scrolls to the
  // pujas this Pandit Ji performs (it used to open the wizard with no
  // puja at all).
  function selectThisPandit() {
    pujasRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const image = pandit.avatar_url || pandit.image || panditPlaceholderImage;
  const languages = pandit.languages_spoken?.length ? pandit.languages_spoken : pandit.languages;
  const specialities = pandit.specialities || [];

  // Search/social tags and structured data for this Pandit Ji's public profile.
  const siteUrl = getSiteUrl();
  const panditPath = `/pandit/${pandit.id}`;
  const experience = Number(pandit.experience_years);
  const about = toSnippet(pandit.about || pandit.bio, 130);
  // A very short bio makes a thin snippet, so it gets a helpful second sentence.
  const seoDescription = about
    ? about.length >= 70
      ? about
      : `${about.replace(/[\s.,;:!?…-]+$/, "")}. Book a puja with ${name} on MyYajmaan.`
    : `${name} is a verified Pandit Ji${pandit.city ? ` serving ${pandit.city}` : ""}${
        experience > 0 ? ` with ${experience} years of experience` : ""
      }. View services and book a puja online on MyYajmaan.`;

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Seo
        title={`${name} – Pandit Ji${pandit.city ? ` in ${pandit.city}` : ""}`}
        description={seoDescription}
        path={panditPath}
        image={image}
        imageAlt={`${name}, Pandit Ji`}
        type="profile"
        jsonLd={[
          panditSchema(siteUrl, pandit, { path: panditPath, image }),
          breadcrumbSchema(siteUrl, [
            { name: "Home", path: "/" },
            { name, path: panditPath },
          ]),
        ]}
      />
      <div className="overflow-hidden rounded-[2rem] border border-amber-100 bg-white shadow-card">
        <div className="grid gap-0 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="bg-gradient-to-br from-maroon via-maroon to-saffron p-6 text-white">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 overflow-hidden rounded-full border border-white/25">
                <img src={optimizedImage("/images/logo-mark.png")} alt={t("MyYajmaan")} className="h-full w-full object-cover" />
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.3em] text-amber-100">
                  {t("Pandit Profile")}
                </p>

                <h1 className="mt-1 font-serif text-2xl font-semibold">
                  {name}
                </h1>
              </div>
            </div>

            <img
              src={optimizedImage(image)}
              alt={name}
              className="mt-6 h-72 w-full rounded-[1.5rem] object-cover object-center shadow-lg"
              onError={(event) => {
                event.currentTarget.onerror = null;
                event.currentTarget.src = panditPlaceholderImage;
              }}
            />
          </div>

          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-saffron">
                  {pandit.rating_avg ? t("{rating_avg} ★ rated", { rating_avg: pandit.rating_avg }) : t("New on MyYajmaan")}
                </p>
                <OutsideRatingBadge pandit={pandit} className="mt-1" />

                {pandit.city && (
                  <p className="text-sm text-slate-500">{pandit.city}</p>
                )}
              </div>

              {pandit.starting_price ? (
                <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 px-4 py-2 text-right ring-1 ring-amber-200/70">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{t("Starts from")}</p>
                  <p className="font-serif text-xl font-bold text-maroon">₹{pandit.starting_price}</p>
                </div>
              ) : null}
            </div>

            {/* Quick-glance trust strip -- no personal contact/address
                is ever shown here, only what admin has verified. */}
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { icon: <BadgeCheck className="h-5 w-5 text-emerald-600" />, label: "Admin Verified" },
                { icon: <IdCard className="h-5 w-5 text-sky-700" />, label: pandit.aadhar_verification_status === "verified" ? "Aadhaar Checked" : "Identity On File" },
                { icon: <OmIcon className="text-lg text-saffron" />, label: pandit.experience_years ? `${pandit.experience_years}+ yrs Exp.` : "Vedic Rituals" },
                { icon: <Star className="h-5 w-5 fill-amber-400 text-amber-500" />, label: pandit.rating_avg ? `${pandit.rating_avg} Rating` : "New Pandit Ji" },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-amber-100 bg-cream/60 px-2 py-2.5 text-center">
                  <p className="flex h-5 items-center justify-center leading-none">{item.icon}</p>
                  <p className="mt-1 text-xs font-semibold text-slate-600">{t(item.label)}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {languages?.length > 0 && (
                <div className="rounded-2xl bg-cream p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                    {t("Languages")}
                  </p>

                  <p className="mt-2 font-medium text-slate-800">
                    {languages.join(" • ")}
                  </p>
                </div>
              )}

              <div className="rounded-2xl bg-cream p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                  {t("Experience")}
                </p>

                <p className="mt-2 font-medium text-slate-800">
                  {pandit.experience_years ? `${pandit.experience_years} years` : "-"}
                </p>
              </div>

              {specialities.length > 0 && (
                <div className="rounded-2xl bg-cream p-4 sm:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                    {t("Specialities")}
                  </p>

                  <p className="mt-2 font-medium text-slate-800">
                    {specialities.join(" • ")}
                  </p>
                </div>
              )}

              {pandit.about || pandit.bio ? (
                <div className="rounded-2xl bg-cream p-4 sm:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                    {t("About")}
                  </p>

                  <p className="mt-2 font-medium text-slate-800">
                    {pandit.about || pandit.bio}
                  </p>
                </div>
              ) : null}
            </div>

            <div ref={actionsRef} className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                aria-label={t("Select {name} for your puja booking", { name: name })}
                onClick={selectThisPandit}
                className="min-h-[44px] rounded-full bg-maroon px-5 py-2.5 font-semibold text-white shadow-sm"
              >
                {t("Select this pandit")}
              </button>

              <OutsideReviewAction
                pandit={pandit}
                autoOpen={openReview}
                onSubmitted={(result) => result?.status === "approved" && setReviewsKey((key) => key + 1)}
              />

              <Link
                to="/"
                title={t("Back to Home")}
                className="rounded-full border border-amber-200 bg-white px-5 py-2.5 font-semibold text-slate-700"
              >
                {t("Back to Home")}
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div ref={pujasRef} className="mt-8 scroll-mt-24">
        <PujaSlider
          title={t("Pujas by {name}", { name: name })}
          fetchUrl={`/pandits/${id}/pujas`}
          emptyMessage={t("This Pandit Ji hasn't been assigned any pujas yet.")}
          selectedPandit={pandit}
          limit={8}
        />
      </div>

      <OutsideReviewsSection panditId={pandit.id} refreshKey={reviewsKey} />

      <AppInfoStats />

      <StickyActionBar targetRef={actionsRef}>
        <p className="min-w-0 truncate text-sm font-semibold text-maroon">{name}</p>
        <button
          type="button"
          aria-label={t("Select {name} for your puja booking", { name: name })}
          onClick={selectThisPandit}
          className="min-h-[44px] shrink-0 rounded-full bg-maroon px-5 text-sm font-semibold text-white"
        >
          {t("Select this pandit")}
        </button>
      </StickyActionBar>
    </section>
  );
}
