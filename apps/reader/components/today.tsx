"use client";

import { Suspense, use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bookmark, Check, ChevronDown, ExternalLink, SlidersHorizontal } from "lucide-react";
import { TodayBrief } from "./digest-brief";
import { NewsNoteAction } from "./news-note-action";
import { useLocalize, useReaderLocale } from "./reader-locale-provider";
import { committedBrief, type BriefRevision, DigestRunPanel, type DigestRunPanelProps } from "./digest-run-panel";
import { Recommendations } from "./recommendation-panel";
import { Button } from "./ui/button";
import { selectLead, storyCopy, storyPreview, storyText } from "@/lib/story-text";
import type { TodayPage, todayDetails } from "@/lib/today";
import type { StreamedBrief, getLatestDigestBrief } from "@/lib/digest-brief";
import { localeTag } from "@/lib/reader-locale";
import { READER_FEEDS } from "@/lib/feed-categories";

type Item = TodayPage["items"][number];
type Detail = NonNullable<Awaited<ReturnType<typeof todayDetails>>>;
type Brief = Exclude<Awaited<StreamedBrief>, "error" | null>;
type BriefRead = { fromServer?: boolean; version: string; revision?: string; result: StreamedBrief };

async function fetchBrief(
  version: string,
  signal: AbortSignal,
  committed: boolean,
  attempts = committed ? 2 : 1,
): StreamedBrief {
  try {
    for (let attempt = 0; attempt < attempts; attempt++) {
      const response = await fetch("/api/today?brief=1&version=" + version, { signal });
      if (!response.ok) throw Error();
      const data: Awaited<ReturnType<typeof getLatestDigestBrief>> = await response.json();
      if (data?.brief.digestRunId === version && data.brief.generationKind === "ai")
        return { brief: data.brief, interactions: Promise.resolve(data.interactionsByNewsItemId) };
      if (signal.aborted) return null;
    }
    return committed ? "error" : null;
  } catch {
    return "error";
  }
}

function BriefSlot({ read, onLoad }: {
  read: BriefRead;
  onLoad: (read: BriefRead, result: Awaited<StreamedBrief>) => void;
}) {
  const result = use(read.result);
  useLayoutEffect(() => onLoad(read, result), [read, result, onLoad]);
  return null;
}

function BriefStatus({ result, active, retry }: {
  result: Awaited<StreamedBrief>;
  active: boolean;
  retry: () => void;
}) {
  const l = useLocalize();
  return (
    <p role="status" className="flex min-h-[52px] flex-wrap items-center gap-x-2 border-b py-2 text-sm text-muted-foreground">
      {result === "error" ? (
        <>
          {l("Nie udało się wczytać podsumowania.", "Could not load summary.")}{" "}
          <button className="underline" onClick={retry}>
            {l("Ponów", "Retry")}
          </button>
        </>
      ) : result ? (
        l("To wydanie nie ma polskiego podsumowania.", "This edition has no English summary.")
      ) : active ? (
        l("Podsumowanie w przygotowaniu.", "Preparing summary.")
      ) : (
        l("Brak podsumowania tego wydania.", "No summary for this edition.")
      )}
    </p>
  );
}

const time = (at: string) =>
  new Date(at).toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
const chip =
  "rounded-full border px-3 py-2 text-sm max-md:min-h-11 max-md:min-w-11 aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:border-primary";
const feedLabels: Record<string, string> = {
  business: "Business",
  geopolitics: "Geopolitics",
  security: "Security",
  software: "Software",
  ai: "AI",
};
function useFeedLabel() {
  const l = useLocalize();
  return (id: string) => l(READER_FEEDS.find((f) => f.id === id)?.label ?? id, feedLabels[id] ?? id);
}

export function previewFor(item: Item, locale: "en" | "pl", brief?: import("@/lib/digest-brief").DigestBrief, lead = "") {
  const matches = (ref: { publicationId?: string; newsItemId: string; source: string; title: string }) =>
    ref.publicationId === item.digest_run_id && ref.newsItemId === item.news_item_id &&
    ref.source === item.source && ref.title === item.title;
  const section = !item.limited && brief?.sections.find(s =>
    s.paragraphs.length === 1 && s.paragraphs[0].references.length === 1 && matches(s.paragraphs[0].references[0]));
  const translation = item.translation?.locale === locale && item.translation.title.trim() ? item.translation : null;
  const localized = translation ?? (section && item.language !== locale
    ? { title: section.title, summary: "" } : null);
  const original = !localized && item.language !== locale;
  const highlight = !original ? brief?.highlights.find(matches) : undefined;
  const preview = storyPreview(item, localized, highlight, section ? section.paragraphs[0].text : "", lead, locale);
  return { ...preview, original, lead, paragraph: section ? section.paragraphs[0].text : "" };
}

export function Story({
  item,
  mobile = true,
  featured,
  showChange,
  open,
  onToggle,
  preview: incoming,
  inlineImpact,
  onPatch,
}: {
  item: Item;
  mobile?: boolean;
  featured: boolean;
  showChange: boolean;
  open: boolean;
  onToggle: () => void;
  preview: ReturnType<typeof previewFor>;
  inlineImpact: boolean;
  onPatch: (value: Partial<Item>) => void;
}) {
  const l = useLocalize(),
    feedLabel = useFeedLabel();
  const [snapshot, setSnapshot] = useState<typeof incoming>();
  const preview = mobile && open && snapshot ? snapshot : incoming;
  const [detail, setDetail] = useState<Detail>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!open || detail) return;
    const controller = new AbortController();
    fetch("/api/today?" + new URLSearchParams({ version: item.digest_run_id, id: item.news_item_id }), {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.json();
      })
      .then(setDetail)
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage(l("Nie udało się otworzyć. Spróbuj ponownie.", "Cannot load details. Try again."));
      });
    return () => controller.abort();
  }, [open, detail, item.digest_run_id, item.news_item_id, l]);
  async function patch(endpoint: string, payload: object, changes: Partial<Item>) {
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      const result = await fetch("/api/news-items/" + item.news_item_id + "/" + endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!result.ok) throw Error();
      onPatch(changes);
      if (endpoint === "feedback")
        setMessage(
          l(
            "Preferencję uwzględnimy od następnego pobrania. Subskrypcje bez zmian.",
            "Preference updated for the next fetch. Subscriptions unchanged.",
          ),
        );
    } catch {
      setMessage(l("Nie udało się zapisać.", "Could not save."));
    } finally {
      setPending(false);
    }
  }
  function submitVote(reason: string, value: "more" | "less", sourceId?: string) {
    const target = sourceId ?? reason;
    const votes = { ...item.votes };
    const active = votes[target] === value;
    if (active) delete votes[target];
    else votes[target] = value;
    void patch("feedback", { reason, sentiment: active ? null : value, sourceId, version: item.digest_run_id }, { votes });
  }
  function vote(reason: string, label: string, sourceId?: string) {
    const target = sourceId ?? reason;
    return (
      <div key={target} className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm">{label}</span>
        {(reason === "topic" || sourceId ? (["more", "less"] as const) : (["less"] as const)).map((value) => {
          const active = item.votes[target] === value;
          return (
            <button
              key={value}
              className={chip}
              aria-pressed={active}
              disabled={pending}
              onClick={() => submitVote(reason, value, sourceId)}
            >
              {active ? l("Cofnij", "Undo") + " " : ""}
              {value === "more" ? l("Więcej takich", "More like this") : l("Mniej", "Less")}
            </button>
          );
        })}
      </div>
    );
  }
  const locale = useReaderLocale();
  const translated = item.translation?.locale === locale && !!item.translation.title.trim();
  const { title, description, impact } = preview;
  const copy = storyCopy(description, impact, preview.lead, title, preview.paragraph);
  const channel = mobile && item.source === "The Guardian World" ? "The Guardian" : item.source;
  const saveLabel = item.saved ? l("Usuń zakładkę", "Remove bookmark") : l("Zapisz", "Save");
  const change = {
    new: l("Nowe", "New"),
    updated: l("Aktualizacja", "Updated"),
    earlier: l("Wcześniej", "Earlier"),
    source: l("Doszło źródło", "New source"),
  }[item.change];
  const current = detail?.current;
  const context = current && storyText(current.summary, current.title, description, impact).join(" ");
  const translatedContext =
    translated && detail?.translation && storyText(detail.translation, title, description, impact, copy.full, ...copy.extra, ...storyText(preview.lead)).join(" ");
  const variants = current?.variants ?? [];
  const sources = new Map(variants.filter((v) => v.readerSourceId).map((v) => [v.readerSourceId!, v.name]));
  return (
    <article id={"story-" + item.news_item_id} className="scroll-mt-2 border-b py-2.5 md:scroll-mt-24 md:py-3 [overflow-wrap:anywhere]">
      <div className="relative flex items-start gap-1">
        <button
          className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left"
          aria-expanded={open}
          onClick={() => {
            setSnapshot(open ? undefined : incoming);
            onToggle();
          }}
        >
          <span className={featured ? "text-lg font-semibold leading-tight max-md:min-h-[44px] max-md:pr-[48px] md:leading-snug" : "font-semibold leading-snug md:text-lg"}>
            {preview.original && item.title.trim() ? (
              <>
                <span className="md:hidden" lang={item.language}>{item.title}</span>
                <span className="hidden md:inline">
                  {item.source} · {item.translating ? l("Trwa tłumaczenie", "Translation pending") : l("Pokaż oryginał", "Show original")}
                </span>
              </>
            ) : title.trim() || item.source + " · " + l("Pokaż oryginał", "Show original")}
          </span>
          {!preview.original && (mobile ? copy.full : description) && (
            <span className="text-[0.9375rem] leading-snug md:text-base">
              {mobile ? (open ? copy.full : copy.short) : (
                <>
                  {description}
                  {inlineImpact && <span className="md:font-medium md:text-primary"> {impact}</span>}
                </>
              )}
            </span>
          )}
          <span className={`mt-1 text-xs text-muted-foreground ${featured ? "max-md:text-[0.8125rem]" : ""}`}>
            {featured && <span className="md:hidden">{channel} · </span>}
            {!item.article_date ? l("Dodano ", "Added ") : ""}
            <time dateTime={item.article_date || item.first}>{time(item.article_date || item.first)}</time>
            <span className={featured ? "max-md:hidden" : undefined}> · {feedLabel(item.feed)} · {channel}</span>
            {preview.original && (
              <span className="md:hidden">{item.language && " · " + item.language.toUpperCase()} · {item.translating
                ? l("Trwa tłumaczenie", "Translation pending")
                : l("Brak tłumaczenia", "Translation unavailable")}</span>
            )}
            {item.sourceCount > 1 && " · " + l("Źródła", "Sources") + " " + item.sourceCount}
            {(item.limited || !description) && l(" · Ograniczony materiał", " · Limited evidence")}
            {showChange && item.change !== "earlier" && <span className="text-primary"> · {change}</span>}
            {item.tags.kind === "poll"
              ? l(" · Sondaż", " · Poll")
              : item.tags.kind
                ? l(" · Komentarz", " · Opinion")
                : ""}
          </span>
        </button>
        <button
          className={`grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted aria-pressed:text-primary max-md:size-[44px] max-md:aria-[pressed=false]:text-muted-foreground ${featured ? "max-md:absolute max-md:right-0 max-md:top-0" : ""}`}
          aria-label={saveLabel}
          title={saveLabel}
          aria-pressed={item.saved}
          disabled={pending}
          onClick={() => patch("state", { action: "saved", enabled: !item.saved }, { saved: !item.saved })}
        >
          <Bookmark className="size-5" fill={item.saved ? "currentColor" : "none"} />
        </button>
      </div>
      {open && !current && !message && <p role="status">{l("Wczytuję…", "Loading…")}</p>}
      {open && current && (
        <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl bg-muted/40 p-3">
          {mobile && (featured || channel !== item.source) && (
            <p className="text-sm text-muted-foreground">{feedLabel(item.feed)} · {item.source}</p>
          )}
          {mobile ? copy.extra.map(sentence => <p key={sentence}>{sentence}</p>) : impact && !inlineImpact && <p>{impact}</p>}
          {translatedContext && <p>{translatedContext}</p>}
          {mobile || item.language !== locale ? (
            <details className="group/story" open={!mobile && preview.original}>
              <summary className="group cursor-pointer text-sm font-medium text-primary max-md:flex max-md:min-h-11 max-md:list-none max-md:items-center max-md:gap-2 max-md:py-3 max-md:[&::-webkit-details-marker]:hidden">
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/story:rotate-180 md:hidden" />
                {mobile ? l("Pokaż tekst oryginalny", "Show original text") : l("Oryginał", "Original article")}
              </summary>
              <strong lang={item.language}>{current.title}</strong>
              <p lang={item.language}>{current.summary}</p>
            </details>
          ) : context && <p>{context}</p>}
          {detail?.previous && (
            <details className="group/story">
              <summary className="group cursor-pointer max-md:flex max-md:min-h-11 max-md:list-none max-md:items-center max-md:gap-2 max-md:[&::-webkit-details-marker]:hidden">
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/story:rotate-180 md:hidden" />
                {l("Poprzednia wersja", "Previous version")} · {time(detail.previous.at)}
              </summary>
              <strong>{detail.previous.title}</strong>
              <p>{detail.previous.summary}</p>
              {detail.previous.url && (
                <a className="underline" href={/^https?:/.test(detail.previous.url) ? detail.previous.url : undefined}>
                  {detail.previous.source}
                </a>
              )}
            </details>
          )}
          {[
            ...new Map(
              [...(current.url ? [{ url: current.url, name: current.source }] : []), ...variants].map((v) => [
                v.url,
                v,
              ]),
            ).values(),
          ]
            .filter((v) => /^https?:\/\//i.test(v.url))
            .map((v) => (
              <a key={v.url} className="text-sm underline max-md:min-h-11 max-md:py-3 max-md:font-medium max-md:text-primary" href={v.url} target="_blank" rel="noopener noreferrer">
                {mobile && l("Czytaj w ", "Read at ")}{v.name} <ExternalLink className="inline size-3" />
              </a>
            ))}
          {mobile ? (
            <>
              <StoryActions item={item} pending={pending}
                onRead={() => patch("state", { action: "read", enabled: !item.read }, { read: !item.read })} />
              <Recommendations sources={sources} votes={item.votes} pending={pending} message={message} onVote={submitVote} />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <NewsNoteAction itemId={item.news_item_id} showLabel initialCount={item.noteCount} />
                <button
                  className={chip}
                  disabled={pending}
                  onClick={() => patch("state", { action: "read", enabled: !item.read }, { read: !item.read })}
                >
                  {item.read ? l("Oznacz jako nieprzeczytane", "Mark unread") : l("Przeczytane", "Mark read")}
                </button>
              </div>
              {vote("topic", l("Temat", "Topic"))}
              {[...sources].map(([id, name]) => vote("source", name, id))}
              {vote("repetitive", l("Powtórka", "Repetition"))}
              {vote("quality", l("Niska jakość", "Poor quality"))}
            </>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </article>
  );
}

export function StoryActions({ item, pending, onRead }: {
  item: Pick<Item, "news_item_id" | "noteCount" | "read">;
  pending: boolean;
  onRead: () => void;
}) {
  const l = useLocalize();
  const action = "h-auto min-h-11 min-w-0 w-full whitespace-normal py-2";
  return (
    <div className="grid grid-cols-1 gap-2 min-[450px]:grid-cols-[auto_1fr]">
      <NewsNoteAction itemId={item.news_item_id} showLabel initialCount={item.noteCount} buttonClassName={action} />
      <Button className={action} variant="outline" aria-disabled={pending} onClick={onRead}>
        <Check aria-hidden="true" />
        {item.read ? l("Oznacz jako nieprzeczytane", "Mark as unread") : l("Oznacz jako przeczytane", "Mark as read")}
      </Button>
    </div>
  );
}

export function visibleChanges(page: Pick<TodayPage, "counts" | "firstVisit">, active?: string) {
  return (["new", "updated"] as const).filter(
    value => active === value || (!page.firstVisit && page.counts[value] > 0),
  );
}

function readingAnchor() {
  const element = Array.from(document.querySelectorAll("article[id^=story-]")).find(
    (e) => e.getBoundingClientRect().bottom > 100 && e.getBoundingClientRect().top < window.innerHeight,
  );
  return element ? { id: element.id, top: element.getBoundingClientRect().top } : null;
}

export function Today({ initial, today, panel, stream }: { stream?: StreamedBrief; initial: TodayPage; today: string; panel: DigestRunPanelProps }) {
  const [mobile, setMobile] = useState(true);
  useLayoutEffect(() => {
    const media = window.matchMedia("(min-width: 48rem)");
    const update = () => {
      if (!window.history.state?.readingBrief) setMobile(!media.matches);
    };
    window.addEventListener("popstate", update);
    update();
    media.addEventListener("change", update);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  const briefStatus = panel.initialRun?.briefJob?.status;
  const [expanded, setExpanded] = useState<string[]>([]);
  const [moreFilters, setMoreFilters] = useState(false);
  const filterBar = useRef<HTMLDivElement>(null);
  const restore = useRef<{ id: string; top: number } | null>(null);
  useLayoutEffect(() => {
    const anchor = restore.current;
    if (!anchor) return;
    restore.current = null;
    const element = document.getElementById(anchor.id);
    if (element) window.scrollBy(0, element.getBoundingClientRect().top - anchor.top);
  });

  const l = useLocalize(),
    locale = useReaderLocale(),
    feed = useFeedLabel();
  const [page, setPage] = useState(initial);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<TodayPage | null>(null);
  const pendingRead = useRef<BriefRead | null>(null);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [delivery, setDelivery] = useState<{ read: BriefRead; result: Awaited<StreamedBrief> }>();
  const onLoad = useCallback((read: BriefRead, result: Awaited<StreamedBrief>) => {
    const matching = result && result !== "error" && result.brief.digestRunId === read.version && result.brief.locale === locale
      ? result : null;
    if (matching) performance.mark("reader.brief.rendered");
    // Capture before committing both the summary and the localized story previews.
    if (window.scrollY > 0) restore.current ??= readingAnchor();
    setDelivery({ read, result });
    setBrief(matching);
  }, [locale]);
  const initialCommit = committedBrief(panel.initialRun);
  const revision = initialCommit?.runId === initial.version ? initialCommit.completedAt : undefined;
  const [read, setRead] = useState<BriefRead | null>(() =>
    stream ? { fromServer: true, version: initial.version, result: stream, revision } : null,
  );
  const [commits, setCommits] = useState<Record<string, string>>({});
  const onBriefReady = useCallback(({ runId, completedAt }: BriefRevision) => {
    setCommits((old) =>
      old[runId] && Date.parse(old[runId]) >= Date.parse(completedAt) ? old : { ...old, [runId]: completedAt },
    );
  }, []);
  const [legacyRevision, setLegacyRevision] = useState(0);
  const request = useRef<AbortController | null>(null);
  const reload = useCallback((version: string, revision?: string, attempts?: number) => {
    request.current?.abort();
    const c = new AbortController();
    request.current = c;
    setRead({ version, revision, result: fetchBrief(version, c.signal, !!revision, attempts) });
  }, []);
  useEffect(() => {
    if (stream) return;
    const update = () => setLegacyRevision((n) => n + 1);
    window.addEventListener("reader-brief-ready", update);
    return () => window.removeEventListener("reader-brief-ready", update);
  }, [stream]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState<{
    anchor: ReturnType<typeof readingAnchor>;
    expanded: string[];
    brief: Brief | null;
    read: BriefRead | null;
    page: TodayPage;
    filters: Record<string, string>;
  } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const since = useRef(initial.since);

  const overrides = useRef(new Map<string, Partial<Item>>());
  const version = page.version;
  const marked = useRef(new Set<string>());
  useEffect(() => {
    function mark() {
      if (document.visibilityState !== "visible" || marked.current.has(version)) return;
      marked.current.add(version);
      void fetch("/api/today", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      })
        .then((response) => {
          if (!response.ok) marked.current.delete(version);
        })
        .catch(() => marked.current.delete(version));
    }
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [version]);
  useEffect(() => {
    if (!read?.fromServer || !read.revision || read.version !== version) return;
    let current = true;
    void read.result.then((value) => {
      if (current && value === null) reload(version, read.revision, 1);
    });
    return () => {
      current = false;
    };
  }, [read, version, reload]);
  useEffect(() => () => request.current?.abort(), [version]);
  useEffect(() => {
    if (!stream) reload(version);
  }, [stream, version, briefStatus, legacyRevision, reload]);
  useEffect(() => {
    if (!stream) return;
    const delivered = initial.version === version ? revision : undefined;
    const signaled = commits[version];
    const latest = signaled && (!delivered || Date.parse(signaled) > Date.parse(delivered)) ? signaled : delivered;
    if (read?.version === version) {
      const refreshed = initial.version === version && read.fromServer && read.result !== stream;
      if (!latest && !refreshed) return;
      if (latest && read.revision && Date.parse(read.revision) >= Date.parse(latest)) return;
    }
    if (initial.version === version && latest === delivered) {
      request.current?.abort();
      setRead({ fromServer: true, version, revision: delivered, result: stream });
    } else reload(version, latest);
  }, [stream, read, commits, version, initial.version, revision, reload]);
  useEffect(() => {
    if (initial.version === version || pending?.version === initial.version) return;
    if (
      stream &&
      initial.date === page.date &&
      initial.since === since.current &&
      initial.featured &&
      !Object.keys(filters).length
    ) {
      setPending(initial);
      return;
    }
    const c = new AbortController();
    fetch("/api/today?" + new URLSearchParams({ version: initial.version, since: since.current ?? "" }), {
      signal: c.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((fresh: TodayPage) => {
        if (c.signal.aborted) return;
        setPending(fresh);
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [initial, page.date, version, pending?.version, filters, stream]);
  async function load(next: Record<string, string>, append = false) {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError(false);
    try {
      const params = new URLSearchParams(
        append ? { cursor: page.cursor!, continuation: '1' } : { ...next, version, since: since.current ?? "" },
      );
      const result = await fetch("/api/today?" + params, { signal: c.signal });
      if (!result.ok) throw Error();
      const update: TodayPage | import('@/lib/today').TodayContinuation = await result.json();
      if (append && update.version !== page.version) throw Error();
      if (c.signal.aborted) return;
      if (append) setPage({ ...page, cursor: update.cursor, items: [...page.items, ...update.items] });
      else if ('date' in update) setPage(update);
      else throw Error();
      setFilters(next);
      if (!append) {
        setExpanded([]);
        requestAnimationFrame(() => {
          if ("featured" in update && update.featured) window.scrollTo(0, 0);
          else filterBar.current?.scrollIntoView();
        });
      }
    } catch {
      if (!c.signal.aborted) setError(true);
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  const edition = brief?.brief.digestRunId === version && brief.brief.locale === locale ? brief.brief : undefined;
  const featured = page.featured ? Math.min(3, page.items.length) : 0;
  const lead = mobile && edition && featured ? selectLead(edition, page.items.slice(0, featured).map(item => ({
    newsItemId: item.news_item_id,
    title: previewFor(item, locale, edition).title,
  })), locale) : undefined;
  const previews = page.items.map((item, index) => previewFor(item, locale, edition,
    mobile ? (index < featured ? lead?.text : "") : edition?.summary));
  const render = (i: Item, index: number) => {
    const preview = previews[index];
    const { description, impact } = preview;
    const inlineImpact = index < featured && !!impact && description.length + impact.length <= 240 &&
      !previews.slice(0, index).some((p) => p.impact === impact && p.description.length + impact.length <= 240);
    return (
      <Story
        key={version + i.news_item_id + i.digest_run_id}
        mobile={mobile}
        featured={index < featured}
        showChange={!page.firstVisit}
        open={expanded.includes(i.news_item_id)}
        onToggle={() =>
          setExpanded((ids) =>
            ids.includes(i.news_item_id) ? ids.filter((id) => id !== i.news_item_id) : [...ids, i.news_item_id],
          )
        }
        preview={preview}
        inlineImpact={inlineImpact}
        item={{ ...i, ...overrides.current.get(i.news_item_id) }}
        onPatch={(changes) => {
          overrides.current.set(i.news_item_id, { ...overrides.current.get(i.news_item_id), ...changes });
          setPage((p) => ({ ...p }));
        }}
      />
    );
  };
  const changes = mobile
    ? visibleChanges(page, filters.change)
    : page.firstVisit ? [] : ["new", "updated"];
  const onlyDay = mobile && page.featured && !changes.length && !Object.keys(filters).length;
  const option = (key: string, value: string, label: string, count = true) => (
    <button
      key={value}
      className={chip}
      aria-pressed={filters[key] === value}
      onClick={() => {
        const next = { ...filters };
        if (next[key] === value) delete next[key];
        else next[key] = value;
        void load(next);
      }}
    >
      {label}
      {count ? " " + (page.counts[value] ?? 0) : ""}
    </button>
  );
  const extra: [string, string, string, boolean?][] = [
    ["tag", "poland", l("Polska", "Poland")],
    ["tag", "eu", l("UE", "EU")],
    ["tag", "politics", l("Polityka", "Politics")],
    ...READER_FEEDS.slice(1).map((f): [string, string, string] => ["feed", f.id, feed(f.id)]),
    ["sort", "latest", l("Najnowsze", "Latest"), false],
    ["sort", "top", l("Najważniejsze", "Most important"), false],
  ];
  const plural = new Intl.PluralRules(locale).select(page.dayTotal);
  const noun = l(
    plural === "one" ? "wydarzenie" : plural === "few" ? "wydarzenia" : "wydarzeń",
    plural === "one" ? "story" : "stories",
  );
  const date = new Intl.DateTimeFormat(localeTag(locale), {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Warsaw",
  }).format(new Date(page.date + "T12:00Z"));
  const summary = page.featured && page.dayTotal > 0 && (
    <div key={version}>
      {read?.version === version && (
        <Suspense fallback={null}>
          <BriefSlot read={read} onLoad={onLoad} />
        </Suspense>
      )}
      {edition && brief ? (
        <TodayBrief brief={edition} interactionsByNewsItemId={brief.interactions} total={page.dayTotal}
          mobile={mobile} lead={lead} />
      ) : read && delivery?.read === read ? (
        <BriefStatus result={delivery.result}
          active={panel.initialRun?.id === version && ["running", "queued"].includes(panel.initialRun.status)}
          retry={() => reload(version, read.revision)} />
      ) : (
        <p role="status" className="flex min-h-[52px] items-center border-b text-sm text-muted-foreground max-md:min-h-56">
          {l("Podsumowanie w przygotowaniu.", "Preparing summary.")}
        </p>
      )}
    </div>
  );
  return (
    <>
      <DigestRunPanel
        {...panel}
        onBriefReady={stream ? onBriefReady : undefined}
        key={panel.initialRun?.id + ":" + panel.initialRun?.status + ":" + briefStatus}
        failures={page.failures}
        heading={
          <>
            <h1 className="text-xl font-semibold">
              <span className="md:hidden">
                {page.date === today ? l("Dzisiaj, ", "Today, ") : l("Archiwum · ", "Archive · ")}
              </span>
              {page.date === today && <span className="hidden md:inline">{l("Dzisiaj · ", "Today · ")}</span>}
              {date}
            </h1>
            <p className="text-[0.8125rem] text-muted-foreground md:text-xs">
              <span className="max-md:sr-only">{l("Wydanie", "Edition")} </span>
              <time dateTime={page.until}>{time(page.until)}</time> ·{" "}
              <span className="md:hidden">{page.dayTotal} {noun}</span>
              <span className="hidden md:inline">{l("Wydarzenia", "Stories")} {page.dayTotal}</span>
            </p>
          </>
        }
      />
      {pending && (
        <button
          className="sticky top-1 md:top-16 z-10 rounded-full bg-primary px-4 py-2 text-primary-foreground"
          onClick={() => {
            const anchor = readingAnchor();
            controller.current?.abort();
            setBusy(false);
            setBack({ anchor, page, filters, expanded, brief, read: !read?.fromServer && !brief ? null : read });
            setExpanded([]);
            setBrief(null);
            setRead(pendingRead.current?.version === pending.version ? pendingRead.current : null);
            pendingRead.current = null;
            setMoreFilters(false);
            setFilters({});
            setPending(null);
            setPage(pending);
            window.scrollTo(0, 0);
          }}
        >
          {l("Pokaż nowe", "Show new edition")} · {time(pending.until)}
        </button>
      )}
      {back && (
        <button
          className={chip}
          onClick={() => {
            controller.current?.abort();
            setBusy(false);
            setPage(back.page);
            setFilters(back.filters);
            pendingRead.current = read?.fromServer || brief ? read : null;
            setPending(page);
            setBack(null);
            setExpanded(back.expanded);
            setBrief(back.brief);
            setRead(back.read);
            restore.current = back.anchor;
          }}
        >
          {l("Wróć do lektury", "Return to story")}
        </button>
      )}
      {mobile && summary}
      {page.featured && page.dayTotal > 0 && (
        <section className="mt-3 md:mt-5" aria-labelledby="top-stories">
          <div>
            <h2 id="top-stories" className="text-[0.9375rem] font-bold md:text-sm md:uppercase md:tracking-wider">
              {l("Najważniejsze", "Top stories")}
              {page.date === today && <span className="md:hidden">{l(" dziś", " today")}</span>}
            </h2>
            {page.items.slice(0, featured).map(render)}
          </div>
        </section>
      )}
      {!mobile && summary}
      <div ref={filterBar} className="mt-4 scroll-mt-2 [overflow-wrap:anywhere] md:scroll-mt-20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!page.featured ? (
            <h2 className="font-semibold">
              {l("Wyniki", "Results")} · {page.total}
            </h2>
          ) : (
            <div>
              {page.total > 3 && <h2 className="font-semibold">{l("Pozostałe wydarzenia", "Other stories")}</h2>}
              {onlyDay && <p className="text-[0.8125rem] text-muted-foreground">{page.dayTotal} {l("w całym dniu", "in the full day")}</p>}
            </div>
          )}
          <button
            className="ml-auto flex min-h-11 items-center gap-2 py-2 text-sm text-primary"
            aria-expanded={moreFilters}
            onClick={() => setMoreFilters(!moreFilters)}
          >
            <SlidersHorizontal size={16} />
            {l("Filtry", "Filters")}
          </button>
        </div>
        {!onlyDay && <div className="my-2 flex flex-wrap items-center gap-1 [&_button]:px-2 [&_button]:text-xs">
          <button
            className={chip}
            aria-pressed={page.featured}
            onClick={() => {
              setMoreFilters(false);
              void load({});
            }}
          >
            {l("Cały dzień", "Full day")} {page.dayTotal}
          </button>
          {changes.map(value =>
            option("change", value, value === "new" ? l("Nowe", "New") : l("Aktualizacje", "Updates")),
          )}
          {!moreFilters && extra.filter(([key, value]) => filters[key] === value).map((args) => option(...args))}
        </div>}
        {moreFilters && <div className="my-3 flex flex-wrap gap-2">{extra.map((args) => option(...args))}</div>}
        {!page.total && <p className="py-4">{l("Brak wyników.", "No results.")}</p>}
      </div>
      <section aria-busy={busy}>{page.items.slice(featured).map((i, index) => render(i, index + featured))}</section>
      <p role="status" className="py-3 text-sm text-muted-foreground">
        {l("Pokazano", "Showing")} {page.items.length} / {page.total}
      </p>
      {error && <p role="alert">{l("Nie udało się pobrać zestawu.", "Could not load stories.")}</p>}
      {page.cursor && (
        <button className={chip} disabled={busy} onClick={() => load(filters, true)}>
          {l("Pokaż więcej", "Load more")}
        </button>
      )}
      <footer className="mt-6 flex flex-wrap justify-between gap-2 text-sm underline [overflow-wrap:anywhere]">
        {page.previous && (
          <a href={"/?day=" + page.previous}>
            {l("Poprzedni dzień", "Previous day")} · {page.previous}
          </a>
        )}
        {page.date !== today && <a href="/">{l("Dzisiaj", "Today")}</a>}
      </footer>
    </>
  );
}
