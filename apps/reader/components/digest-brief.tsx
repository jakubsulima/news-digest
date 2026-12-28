"use client";

import { articleKey } from "@/lib/story-url";
import { Info, ChevronDown, ArrowRight, Clock3, Ellipsis, ExternalLink, ListTree, Newspaper, ShieldCheck } from "lucide-react";
import { Dialog } from "@base-ui/react/dialog";
import { noteSources, watchDraft, watchSignal } from "@/lib/watch-signal";
import { ReadingNavigation } from "./reading-navigation";
import { briefExcerpt, readingIntro, readingSections, type MobileLead } from "@/lib/story-text";
import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { retryAiDigestBrief } from "@/lib/actions";

import { NewsItemFeedbackActions } from "@/components/news-item-feedback-actions";
import { NewsNoteAction } from "@/components/news-note-action";
import { useLocalize, useReaderLocale } from "@/components/reader-locale-provider";
import { buttonVariants, compactAction } from "@/components/ui/button";
import type { DigestBrief, DigestBriefReference, DigestBriefSupport } from "@/lib/digest-brief";
import type { NewsItemInteractions } from "@/lib/news";
import { localize, type ReaderLocale } from "@/lib/reader-locale";
import { evidenceStatusDescription, evidenceStatusLabel } from "@/lib/evidence";

type DigestBriefProps = {
  brief: DigestBrief;
  canRetryAi?: boolean;
  interactionsByNewsItemId: Record<string, NewsItemInteractions>;
};

type Interactions = Record<string, NewsItemInteractions & { busy?: boolean }>;
const SourceActionsContext = createContext<{ values: Interactions; update: (id: string, patch: Partial<Interactions[string]>) => void }>({ values: {}, update: () => {} });

function SourceActions({ itemId, source }: { itemId: string; source?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { values, update } = useContext(SourceActionsContext);
  const value = values[itemId];
  const l = useLocalize();
  if (!value) return null;

  const actions = (
    <div role="group" className="flex max-w-full flex-wrap gap-1" aria-label={l("Akcje źródła", "Source actions")}>
      <NewsNoteAction
        itemId={itemId}
        count={value.noteCount}
        onCreated={() => update(itemId, { noteCount: value.noteCount + 1 })}
        buttonClassName="size-11"
      />
      <NewsItemFeedbackActions
        itemId={itemId}
        feedback={value.feedback}
        feedbackReason={value.feedbackReason}
        busy={value.busy}
        onPendingChange={(busy) => update(itemId, { busy })}
        onFeedbackChange={(feedback, feedbackReason) => update(itemId, { feedback, feedbackReason })}
        buttonClassName="size-11 aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary"
      />
    </div>
  );
  if (!source) return actions;
  return (
    <div
      className="flex max-w-full flex-wrap items-center gap-1"
      onKeyDown={event => {
        if (event.key === "Escape" && open && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={l("Akcje źródła", "Source actions") + " · " + source}
        aria-expanded={open}
        className="grid size-[44px] place-items-center rounded-full hover:bg-muted aria-expanded:bg-muted md:hidden"
        onClick={() => setOpen(!open)}
      >
        <Ellipsis aria-hidden="true" size={18} />
      </button>
      <div className={open ? "max-w-full" : "hidden max-w-full md:block"}>{actions}</div>
    </div>
  );
}

function SourceActionsProvider({
  initial,
  children,
}: {
  initial: Interactions | Promise<Interactions>;
  children: ReactNode;
}) {
  const [loaded, setLoaded] = useState<Interactions>(() =>
    typeof initial.then === "function" ? {} : (initial as Interactions),
  );
  const [edits, setEdits] = useState<Record<string, Partial<Interactions[string]>>>({});
  useEffect(() => {
    let current = true;
    void Promise.resolve(initial).then((values) => {
      if (current) setLoaded(values);
    });
    return () => {
      current = false;
    };
  }, [initial]);

  // A later snapshot may update other fields, but local feedback and notes win.
  const values = Object.fromEntries(Object.entries(loaded).map(([id, value]) => [id, { ...value, ...edits[id] }]));
  return (
    <SourceActionsContext.Provider
      value={{
        values,
        update: (id, patch) => setEdits((previous) => ({ ...previous, [id]: { ...previous[id], ...patch } })),
      }}
    >
      {children}
    </SourceActionsContext.Provider>
  );
}

const TECHNICAL_REASON_COPY: Record<string, readonly [string, string]> = {
  "build opportunity": ["Może tworzyć konkretną okazję produktową, integracyjną albo automatyzacyjną.", "It may create a concrete product, integration, or automation opportunity."],
  "competitive intelligence": ["Pomaga ocenić pozycjonowanie, dystrybucję i ruchy konkurencji.", "It helps assess competitors' positioning, distribution, and moves."],
  "geopolitical risk": ["Może wpłynąć na łańcuchy dostaw, energię, sankcje albo bezpieczeństwo.", "It may affect supply chains, energy, sanctions, or security."],
  "infrastructure outage": ["Dotyczy odporności infrastruktury i ryzyka przerw w działaniu usług.", "It concerns infrastructure resilience and the risk of service disruption."],
  "investment signal": ["Może być istotnym sygnałem dla przepływu kapitału i nastrojów rynkowych.", "It may be a meaningful signal for capital flows and market sentiment."],
  "market risk": ["Może wpłynąć na wyceny, budżety firm i decyzje klientów.", "It may affect valuations, company budgets, and customer decisions."],
  "product trend": ["Wskazuje trend, który warto uwzględnić w planach produktowych i technologicznych.", "It highlights a trend worth considering in product and technology plans."],
  "regulatory risk": ["Może zmienić zasady dostępu do rynku, danych, technologii albo zgodności.", "It may change the rules for market, data, technology, or compliance access."],
  "security risk": ["Pokazuje realne ryzyko bezpieczeństwa, które warto szybko ocenić.", "It signals a concrete security risk worth assessing quickly."],
};

function readerFriendlyWhy(value: string, locale: ReaderLocale) {
  const technicalReason = value.match(/^Selected as ([^:.;]+)/i)?.[1]?.toLowerCase();
  const copy = technicalReason ? TECHNICAL_REASON_COPY[technicalReason] : null;
  return copy ? localize(locale, copy[0], copy[1]) : technicalReason ? localize(locale, "To ważny sygnał, który może wymagać dalszej analizy.", "This is an important signal that may need further analysis.") : value;
}

function BriefHighlights({ highlights }: { highlights: DigestBrief["highlights"] }) {
  const locale = useReaderLocale();
  const l = useLocalize();

  return (
    <ol className="divide-y divide-border" aria-label={l("Najważniejsze newsy", "Top stories")}>
      {highlights.slice(0, 3).map((highlight) => (
        <li key={highlight.newsItemId}>
          <a
            href={highlight.sourceUrl ?? `/news/${highlight.newsItemId}?from=%2F`}
            target={highlight.sourceUrl ? "_blank" : undefined}
            rel={highlight.sourceUrl ? "noreferrer" : undefined}
            className="group grid grid-cols-[1fr_auto] content-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-muted/30 focus-visible:bg-muted/45 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/40 md:px-5 md:py-4"
          >
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold md:mb-2">
                <span className="text-primary">{highlight.source}</span>
                <span className="text-muted-foreground" aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400">{l("Ważne", "Important")}</span>
              </div>
              <h3 className="line-clamp-2 min-w-0 max-w-full break-words text-base font-semibold leading-5 text-foreground transition-colors [overflow-wrap:anywhere] group-hover:text-primary sm:text-lg sm:leading-6">
                {highlight.title}
              </h3>
              <p className="mt-1.5 line-clamp-1 min-w-0 max-w-full break-words text-[0.82rem] leading-4 text-muted-foreground [overflow-wrap:anywhere] md:mt-2 md:line-clamp-2 md:text-sm md:leading-5">
                <span className="font-semibold text-foreground/75">{l("Dlaczego ważne: ", "Why it matters: ")}</span>
                {readerFriendlyWhy(highlight.whyItMatters, locale)}
              </p>
              <span className="mt-2 inline-flex items-center gap-2 text-xs text-muted-foreground md:mt-3">
                <Newspaper className="size-4" strokeWidth={1.9} aria-hidden="true" />
                {highlight.source}
              </span>
            </div>
            <ExternalLink className="self-center size-5 text-primary transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ol>
  );
}

export function DigestBriefCard({ brief, canRetryAi = false, interactionsByNewsItemId }: DigestBriefProps) {
  const l = useLocalize();
  const summaryNewsItemIds = new Set(brief.summaryReferences.map((reference) => reference.newsItemId));
  const additionalHighlights = brief.highlights.filter((highlight) => !summaryNewsItemIds.has(highlight.newsItemId));

  return (
    <SourceActionsProvider key={brief.digestRunId ?? brief.digestDate} initial={interactionsByNewsItemId}>
    <section className="-mx-4 overflow-hidden bg-background md:mx-0 md:rounded-2xl md:border md:bg-card md:shadow-sm" aria-label={l("Podsumowanie dnia", "Daily summary")}>
      <div className="border-b px-4 py-5 md:px-7 md:py-7">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ListTree className="size-5" strokeWidth={2} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{l("Pełne podsumowanie", "Full briefing")}</h1>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Clock3 className="size-3.5" aria-hidden="true" />
            {brief.readingTimeMinutes} min
          </span>
        </div>

        {brief.generationKind === "fallback" ? <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p>{l("Wersja awaryjna bez AI. Każda historia jest przedstawiona osobno.", "Fallback without AI. Each story is presented separately.")}</p>
          {brief.digestRunId && canRetryAi ? <form action={retryAiDigestBrief.bind(null, brief.digestRunId)}><button className={buttonVariants({ variant: "outline", size: "sm" })} type="submit">{l("Ponów AI", "Retry AI")}</button></form> : null}
        </div> : null}
        <details className="mt-3 text-xs text-muted-foreground"><summary className="cursor-pointer">{l("Szczegóły briefingu", "Briefing details")}</summary>
          <p>{brief.generationKind ?? "legacy"}{brief.createdAt ? ` · ${brief.createdAt}` : ""}{brief.generationReason ? ` · ${brief.generationReason}` : ""}</p>
        </details>
        <p className="mt-5 max-w-3xl text-base leading-7 text-foreground/90 md:mt-6 md:text-[1.05rem] md:leading-8">
          {brief.summary}
        </p>
        <SummaryReferenceLinks
          highlights={brief.highlights}
          references={brief.summaryReferences}
        />
      </div>

      <div className="px-4 py-6 md:px-7 md:py-8">
        <BriefAnalysis brief={brief} />

        {additionalHighlights.length ? (
          <section className="-mx-4 mt-8 border-t md:-mx-7 md:mt-10" aria-labelledby="brief-highlights-heading">
            <h2 id="brief-highlights-heading" className="px-4 pb-2 pt-5 text-lg font-semibold md:px-7 md:pt-6">
              {l("Pozostałe ważne", "More top stories")}
            </h2>
            <BriefHighlights highlights={additionalHighlights} />
            <div className="hidden border-t px-4 py-4 md:block md:px-7">
              <Link
                href="/news"
                className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 w-full md:w-auto" })}
              >
                {l("Wszystkie newsy", "All news")}
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
          </section>
        ) : null}
      </div>
    </section>
    </SourceActionsProvider>
  );
}

type TodayBriefProps = Pick<DigestBriefProps, "brief"> & {
  total: number;
  interactionsByNewsItemId: Interactions | Promise<Interactions>;
  mobile?: boolean;
  lead?: MobileLead;
};

export function TodayBrief({ brief, interactionsByNewsItemId, total, mobile, lead }: TodayBriefProps) {
  const l = useLocalize();
  const [analysisMounted, setAnalysisMounted] = useState(false);
  const references = [
    ...brief.summaryReferences, ...brief.highlights,
    ...brief.sections.flatMap(s => s.paragraphs.flatMap(p => p.references)),
    ...brief.watchlist.flatMap(w => w.references),
  ];
  const coverage = new Set(references.map(r => mobile ? r.storyClusterId || r.newsItemId : r.newsItemId)).size;
  const known = references.every(r => r.newsItemId && (!brief.digestRunId || (r.publicationId && r.storyClusterId)));
  const locale = useReaderLocale();
  const label = known && coverage <= total ? coverageLabel(coverage, locale) : "";
  const heading = brief.scope === "day"
    ? l("Podsumowanie dnia", "Daily summary")
    : l("Podsumowanie wydania", "Edition summary");

  return (
    <SourceActionsProvider key={brief.digestRunId ?? brief.digestDate} initial={interactionsByNewsItemId}>
      {mobile ? (
        <MobileBrief brief={brief} heading={heading} lead={lead ?? { text: briefExcerpt(brief.summary, ""), facts: [] }} coverage={label} />
      ) : (
        <section className="mb-5 border-b py-4 [overflow-wrap:anywhere]">
          <h2 className="text-sm font-semibold text-primary">
            {brief.scope === "day" ? heading : l("Podsumowanie ostatniego pobrania", "Latest briefing")}
          </h2>
          <p className="mt-2 leading-relaxed">{brief.summary}</p>
          <ReferenceLinks references={brief.summaryReferences} label={l("Źródła podsumowania", "Summary sources")} />
          {coverage < total && <p className="mt-2 text-xs text-muted-foreground">
            {l("Zakres", "Coverage")} · {coverage} / {total}
          </p>}
          {(brief.sections.length > 0 || brief.watchlist.length > 0) && (
            <details className="mt-3" onToggle={event => { if (event.currentTarget.open) setAnalysisMounted(true); }}>
              <summary className="cursor-pointer text-sm font-medium text-primary">
                {l("Pełna analiza i co obserwować", "Full analysis and what to watch")} · {brief.readingTimeMinutes} min
              </summary>
              {analysisMounted && <div className="mt-5"><BriefAnalysis brief={brief} /></div>}
            </details>
          )}
        </section>
      )}
    </SourceActionsProvider>
  );
}

export function coverageLabel(count: number, locale: ReaderLocale) {
  if (!Number.isSafeInteger(count) || count < 1) return "";
  const form = new Intl.PluralRules(locale).select(count);
  if (locale === "en") return `Analysis covers ${count} ${form === "one" ? "story" : "stories"}`;
  return `Analiza obejmuje ${count} ${form === "one" ? "wydarzenie" : form === "few" ? "wydarzenia" : "wydarzeń"}`;
}

function MobileBrief({ brief, heading, coverage, lead }: {
  brief: DigestBrief; heading: string; coverage: string; lead: MobileLead;
}) {
  const l = useLocalize();
  const [reading, setReading] = useState<{ brief: DigestBrief; watch: boolean; lead: MobileLead } | null>(null);
  const [contents, setContents] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const excerpt = lead.text;
  const hasWatch = brief.watchlist.some(item => item.signal.trim() || item.why.trim());
  const analysis = brief.sections.some(section => section.paragraphs.some(p => p.text.trim())) || (hasWatch && !!brief.summary.trim());
  const showRead = analysis || excerpt !== brief.summary.trim();
  const watchLabel = l("Co obserwować", "What to watch");

  function open(button: HTMLButtonElement, watch: boolean) {
    trigger.current = button;
    window.history.pushState({ readingBrief: true }, "", window.location.href);
    setReading({ brief: { ...brief, sections: readingSections(brief.sections) }, watch, lead });
  }

  function toggleContents(open: boolean) {
    if (open) {
      window.history.pushState({ readingBrief: true, topics: true }, "", window.location.href);
      setContents(true);
    } else if (window.history.state?.topics) window.history.back();
    else setContents(false);
  }

  useEffect(() => {
    if (!reading) return;
    const back = (event: PopStateEvent) => {
      setContents(!!event.state?.topics);
      if (!event.state?.readingBrief) setReading(null);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [reading]);

  return (
    <section className="mt-3 border-y py-3 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="text-[0.9375rem] font-semibold text-primary">{heading}</h2>
        {coverage && <span className="text-xs text-muted-foreground">{coverage}</span>}
      </div>
      {excerpt && <p className="mt-1.5 text-[0.9375rem] leading-snug">{excerpt}</p>}
      {showRead || hasWatch ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {showRead && (
            <button type="button" aria-haspopup="dialog" className={compactAction + " bg-primary text-primary-foreground hover:bg-primary/90"}
              onClick={event => open(event.currentTarget, false)}>
              {analysis ? l("Czytaj analizę", "Read analysis") : l("Czytaj całość", "Read in full")}
              {analysis && brief.readingTimeMinutes > 0 && ` · ${brief.readingTimeMinutes} min`}
            </button>
          )}
          {hasWatch && (
            <button type="button" aria-haspopup="dialog" className={compactAction + " border text-primary hover:bg-muted"}
              onClick={event => open(event.currentTarget, true)}>
              {watchLabel}
            </button>
          )}
        </div>
      ) : <ReferenceLinks mobileActions references={lead.facts.length ? lead.facts.flatMap(f => f.references) : brief.summaryReferences} />}
      {reading && (
        <Dialog.Root open onOpenChange={next => {
          if (!next) {
            if (window.history.state?.readingBrief) window.history.back();
            else setReading(null);
          }
        }}>
          <Dialog.Portal>
            <Dialog.Popup finalFocus={trigger} className="fixed inset-0 z-50 flex h-dvh flex-col pt-[env(safe-area-inset-top)] bg-background text-foreground outline-none [overflow-wrap:anywhere]">
              <ReadingContent {...reading} heading={heading} contents={contents} onContents={toggleContents} />
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </section>
  );
}

function Disclosure({ children }: { children: ReactNode }) {
  return (
    <summary className="group flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-medium text-primary focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
      <ChevronDown className="size-4 shrink-0 group-open/expand:rotate-180" aria-hidden="true" />
      {children}
    </summary>
  );
}

function ReadingContent({ brief, watch, heading, lead, contents, onContents }: {
  brief: DigestBrief; watch: boolean; heading: string; lead: MobileLead;
  contents: boolean; onContents: (open: boolean) => void;
}) {
  const l = useLocalize();
  const topics = brief.sections.map((s, i) => ({ id: "brief-topic-" + i, title: s.title }));
  if (brief.watchlist.length) topics.push({ id: "brief-watchlist-heading", title: l("Co obserwować", "What to watch") });
  const intro = readingIntro(brief.summary, lead.text);
  return (
    <ReadingNavigation topics={topics} watch={watch} contents={contents} onContents={onContents}>
      <Dialog.Title className="text-xl font-semibold">{heading}</Dialog.Title>
      {intro.collapsed && (
        <details className="group/expand">
          <Disclosure>{l("Skrót wydania", "Edition summary")}</Disclosure>
          <p className="leading-relaxed">{intro.collapsed}</p>
        </details>
      )}
      {intro.visible && <p className="mt-3 leading-relaxed">{intro.visible}</p>}
      <ReferenceLinks mobileActions references={brief.summaryReferences} label={l("Źródła wstępu", "Introduction sources")} />
      {lead.facts.length > 0 && (
        <details className="group/expand">
          <Disclosure>{l("Źródła skrótu", "Digest sources")}</Disclosure>
          {lead.facts.map(fact => (
            <div key={fact.text} className="border-t py-2 text-sm">
              <p>{fact.text}</p>
              <ReferenceLinks mobileActions inline references={fact.references} />
            </div>
          ))}
        </details>
      )}
      <div className="mt-4"><BriefAnalysis mobileActions brief={brief} /></div>
    </ReadingNavigation>
  );
}

export function StoryAnalysis({ brief, newsItemId, publicationId, summary, children, sources, primaryUrl, related, actions }: {
  primaryUrl?: string;
  related?: { id: string; run: string; source: string; url?: string | null }[];
  actions: ReactNode;
  brief?: DigestBrief;
  newsItemId: string;
  publicationId: string;
  summary: string;
  children: ReactNode;
  sources: { url: string; name: string }[];
}) {
  const l = useLocalize();
  const [expanded, setExpanded] = useState(false);
  const label = l("Szczegóły", "Details");
  const matches = (ref: DigestBriefReference) => {
    const run = ref.publicationId ?? brief?.digestRunId;
    return (ref.newsItemId === newsItemId && run === publicationId) ||
      related?.some(item => item.id === ref.newsItemId && item.run === run);
  };
  const paragraphs = brief?.sections.flatMap(section =>
    section.paragraphs.filter(p => p.references.some(matches) && p.text.trim())
  ).filter((p, index, list) => list.findIndex(other => other.text.trim() === p.text.trim()) === index) ?? [];
  const watchlist = brief?.watchlist.filter(item => item.references.some(matches)) ?? [];
  const highlight = brief?.highlights.find(matches);
  const why = highlight?.whyItMatters.trim();
  const impact = why && !/^Selected as\b/i.test(why) && !paragraphs.some(p => p.text.trim() === why) ? why : "";
  const hasAnalysis = paragraphs.length > 0 || !!impact || watchlist.length > 0;
  const showSummary = !!summary && summary.trim() !== impact && !paragraphs.some(p => p.text.trim() === summary.trim());
  const links = new Map<string, { url: string; name: string }>();
  const primaryKey = articleKey(primaryUrl) ?? primaryUrl;
  function addSource(url: string | null | undefined, name: string, id?: string) {
    const href = url && /^https?:\/\//i.test(url) ? url : id ? `/news/${id}?from=%2F` : null;
    if (!href || (id === newsItemId && primaryUrl && href.startsWith("/"))) return;
    const key = articleKey(href) ?? href;
    if (key !== primaryKey) links.set(key, { url: href, name });
  }
  for (const source of sources) addSource(source.url, source.name);
  for (const item of related ?? []) addSource(item.url, item.source, item.id);
  const citations = [...paragraphs, ...watchlist].flatMap(item => item.references);
  if (highlight) citations.push(highlight);
  for (const ref of citations) addSource(ref.sourceUrl, ref.source, ref.newsItemId);
  const details = links.size > 0 || paragraphs.some(p => p.support) || (hasAnalysis && showSummary);
  return (
    <>
      {hasAnalysis ? (
        <section className="mt-2 space-y-2 text-[0.9375rem] leading-6 md:text-base md:leading-7">
          {impact && <p><strong>{l("Dlaczego to ważne?", "Why it matters")}</strong> {impact}</p>}
          {paragraphs.map((p, index) => <p key={index}>{p.text}</p>)}
          {watchlist.length > 0 && (
            <details className="group/expand">
              <Disclosure>{l("Co obserwować", "What to watch")}</Disclosure>
              {watchlist.map((item, index) => (
                <p key={index}><strong>{item.signal}</strong> {item.why}</p>
              ))}
            </details>
          )}
        </section>
      ) : (
        <>
          {children}
          {brief && <p className="mt-2 text-xs text-muted-foreground">
            {l("W tym wydaniu nie ma osobnej analizy tej wiadomości.", "This edition has no separate analysis for this story.")}
          </p>}
        </>
      )}
      <div className="-ml-2 mt-1 flex items-center gap-1 text-muted-foreground">
        {actions}
        {details && (
          <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-muted aria-expanded:text-primary"
            aria-label={label} title={label} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <Info className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {expanded && details && (
        <div className="border-t pb-2 text-sm">
          {hasAnalysis && showSummary ? children : null}
          {[...links].map(([key, { url, name }]) => (
            <a key={key} href={url} target={url.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer"
              className="mr-3 inline-flex min-h-11 max-w-full items-center gap-1 text-primary hover:underline">
              {name}<ExternalLink className="size-3 shrink-0" aria-hidden="true" />
            </a>
          ))}
          {paragraphs.map((p, index) => p.support && (
            <div key={index} className="mt-2 text-xs text-muted-foreground">
              {paragraphs.length > 1 && <span>{l("Akapit", "Paragraph")} {index + 1} · {p.references.map(r => r.source).join(", ")}</span>}
              <EvidenceSupport plain support={p.support} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function BriefAnalysis({ brief, mobileActions }: { brief: DigestBrief; mobileActions?: boolean }) {
  const l = useLocalize();
  return (
        <div className="grid grid-cols-1 gap-8 md:gap-10">
          {brief.sections.map((section, sectionIndex) => (
            <article key={`${section.category}-${section.title}`}>
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id={mobileActions ? "brief-topic-" + sectionIndex : undefined} tabIndex={mobileActions ? -1 : undefined} className="scroll-mt-4 text-lg font-semibold tracking-tight md:text-xl">{section.title}</h2>
                <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">{section.category}</span>
                {section.kind === "short" ? <span className="text-xs text-muted-foreground">{l("W skrócie", "In brief")}</span> : null}
              </div>
              <div className="grid grid-cols-1 gap-4 text-[0.98rem] leading-7 text-foreground/90 md:text-base md:leading-8">
                {section.paragraphs.map((paragraph, index) => (
                  <div key={`${section.title}-${index}`}>
                    <p className="break-words [overflow-wrap:anywhere]">{paragraph.text}</p>
                    <EvidenceSupport plain={mobileActions} support={paragraph.support ?? {
                      fullTextSourceCount: 0,
                      independentSourceCount: Math.max(1, new Set(paragraph.references.map(r => r.source.trim().toLowerCase())).size),
                      status: new Set(paragraph.references.map(r => r.source.trim().toLowerCase())).size > 1 ? "corroborated_summary" : "limited",
                    }} />
                    <ReferenceLinks mobileActions={mobileActions} references={paragraph.references} />
                  </div>
                ))}
              </div>
            </article>
          ))}

          {brief.watchlist.length ? (
            <section className="rounded-xl border border-primary/20 bg-primary/[0.045] p-4 md:p-5" aria-labelledby="brief-watchlist-heading">
              <h2 id="brief-watchlist-heading" tabIndex={mobileActions ? -1 : undefined} className="scroll-mt-5 text-lg font-semibold tracking-tight md:text-xl">
                {l("Co obserwować", "What to watch")}
              </h2>
              <ul className="mt-4 grid gap-4">
                {brief.watchlist.map((item, index) => (
                  <li key={`${item.signal}-${index}`} className="grid grid-cols-1 gap-1.5">
                    {mobileActions ? <WatchSignal item={item} /> : (
                      <>
                        <p className="font-semibold leading-6">{item.signal}</p>
                        <p className="text-sm leading-6 text-foreground/80">{item.why}</p>
                        <ReferenceLinks references={item.references} />
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <p className="border-t pt-4 text-xs leading-6 text-muted-foreground">
            <span className="font-semibold text-foreground/70">{l("Ograniczenia materiału: ", "Material limits: ")}</span>
            {brief.coverageNote}
          </p>
        </div>

  );
}

function WatchSignal({ item }: { item: DigestBrief["watchlist"][number] }) {
  const l = useLocalize();
  const { values, update } = useContext(SourceActionsContext);
  const { title, date, explanation } = watchSignal(item);
  const sources = noteSources(item.references);
  const [selected, setSelected] = useState("");
  const source = sources.length === 1 ? sources[0] : sources.find(s => s.newsItemId === selected);
  const [saved, setSaved] = useState(false);

  return (
    <>
      {date && <p className="text-sm font-bold text-primary">{date}</p>}
      <p className="font-semibold leading-snug">{title}</p>
      {explanation && <p className="text-sm leading-relaxed text-foreground/80">{explanation}</p>}
      <ReferenceLinks mobileActions references={item.references} />
      {sources.length > 1 && (
        <fieldset className="grid min-w-0 grid-cols-1 gap-2 text-sm">
          <legend className="font-semibold">{l("Wybierz źródło notatki", "Select note source")}</legend>
          {sources.map(ref => (
            <label key={ref.newsItemId} className="flex min-h-11 items-center gap-2">
              <input type="radio" name={item.signal} checked={selected === ref.newsItemId}
                onChange={() => { setSelected(ref.newsItemId); setSaved(false); }} />
              {ref.source} · {ref.title}
            </label>
          ))}
        </fieldset>
      )}
      {source && (
        <NewsNoteAction key={source.newsItemId} itemId={source.newsItemId} showLabel
          buttonClassName="h-auto min-h-11 min-w-0 whitespace-normal py-2"
          draft={watchDraft(item.signal, source)}
          onCreated={() => {
            update(source.newsItemId, { noteCount: (values[source.newsItemId]?.noteCount ?? 0) + 1 });
            setSaved(true);
          }} />
      )}
      {saved && <p role="status" className="text-sm text-primary">{l("Zapisano w notatniku", "Saved to notebook")}</p>}
    </>
  );
}

function EvidenceSupport({ support, plain }: { support: DigestBriefSupport; plain?: boolean }) {
  const l = useLocalize();
  const label = evidenceStatusLabel(support.status);
  const description = evidenceStatusDescription(support.status);
  const sourcesLabel = support.independentSourceCount === 1 ? l("źródło", "source") : l("źródeł", "sources");

  if (plain) return (
    <p className="mt-2 text-[0.8125rem] text-muted-foreground">
      {l(label[0], label[1])} · {support.independentSourceCount} {sourcesLabel}
      <span className="sr-only">. {l(description[0], description[1])}</span>
    </p>
  );
  return (
    <details className="mt-2 rounded-lg border bg-muted/15 text-xs leading-5">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-1.5 font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
        <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
        {l(label[0], label[1])}
        <span className="font-normal">· {support.independentSourceCount} {sourcesLabel}</span>
      </summary>
      <p className="border-t px-2.5 py-1.5 text-muted-foreground">
        {l(description[0], description[1])} · {support.fullTextSourceCount} {l("z pełną treścią", "with full text")}.
      </p>
    </details>
  );
}

function SummaryReferenceLinks({
  highlights,
  references,
}: {
  highlights: DigestBrief["highlights"];
  references: DigestBrief["summaryReferences"];
}) {
  const l = useLocalize();
  const highlightsByNewsItemId = new Map(highlights.map((highlight) => [highlight.newsItemId, highlight]));

  if (!references.length) return null;

  return (
    <div className="mt-4" aria-label={l("Źródła podsumowania", "Summary sources")}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-foreground/60">{l("Najważniejsze dzisiaj", "Today's highlights")}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {references.map((reference) => {
          const highlight = highlightsByNewsItemId.get(reference.newsItemId);

          return (
            <li key={reference.newsItemId} className="group grid overflow-hidden rounded-lg border border-border/80 bg-background transition-colors hover:border-primary/40">
              <div className="flex min-w-0 items-start gap-2 px-3 py-2 text-xs leading-5">
                <Newspaper className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-semibold text-primary">{reference.source}</span>
                  <span className="line-clamp-2 block text-foreground/75">{reference.whatHappened}</span>
                  {highlight?.whyItMatters ? (
                    <span className="mt-1 line-clamp-2 block text-foreground/60">
                      <span className="font-semibold text-foreground/75">{l("Dlaczego ważne: ", "Why it matters: ")}</span>
                      {highlight.whyItMatters}
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-border/70 px-2 py-1.5">
                <a
                  href={reference.sourceUrl ?? `/news/${reference.newsItemId}?from=%2F`}
                  target={reference.sourceUrl ? "_blank" : undefined}
                  rel={reference.sourceUrl ? "noreferrer" : undefined}
                  title={reference.title}
                  className={buttonVariants({
                    variant: "ghost",
                    size: "sm",
                    className: "h-8 px-2 text-xs text-primary",
                  })}
                >
                  <ExternalLink aria-hidden="true" />
                  {reference.sourceUrl ? l("Czytaj źródło", "Read source") : l("Szczegóły newsa", "Story details")}
                </a>
                <SourceActions itemId={reference.newsItemId} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReferenceLinks({
  inline,
  mobileActions,
  references,
  label,
}: {
  references: DigestBrief["sections"][number]["paragraphs"][number]["references"];
  mobileActions?: boolean;
  label?: string;
  inline?: boolean;
}) {
  const l = useLocalize();

  if (!references.length) return null;

  const links = (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs leading-5 text-muted-foreground" aria-label={label ?? l("Źródła akapitu", "Paragraph sources")}>
      {!mobileActions && <span className="font-semibold text-foreground/60">{l("Źródła:", "Sources:")}</span>}
      {references.map((reference) => (
        <div key={reference.newsItemId} className="group inline-flex max-w-full flex-wrap items-center gap-1">
          <a
            href={reference.sourceUrl ?? `/news/${reference.newsItemId}?from=%2F`}
            target={reference.sourceUrl ? "_blank" : undefined}
            rel={reference.sourceUrl ? "noreferrer" : undefined}
            title={reference.title}
            aria-label={mobileActions ? reference.source + " · " + reference.title : undefined}
            className={mobileActions
              ? "inline-flex min-h-11 min-w-11 max-w-full items-center gap-1 text-sm text-primary underline"
              : "inline-flex max-w-full items-center gap-1 rounded-full border border-border/80 bg-background px-2 py-0.5 transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"}
          >
            <span className={mobileActions ? "min-w-0" : "min-w-0 max-w-[15rem] truncate"}>{reference.source}</span>
            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
          </a>
          <SourceActions itemId={reference.newsItemId} source={mobileActions ? reference.source : undefined} />
        </div>
      ))}
    </div>
  );
  if (!mobileActions || inline) return links;
  return (
    <details className="group/expand mt-1">
      <Disclosure>{label ?? l("Źródła", "Sources")} ({references.length})</Disclosure>
      {links}
    </details>
  );
}
