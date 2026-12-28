import { RecentPage } from "@/components/recent-pages";
import Link from "next/link";
import { renderSettings } from "@/lib/digest-settings";
import { z } from "zod";
import { Today } from "@/components/today";
import { startToday } from "@/lib/today";
import { getWarsawDate } from "@/lib/date-utils";
import { RotateCcw } from "lucide-react";

import { AppNavbar } from "@/components/app-navbar";
import { Button } from "@/components/ui/button";
import { DigestRunPanel } from "@/components/digest-run-panel";
import { DigestBriefCard } from "@/components/digest-brief";
import { retryAiDigestBrief, retryDigestRun } from "@/lib/actions";
import { requireCurrentReader } from "@/lib/auth";
import { getDigestRunStatus } from "@/lib/digest-runs";
import { fallbackDigestBriefFromNews, getLatestDigestBrief, streamBrief } from "@/lib/digest-brief";
import { getReaderFeedPage } from "@/lib/reader-feed";
import { localeTag, localize } from "@/lib/reader-locale";
import { getReaderLocale } from "@/lib/reader-locale-server";
import { createSupabaseServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

async function signOut() {
  "use server";

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ day?: string; edition?: string }> }) {
  const user = await requireCurrentReader();
  const preview = process.env.READER_TODAY_PREVIEW_EMAILS?.split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (process.env.READER_TODAY === "off" || (preview?.length && !preview.includes(user.email?.toLowerCase() ?? "")))
    return legacyHome(user);
  const version = z.uuid().safeParse((await searchParams).edition).data;
  const day = z.iso.date().safeParse((await searchParams).day).data;
  const settings = renderSettings(user.id);
  const { edition, page: pageRead } = startToday(user.id, { date: day, version }, settings);
  const [page, locale, digestRun, stream] = await Promise.all([
    pageRead,
    getReaderLocale(),
    getDigestRunStatus(),
    settings.then(({ streamBrief: preference }) => {
      if (!(preference ?? (process.env.READER_STREAM_BRIEF === "1"))) return undefined;
      // Keep the content promise nested so the list never awaits the summary.
      return { result: edition.then(selected => selected && streamBrief(user.id, selected)).catch(() => "error" as const) };
    }),
  ]);
  const retry =
    digestRun?.status === "failed"
      ? retryDigestRun
      : digestRun?.status === "succeeded" &&
          ["fallback", "failed", "skipped"].includes(digestRun.briefJob?.status ?? "")
        ? retryAiDigestBrief
        : null;
  const panel = {
    initialRun: digestRun,
    retrySlot:
      retry && digestRun ? (
        <form action={retry.bind(null, digestRun.id)}>
          <Button type="submit">
            <RotateCcw />
            {retry === retryAiDigestBrief
              ? localize(locale, "Ponów AI", "Retry AI")
              : localize(locale, "Ponów etap", "Retry stage")}
          </Button>
        </form>
      ) : null,
  };
  return (
    <RecentPage header={<AppNavbar hideMobileBrand={!!page} email={user.email || "Reader"} signOut={signOut} />}>
      <main id="page-top" className="mx-auto w-full max-w-3xl px-4 pb-24 md:px-6 md:pt-5">
        {page ? (
          <Today key={user.id + locale + (day ?? "")} stream={stream?.result} initial={page} today={getWarsawDate()} panel={panel} />
        ) : (
          <>
            <DigestRunPanel
              key={digestRun?.id + ":" + digestRun?.status}
              {...panel}
              heading={<h1 className="text-xl font-semibold">{day || localize(locale, "Dzisiaj", "Today")}</h1>}
            />
            <p className="py-10">
              {localize(locale, "Brak wydarzeń.", "No stories yet.")}
              {day && (
                <Link className="ml-2 underline" href="/">
                  {localize(locale, "Dzisiaj", "Today")}
                </Link>
              )}
            </p>
          </>
        )}
      </main>
    </RecentPage>
  );
}

async function legacyHome(user:Awaited<ReturnType<typeof requireCurrentReader>>) {
  const [digestRun, storedBrief, feedPage, locale] = await Promise.all([
    getDigestRunStatus(),
    getLatestDigestBrief(user.id),
    getReaderFeedPage(user.id, {
      feed: "all",
      period: "latest",
      sort: "for-you",
      view: "all",
    }, renderSettings(user.id)),
    getReaderLocale(),
  ]);
  const allInitialItems = Object.values(feedPage.grouped).flat();
  const brief = storedBrief?.brief.locale === locale ? storedBrief.brief : fallbackDigestBriefFromNews(allInitialItems, locale);
  const interactionsByNewsItemId = storedBrief?.interactionsByNewsItemId ?? Object.fromEntries(
    allInitialItems.map((item) => [item.id, {
      feedback: item.feedback,
      feedbackReason: item.feedbackReason,
      noteCount: item.noteCount,
    }]),
  );
  const digestDateLabel = brief
    ? new Intl.DateTimeFormat(localeTag(locale), {
        day: "numeric",
        month: "long",
        timeZone: "Europe/Warsaw",
        year: "numeric",
      }).format(new Date(`${brief.digestDate}T12:00:00Z`))
    : localize(locale, "Dzisiaj", "Today");

  return (
    <RecentPage header={<AppNavbar email={user.email || "Reader"} mobileContext={digestDateLabel} signOut={signOut} />}>
      <main
        id="page-top"
        className="mx-auto flex w-full max-w-4xl scroll-mt-20 flex-col gap-0 px-4 md:gap-4 md:px-6 md:py-6"
      >
        <DigestRunPanel
          key={`${digestRun?.id}:${digestRun?.status}:${digestRun?.briefJob?.status}`}
          initialRun={digestRun}
          storyCount={feedPage.totalCount}
          retrySlot={
            digestRun?.status === "failed" ? (
              <form action={retryDigestRun.bind(null, digestRun.id)}>
                <Button type="submit" size="lg" title={localize(locale, "Ponów nieudany etap", "Retry failed stage")}>
                  <RotateCcw aria-hidden="true" />
                  {localize(locale, "Ponów etap", "Retry stage")}
                </Button>
              </form>
            ) : digestRun?.status === "succeeded" && ["fallback", "skipped", "failed"].includes(digestRun.briefJob?.status || "") ? (
              <form action={retryAiDigestBrief.bind(null, digestRun.id)}>
                <Button type="submit" size="lg" title={localize(locale, "Ponów tylko podsumowanie AI", "Retry only the AI briefing")}>
                  <RotateCcw aria-hidden="true" />
                  {localize(locale, "Ponów AI", "Retry AI")}
                </Button>
              </form>
            ) : null
          }
        />
        {brief ? <DigestBriefCard brief={brief} canRetryAi={digestRun?.id === brief.digestRunId && digestRun?.status === "succeeded" && ["fallback", "skipped", "failed"].includes(digestRun.briefJob?.status || "")} interactionsByNewsItemId={interactionsByNewsItemId} /> : null}
      </main>
    </RecentPage>
  );
}
