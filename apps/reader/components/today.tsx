"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { DigestBriefCard } from "./digest-brief";
import { NewsNoteAction } from "./news-note-action";
import { useLocalize, useReaderLocale } from "./reader-locale-provider";
import { TodaySources } from "./today-sources";
import type { TodayPage, todayDetails } from "@/lib/today";
import type { getLatestDigestBrief } from "@/lib/digest-brief";
import { localeTag } from "@/lib/reader-locale";
import { READER_FEEDS } from "@/lib/feed-categories";

type Item = TodayPage["items"][number];
type Detail = NonNullable<Awaited<ReturnType<typeof todayDetails>>>;
type Brief = Awaited<ReturnType<typeof getLatestDigestBrief>>;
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

function Story({
  item,
  featured,
  highlight,
  onPatch,
}: {
  item: Item;
  featured: boolean;
  highlight?: import("@/lib/digest-brief").DigestBriefHighlight;
  onPatch: (value: Partial<Item>) => void;
}) {
  const l = useLocalize(),
    feedLabel = useFeedLabel();
  const [detail, setDetail] = useState<Detail>();
  const [open, setOpen] = useState(false);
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
  const pl = useReaderLocale() === "pl";
  const translated = pl ? item.translation : null;
  const fact = pl && highlight && !item.limited ? highlight.whatHappened : null;
  const impact = fact && highlight?.whyItMatters;
  const saveLabel = item.saved ? l("Usuń zakładkę", "Remove bookmark") : l("Zapisz", "Save");
  const change = {
    new: l("Nowe", "New"),
    updated: l("Aktualizacja", "Updated"),
    earlier: l("Wcześniej", "Earlier"),
    source: l("Doszło źródło", "New source"),
  }[item.change];
  const current = detail?.current;
  const variants = current?.variants ?? [];
  const sources = new Map(variants.filter((v) => v.readerSourceId).map((v) => [v.readerSourceId!, v.name]));
  return (
    <article id={"story-" + item.news_item_id} className="scroll-mt-24 border-b py-3 [overflow-wrap:anywhere]">
      <div className="flex items-start gap-1">
        <button
          className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className="text-xs text-muted-foreground">
            {!item.article_date ? l("Dodano ", "Added ") : ""}
            {time(item.article_date || item.first)} · {feedLabel(item.feed)} · {change}
            {item.tags.kind === "poll"
              ? l(" · Sondaż", " · Poll")
              : item.tags.kind
                ? l(" · Komentarz", " · Opinion")
                : ""}
          </span>
          <span className={featured ? "font-semibold leading-tight md:text-xl" : "font-medium leading-snug"}>
            {translated?.title ?? item.title}
          </span>
          {featured && (impact || translated || item.summary !== item.title) && (
            <span className="line-clamp-2 text-sm text-muted-foreground">
              {impact || translated?.summary || item.summary}
            </span>
          )}
          <span className="text-xs text-muted-foreground">
            {item.source} ·{" "}
            {item.limited
              ? l("Ograniczony materiał", "Limited evidence")
              : l("Źródła", "Sources") + " " + item.sourceCount}
          </span>
        </button>
        <button
          className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted"
          aria-label={saveLabel}
          title={saveLabel}
          aria-pressed={item.saved}
          disabled={pending}
          onClick={() => patch("state", { action: "saved", enabled: !item.saved }, { saved: !item.saved })}
        >
          <Bookmark className="size-5" fill={item.saved ? "currentColor" : "none"} />
        </button>
        <button
          className="grid size-9 shrink-0 place-items-center"
          aria-expanded={open}
          aria-label={l("Treść i akcje", "Details and actions")}
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
      </div>
      {open && !current && !message && <p role="status">{l("Wczytuję…", "Loading…")}</p>}
      {open && current && (
        <div className="mt-3 grid gap-3 rounded-xl bg-muted/40 p-3">
          {fact && <p>{fact}</p>}
          {impact && <p>{impact}</p>}
          {translated && (
            <>
              {!fact && <p>{translated.summary}</p>}
              <strong lang={item.language}>{current.title}</strong>
            </>
          )}
          {pl && item.language === "en" && !translated && !fact && (
            <p className="text-sm text-muted-foreground">
              {item.translating ? "Polski opis w przygotowaniu" : "Opis niedostępny"}
            </p>
          )}
          <p lang={item.language}>{current.summary}</p>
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

export function Today({ initial, today, briefStatus }: { initial: TodayPage; today: string; briefStatus: string }) {
  const l = useLocalize(),
    locale = useReaderLocale(),
    feed = useFeedLabel();
  const [page, setPage] = useState(initial);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<TodayPage | null>(null);
  const [brief, setBrief] = useState<Brief>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    function update() {
      setRevision((v) => v + 1);
    }
    window.addEventListener("reader-brief-ready", update);
    return () => window.removeEventListener("reader-brief-ready", update);
  }, []);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState<{ anchor: string; page: TodayPage; filters: Record<string, string> } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const since = useRef(initial.since);
  const first = useRef(initial.firstVisit);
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
    const c = new AbortController();
    fetch("/api/today?brief=1&version=" + version, { signal: c.signal })
      .then((r) => r.json())
      .then(setBrief)
      .catch(() => {});
    return () => c.abort();
  }, [version, briefStatus, revision]);
  useEffect(() => {
    if (initial.version === version || pending?.version === initial.version) return;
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
        if (
          window.scrollY > 100 ||
          document.querySelector("article [aria-expanded=true]") ||
          Object.keys(filters).length
        )
          setPending(fresh);
        else {
          setPage(fresh);
          setPending(null);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true);
      });
    return () => c.abort();
  }, [initial.version, version, filters, pending?.version]);
  async function load(next: Record<string, string>, append = false) {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError(false);
    try {
      const params = new URLSearchParams(
        append ? { cursor: page.cursor! } : { ...next, version, since: since.current ?? "" },
      );
      const result = await fetch("/api/today?" + params, { signal: c.signal });
      if (!result.ok) throw Error();
      const update: TodayPage = await result.json();
      if (c.signal.aborted) return;
      setPage(append ? { ...page, cursor: update.cursor, items: [...page.items, ...update.items] } : update);
      setFilters(next);
    } catch {
      if (!c.signal.aborted) setError(true);
    } finally {
      if (!c.signal.aborted) setBusy(false);
    }
  }
  const render = (i: Item, featured = false) => (
    <Story
      key={i.news_item_id + i.digest_run_id}
      featured={featured}
      highlight={
        brief?.brief.generationKind === "ai" && brief.brief.digestRunId === i.digest_run_id && i.sourceCount === 1
          ? brief.brief.highlights.find(
              (h) =>
                h.newsItemId === i.news_item_id &&
                h.source === i.source &&
                h.title === i.title &&
                h.sourceUrl &&
                h.whatHappened !== i.title,
            )
          : undefined
      }
      item={{ ...i, ...overrides.current.get(i.news_item_id) }}
      onPatch={(changes) => {
        overrides.current.set(i.news_item_id, { ...overrides.current.get(i.news_item_id), ...changes });
        setPage((p) => ({ ...p }));
      }}
    />
  );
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
  const coverage = brief
    ? new Set([
        ...brief.brief.highlights.map((h) => h.newsItemId),
        ...brief.brief.sections.flatMap((s) => s.paragraphs.flatMap((p) => p.references.map((r) => r.newsItemId))),
        ...brief.brief.watchlist.flatMap((w) => w.references.map((r) => r.newsItemId)),
      ]).size
    : 0;
  const date = new Intl.DateTimeFormat(localeTag(locale), {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Warsaw",
  }).format(new Date(page.date + "T12:00Z"));
  return (
    <>
      <header className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">
            {page.date === today ? l("Dzisiaj · ", "Today · ") : ""}
            {date}
          </h1>
          <p className="text-xs text-muted-foreground">
            {l("Ostatnia publikacja", "Last published")} {time(page.until)} · {page.dayTotal} {l("wydarzeń", "stories")}
          </p>
        </div>
        <TodaySources />
      </header>
      {pending && (
        <button
          className="sticky top-16 z-10 rounded-full bg-primary px-4 py-2 text-primary-foreground"
          onClick={async () => {
            const anchor = Array.from(document.querySelectorAll("article[id^=story-]")).find(
              (e) => e.getBoundingClientRect().bottom > 100,
            )?.id;
            controller.current?.abort();
            setBusy(false);
            setBack({ anchor: anchor ?? "", page, filters });
            setFilters({});
            setPending(null);
            setPage(pending);
            window.scrollTo(0, 0);
          }}
        >
          {l("Pokaż", "Show")} {pending.counts.new} {l("nowych i", "new and")} {pending.counts.updated}{" "}
          {l("zmian", "updates")}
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
            setPending(page);
            setBack(null);
            requestAnimationFrame(() => document.getElementById(back.anchor)?.scrollIntoView());
          }}
        >
          {l("Wróć do lektury", "Return to story")}
        </button>
      )}
      {page.featured && (
        <section className="mt-5">
          <h2 className="text-sm font-bold uppercase tracking-wider">{l("Najważniejsze", "Top stories")}</h2>
          {page.items.slice(0, 3).map((i) => render(i, true))}
        </section>
      )}
      <div className="my-4 flex flex-wrap items-center gap-2">
        <span className="w-full text-sm text-muted-foreground">
          {first.current
            ? l("Pierwszy przegląd dnia", "First visit today")
            : l("Od ostatniej wizyty", "Since last visit")}
        </span>
        {option("change", "new", l("Nowe", "New"))}
        {option("change", "updated", l("Aktualizacje", "Updates"))}
        <button className={chip} aria-pressed={!Object.keys(filters).length} onClick={() => load({})}>
          {l("Cały dzień", "Full day")} {page.dayTotal}
        </button>
      </div>
      {page.featured && brief?.brief.digestRunId === version && (
        <details className="my-5 rounded-xl border p-3">
          <summary className="cursor-pointer font-medium">
            {brief.brief.scope === "day"
              ? l("Podsumowanie dnia", "Daily summary") + " " + coverage + "/" + page.dayTotal
              : l("Podsumowanie ostatniego pobrania", "Latest briefing")}{" "}
            · {time(page.until)} · {brief.brief.readingTimeMinutes} min
            <span className="mt-1 line-clamp-2 text-sm font-normal text-muted-foreground">{brief.brief.summary}</span>
          </summary>
          <DigestBriefCard {...brief} />
        </details>
      )}
      <h2 className="mb-3 text-lg font-semibold">{l("Wszystkie wydarzenia", "All stories")}</h2>
      <div className="flex flex-wrap gap-2">
        {option("tag", "poland", l("Polska", "Poland"))}
        {option("tag", "eu", l("UE", "EU"))}
        {option("tag", "politics", l("Polityka", "Politics"))}
        {READER_FEEDS.slice(1).map((f) => option("feed", f.id, feed(f.id)))}
      </div>
      <div className="my-3 flex flex-wrap gap-2">
        {option("sort", "latest", l("Najnowsze", "Latest"), false)}
        {option("sort", "top", l("Najważniejsze", "Most important"), false)}
      </div>
      <section aria-busy={busy}>{page.items.slice(page.featured ? 3 : 0).map((i) => render(i))}</section>
      <p role="status" className="py-3 text-sm text-muted-foreground">
        {l("Pokazano", "Showing")} {page.items.length} / {page.total}
      </p>
      {error && <p role="alert">{l("Nie udało się pobrać zestawu.", "Could not load stories.")}</p>}
      {page.cursor && (
        <button className={chip} disabled={busy} onClick={() => load(filters, true)}>
          {l("Pokaż więcej", "Load more")}
        </button>
      )}
      {page.failures.length > 0 && (
        <details className="my-4 text-sm">
          <summary className="cursor-pointer">
            {l("Niedostępne źródła", "Unavailable sources")} ({page.failures.length})
          </summary>
          {page.failures.join(", ")}
        </details>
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
