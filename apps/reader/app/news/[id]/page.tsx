import { RecentPage } from "@/components/recent-pages";
import { ExternalLink, Info, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NewsItemFeedbackActions } from "@/components/news-item-feedback-actions";
import { NewsItemActions } from "@/components/news-item-actions";
import { NewsNoteAction } from "@/components/news-note-action";
import { NewsPreviewCard } from "@/components/news-preview-card";
import { SelectableNoteRegion } from "@/components/selectable-note-region";
import { requireCurrentReader } from "@/lib/auth";
import { getReaderNewsItem } from "@/lib/news";
import { formatScoreComponentLabel } from "@/lib/news-display";
import { normalizeNewsListHref } from "@/lib/news-navigation";
import { priorityLabel } from "@/lib/reader-feed-ranking";
import { localeTag, localize, type ReaderLocale } from "@/lib/reader-locale";
import { getReaderLocale } from "@/lib/reader-locale-server";
import { DEFAULT_EVIDENCE_DETAILS, evidenceStatusDescription, evidenceStatusLabel } from "@/lib/evidence";

export const dynamic = "force-dynamic";
const DISPLAY_TIME_ZONE = "Europe/Warsaw";

type NewsDetailPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams?: Promise<{
    from?: string | string[];
  }>;
};

function formatDate(value: string | null, locale: ReaderLocale) {
  if (!value) {
    return localize(locale, "Brak daty publikacji", "No publication date");
  }

  return new Intl.DateTimeFormat(localeTag(locale), {
    dateStyle: "medium",
    timeStyle: value.includes("T") ? "short" : undefined,
    timeZone: DISPLAY_TIME_ZONE,
  }).format(new Date(value));
}

function formatScoreValue(value: unknown, locale: ReaderLocale) {
  return typeof value === "number" && Number.isFinite(value)
    ? new Intl.NumberFormat(localeTag(locale), { maximumFractionDigits: 1 }).format(value)
    : String(value);
}

function localizedPriority(score: number, locale: ReaderLocale) {
  const label = priorityLabel(score);
  if (label === "Critical") return localize(locale, "Krytyczne", "Critical");
  if (label === "Important") return localize(locale, "Ważne", "Important");
  if (label === "Useful") return localize(locale, "Przydatne", "Useful");
  return localize(locale, "Tło", "Background");
}

export default async function NewsDetailPage({ params, searchParams }: NewsDetailPageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const returnHref = normalizeNewsListHref(Array.isArray(query?.from) ? query.from[0] : query?.from);
  const user = await requireCurrentReader();
  const [locale, item] = await Promise.all([getReaderLocale(), getReaderNewsItem(id, user.id)]);

  if (!item) {
    notFound();
  }

  const isRead = Boolean(item.readAt);
  const isSaved = Boolean(item.savedAt);
  const scoreComponents = Object.entries(item.scoreComponents);
  const evidence = item.evidence ?? DEFAULT_EVIDENCE_DETAILS;
  const evidenceLabel = evidenceStatusLabel(evidence.status);
  const evidenceDescription = evidenceStatusDescription(evidence.status);
  const independentSourcesLabel = evidence.independentSourceCount === 1
    ? localize(locale, "niezależne źródło", "independent source")
    : localize(locale, "niezależnych źródeł", "independent sources");

  return (
    <RecentPage>
    <main className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4 overflow-x-clip px-4 py-5 sm:px-6 sm:py-7">
      <PageHeader
        backHref={returnHref}
        title={localize(locale, "Dodatkowe informacje", "Additional information")}
        description={localize(locale, "Uzasadnienie wyboru, notatki i zapisane informacje o newsie.", "Selection rationale, notes, and saved story information.")}
      />

      <section
        className="-mx-4 flex flex-wrap items-center gap-2 border-y bg-card/70 p-3 md:mx-0 md:rounded-xl md:border md:p-2 md:shadow-sm"
        aria-label={localize(locale, "Akcje wiadomości", "Story actions")}
      >
        <NewsNoteAction
          buttonSize="sm"
          itemId={item.id}
          initialCount={item.noteCount}
          showLabel
        />
        <NewsItemActions
          buttonSize="sm"
          itemId={item.id}
          isRead={isRead}
          isSaved={isSaved}
          showLabels
        />
        <span className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
        <NewsItemFeedbackActions
          buttonSize="sm"
          itemId={item.id}
          feedback={item.feedback}
          feedbackReason={item.feedbackReason}
          showLabels
        />
      </section>

      <Card className="-mx-4 min-w-0 overflow-x-clip rounded-none border-y border-border/70 bg-card/80 shadow-none ring-0 md:mx-0 md:rounded-xl md:shadow-sm md:ring-1">
        <CardHeader className="min-w-0">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1.5 overflow-hidden text-xs text-muted-foreground">
            <Badge variant="secondary" className="max-w-full whitespace-normal break-words bg-accent text-accent-foreground [overflow-wrap:anywhere]">
              {item.category}
            </Badge>
            <span className="min-w-0 max-w-full break-words [overflow-wrap:anywhere]">{item.source}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDate(item.publishedAt, locale)}</span>
            <Badge variant="outline">{localizedPriority(item.editorialScore, locale)}</Badge>
            {item.sourceCount > 1 ? <Badge variant="outline">{item.sourceCount} {localize(locale, "źródeł", "sources")}</Badge> : null}
            <Badge variant={evidence.status === "limited" ? "outline" : "secondary"} className={evidence.status === "limited" ? "border-amber-500/40 text-amber-700 dark:text-amber-300" : ""}>
              <ShieldCheck aria-hidden="true" /> {localize(locale, evidenceLabel[0], evidenceLabel[1])}
            </Badge>
          </div>

          <CardTitle className="min-w-0 max-w-full break-words text-xl leading-tight [overflow-wrap:anywhere] sm:text-2xl">
            <a className="hover:text-primary hover:underline" href={item.sourceUrl} target="_blank" rel="noreferrer">
              {item.title}
            </a>
          </CardTitle>
          <a
            className={buttonVariants({
              variant: "outline",
              size: "default",
              className: "mt-1 h-9 w-fit max-w-full justify-start border-primary/25 bg-primary/[0.04] px-3 text-primary shadow-none hover:border-primary/45 hover:bg-primary/[0.08]",
            })}
            href={item.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            <span className="truncate">{localize(locale, `Czytaj w ${item.source}`, `Read on ${item.source}`)}</span>
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-5">
          <section className="grid gap-1.5 rounded-lg border bg-muted/20 p-3 text-sm leading-6" aria-label={localize(locale, "Jak potwierdzono materiał", "How the material was confirmed")}>
            <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-primary" aria-hidden="true" />{localize(locale, "Jak to potwierdzono", "How this was confirmed")}</p>
            <p className="text-muted-foreground">{localize(locale, evidenceDescription[0], evidenceDescription[1])}</p>
            <p className="text-xs text-muted-foreground">{evidence.independentSourceCount} {independentSourcesLabel} · {evidence.fullTextSourceCount} {localize(locale, "z pełną treścią", "with full text")}</p>
          </section>
          <SelectableNoteRegion articleId={item.cachedArticle?.articleId} newsItemId={item.id}>
            <NewsPreviewCard preview={item.preview} summary={item.summary} />
            {!item.preview && (item.whyInteresting || item.recommendedAction) ? (
              <details className="rounded-lg border bg-muted/20">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <Info aria-hidden="true" className="size-4 text-primary" />
                  {localize(locale, "Dlaczego ten news?", "Why this story?")}
                </summary>
                <section className="grid min-w-0 gap-2 break-words border-t px-3 py-3 text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
                  {item.whyInteresting ? <p>{item.whyInteresting}</p> : null}
                  {item.recommendedAction ? <p>{item.recommendedAction}</p> : null}
                </section>
              </details>
            ) : null}
            {item.cachedArticle ? (
              <section className="grid min-w-0 gap-4 border-t border-border pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">{localize(locale, "Treść artykułu", "Article content")}</h2>
                  <span className="text-xs text-muted-foreground">
                    {item.cachedArticle.wordCount.toLocaleString(localeTag(locale))} {localize(locale, "słów", "words")}
                    {item.cachedArticle.source !== item.source ? ` · ${item.cachedArticle.source}` : ""}
                  </span>
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  {localize(locale, "Kopia została zapisana, gdy artykuł był publicznie dostępny. Źródło mogło od tego czasu się zmienić.", "This copy was saved while the article was publicly available. The source may have changed since then.")}
                </p>
                <div className="grid min-w-0 max-w-full gap-4 break-words text-[0.98rem] leading-7 text-foreground/90 [overflow-wrap:anywhere]">
                  {item.cachedArticle.text.split(/\n{2,}/).map((paragraph, index) => (
                    <p key={`${index}-${paragraph.slice(0, 32)}`}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ) : (
              <section className="rounded-md border border-border bg-muted/30 p-3 text-sm leading-6 text-muted-foreground">
                {localize(locale, "Pełna treść nie była dostępna podczas pobierania. Źródło może wymagać konta albo subskrypcji.", "The full text was not available when the story was fetched. The source may require an account or subscription.")}
              </section>
            )}
          </SelectableNoteRegion>
          {scoreComponents.length ? (
            <details className="rounded-lg border bg-muted/20">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <SlidersHorizontal aria-hidden="true" className="size-4 text-primary" />
                {localize(locale, "Szczegóły oceny", "Scoring details")}
              </summary>
              <div className="flex flex-wrap gap-2 border-t p-3">
                {scoreComponents.map(([key, value]) => (
                  <Badge key={key} variant="outline">
                    {formatScoreComponentLabel(key)}: {formatScoreValue(value, locale)}
                  </Badge>
                ))}
              </div>
            </details>
          ) : null}

          {item.sourceVariants.length > 1 ? (
            <section className="grid gap-2">
              <h2 className="text-sm font-semibold">{localize(locale, "Źródła tego newsa", "Sources for this story")}</h2>
              <div className="grid gap-2">
                {item.sourceVariants.map((source) => (
                  <a key={source.articleId} className="flex min-w-0 items-center justify-between gap-3 overflow-hidden rounded-md border p-2 text-sm hover:bg-muted/40" href={source.url} target="_blank" rel="noreferrer">
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">{source.name}</span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                      {formatDate(source.publishedAt, locale)}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </span>
                  </a>
                ))}
              </div>
            </section>
          ) : null}

          {item.updateHistory.length ? (
            <section className="grid gap-2">
              <h2 className="text-sm font-semibold">{localize(locale, "Historia newsa", "Story history")}</h2>
              <ol className="grid gap-2">
                {item.updateHistory.map((update) => (
                  <li key={update.digestRunId} className="border-l-2 border-primary/30 pl-3 text-sm">
                    <p className="font-medium">{update.changedFields.includes("new") ? localize(locale, "Pierwszy wybór", "First selected") : localize(locale, "Aktualizacja", "Update")}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(update.createdAt, locale)} · {update.changedFields.includes("new") ? localize(locale, "nowy", "new") : update.changedFields.join(", ") || localize(locale, "bez istotnych zmian", "no significant changes")}</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

        </CardContent>
      </Card>
    </main>
    </RecentPage>
  );
}
