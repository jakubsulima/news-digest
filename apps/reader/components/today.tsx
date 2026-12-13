"use client";

import { Suspense, use, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bookmark, ExternalLink, SlidersHorizontal } from "lucide-react";
import { TodayBrief } from "./digest-brief";
import { NewsNoteAction } from "./news-note-action";
import { useLocalize, useReaderLocale } from "./reader-locale-provider";
import { committedBrief, type BriefRevision, DigestRunPanel, type DigestRunPanelProps } from "./digest-run-panel";
import { storyPreview, storyText } from "@/lib/story-text";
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

function BriefSlot({
  read,
  total,
  active,
  onLoad,
  retry,
}: {
  read: BriefRead;
  total: number;
  active: boolean;
  onLoad: (value: Brief | null) => void;
  retry: () => void;
}) {
  const l = useLocalize(),
    locale = useReaderLocale();
  const result = use(read.result);
  const matching =
    result && result !== "error" && result.brief.digestRunId === read.version && result.brief.locale === locale
      ? result
      : null;
  useEffect(() => {
    if (matching) performance.mark("reader.brief.rendered");
    onLoad(matching);
  }, [matching, onLoad]);
  if (matching)
    return <TodayBrief brief={matching.brief} interactionsByNewsItemId={matching.interactions} total={total} />;
  return (
    <p role="status" className="my-4 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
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
  "rounded-full border px-3 py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:border-primary";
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

function previewFor(item: Item, locale: "en" | "pl", brief?: import("@/lib/digest-brief").DigestBrief) {
  const matches = (ref: { publicationId?: string; newsItemId: string; source: string; title: string }) =>
    ref.publicationId === item.digest_run_id && ref.newsItemId === item.news_item_id &&
    ref.source === item.source && ref.title === item.title;
  const section = !item.limited && brief?.sections.find(s =>
    s.paragraphs.length === 1 && s.paragraphs[0].references.length === 1 && matches(s.paragraphs[0].references[0]));
  const translation = item.translation?.locale === locale ? item.translation : null;
  const localized = translation ?? (section && item.language !== locale
    ? { title: section.title, summary: "" } : null);
  const original = !localized && item.language !== locale;
  const highlight = !original ? brief?.highlights.find(matches) : undefined;
  const preview = storyPreview(item, localized, highlight, section ? section.paragraphs[0].text : "", brief?.summary ?? "", locale);
  return { ...preview, original };
}

function Story({
  item,
  showChange,
  open,
  onToggle,
  preview,
  inlineImpact,
  onPatch,
}: {
  item: Item;
  showChange: boolean;
  open: boolean;
  onToggle: () => void;
  preview: ReturnType<typeof previewFor>;
  inlineImpact: boolean;
  onPatch: (value: Partial<Item>) => void;
}) {
  const l = useLocalize(),
    feedLabel = useFeedLabel();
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
              onClick={() => {
                const votes = { ...item.votes };
                if (active) delete votes[target];
                else votes[target] = value;
                void patch(
                  "feedback",
                  { reason, sentiment: active ? null : value, sourceId, version: item.digest_run_id },
                  { votes },
                );
              }}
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
  const translated = item.translation?.locale === locale;
  const { title, description, impact } = preview;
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
    translated && detail?.translation && storyText(detail.translation, title, description, impact).join(" ");
  const variants = current?.variants ?? [];
  const sources = new Map(variants.filter((v) => v.readerSourceId).map((v) => [v.readerSourceId!, v.name]));
  return (
    <article id={"story-" + item.news_item_id} className="scroll-mt-24 border-b py-3 [overflow-wrap:anywhere]">
      <div className="flex items-start gap-1">
        <button
          className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left"
          aria-expanded={open}
          onClick={onToggle}
        >
          <span className="font-semibold leading-snug md:text-lg">
            {preview.original ? item.source + " · " + (item.translating
              ? l("Trwa tłumaczenie", "Translation pending")
              : l("Pokaż oryginał", "Show original")) : title}
          </span>
          {!preview.original && description && (
            <span className="text-[0.9375rem] leading-snug md:text-base">
              <span>{description}</span>
              {inlineImpact && <> <span className="font-medium text-primary">{impact}</span></>}
            </span>
          )}
          <span className="mt-1 text-xs text-muted-foreground">
            {!item.article_date ? l("Dodano ", "Added ") : ""}
            {time(item.article_date || item.first)} · {feedLabel(item.feed)} · {item.source}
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
          className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted aria-pressed:text-primary"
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
        <div className="mt-3 grid gap-3 rounded-xl bg-muted/40 p-3">
          {impact && !inlineImpact && <p>{impact}</p>}
          {translatedContext && <p>{translatedContext}</p>}
          {item.language !== locale ? (
            <details open={preview.original}>
              <summary className="cursor-pointer">{l("Oryginał", "Original article")}</summary>
              <strong lang={item.language}>{current.title}</strong>
              <p lang={item.language}>{current.summary}</p>
            </details>
          ) : context && <p>{context}</p>}
          {detail?.previous && (
            <details>
              <summary className="cursor-pointer">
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
              <a key={v.url} className="text-sm underline" href={v.url} target="_blank" rel="noopener noreferrer">
                {v.name} <ExternalLink className="inline size-3" />
              </a>
            ))}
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

function readingAnchor() {
  const element = Array.from(document.querySelectorAll("article[id^=story-]")).find(
    (e) => e.getBoundingClientRect().bottom > 100 && e.getBoundingClientRect().top < window.innerHeight,
  );
  return element ? { id: element.id, top: element.getBoundingClientRect().top } : null;
}

export function Today({ initial, today, panel, stream }: { stream?: StreamedBrief; initial: TodayPage; today: string; panel: DigestRunPanelProps }) {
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
  const onLoad = useCallback((value: Brief | null) => {
    restore.current = readingAnchor();
    setBrief(value);
  }, []);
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
  const previews = page.items.map((item) => previewFor(item, locale, edition));
  const featured = page.featured ? Math.min(3, page.items.length) : 0;
  const render = (i: Item, index: number) => {
    const preview = previews[index];
    const { description, impact } = preview;
    const inlineImpact = index < featured && !!impact && description.length + impact.length <= 240 &&
      !previews.slice(0, index).some((p) => p.impact === impact && p.description.length + impact.length <= 240);
    return (
      <Story
        key={i.news_item_id + i.digest_run_id}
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
  const date = new Intl.DateTimeFormat(localeTag(locale), {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Warsaw",
  }).format(new Date(page.date + "T12:00Z"));
  return (
    <>
      <DigestRunPanel
        {...panel}
        onBriefReady={stream ? onBriefReady : undefined}
        key={panel.initialRun?.id + ":" + panel.initialRun?.status + ":" + briefStatus}
        failures={page.failures}
        heading={
          <>
            <h1 className="text-lg font-semibold md:text-xl">
              {page.date === today ? l("Dzisiaj · ", "Today · ") : ""}
              {date}
            </h1>
            <p className="text-xs text-muted-foreground">
              {l("Wydanie", "Edition")} {time(page.until)} · {l("Wydarzenia", "Stories")} {page.dayTotal}
            </p>
          </>
        }
      />
      {pending && (
        <button
          className="sticky top-16 z-10 rounded-full bg-primary px-4 py-2 text-primary-foreground"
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
      {page.featured && page.dayTotal > 0 && (
        <section className="mt-5" aria-labelledby="top-stories">
          <div>
            <h2 id="top-stories" className="text-sm font-bold uppercase tracking-wider">
              {l("Najważniejsze", "Top stories")}
            </h2>
            {page.items.slice(0, featured).map(render)}
          </div>
          <Suspense fallback={<p role="status">{l("Podsumowanie w przygotowaniu.", "Preparing summary.")}</p>}>
            {read?.version === version && (
              <BriefSlot
                read={read}
                total={page.dayTotal}
                active={panel.initialRun?.id === version && ["running", "queued"].includes(panel.initialRun.status)}
                onLoad={onLoad}
                retry={() => reload(version, read.revision)}
              />
            )}
          </Suspense>
        </section>
      )}
      <div ref={filterBar} className="mt-4 scroll-mt-20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!page.featured ? (
            <h2 className="font-semibold">
              {l("Wyniki", "Results")} · {page.total}
            </h2>
          ) : (
            page.total > 3 && <h2 className="font-semibold">{l("Pozostałe wydarzenia", "Other stories")}</h2>
          )}
          <button
            className="ml-auto flex items-center gap-2 py-2 text-sm text-primary"
            aria-expanded={moreFilters}
            onClick={() => setMoreFilters(!moreFilters)}
          >
            <SlidersHorizontal size={16} />
            {l("Filtry", "Filters")}
          </button>
        </div>
        <div className="my-2 flex flex-wrap items-center gap-1 [&_button]:px-2 [&_button]:text-xs">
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
          {!page.firstVisit && (
            <>
              {option("change", "new", l("Nowe", "New"))}
              {option("change", "updated", l("Aktualizacje", "Updates"))}
            </>
          )}
          {!moreFilters && extra.filter(([key, value]) => filters[key] === value).map((args) => option(...args))}
        </div>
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
      <footer className="mt-6 flex justify-between text-sm underline">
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
