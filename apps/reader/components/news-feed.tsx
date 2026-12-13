"use client";

import { CheckCheck, EyeOff, Inbox, Loader2, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { NewsFeedSection } from "@/components/news-feed-section";
import { useLocalize } from "@/components/reader-locale-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { READER_FEEDS, type ReaderFeedId } from "@/lib/feed-categories";
import type { ReaderFeedPage, ReaderListItem } from "@/lib/reader-feed";
import { FEED_PERIODS, FEED_SORTS, type FeedPeriod, type FeedSort } from "@/lib/reader-feed-ranking";
import { READER_VIEWS, type ReaderViewId } from "@/lib/reader-feed-filters";
import type { FeedbackReason, FeedbackSentiment } from "@/lib/reader-feedback";
import {
  NEWS_LIST_STATE_STORAGE_KEY,
  newsListHref,
  normalizeNewsListHref,
  rememberNewsListHref,
} from "@/lib/news-navigation";
import { cn } from "@/lib/utils";

type NewsFeedProps = {
  deferCards: boolean;
  account:string;
  initialFeed: ReaderFeedId;
  initialPage: ReaderFeedPage;
  initialPeriod: FeedPeriod;
  initialSort: FeedSort;
  initialView: ReaderViewId;
};

type FeedSelection = {
  feed: ReaderFeedId;
  period: FeedPeriod;
  sort: FeedSort;
  view: ReaderViewId;
};

type StoredFeedState = {
  filtersOpen: boolean;
  href: string;
  moreExpanded: boolean;
  account:string;
  context: Pick<ReaderFeedPage, "rankedAt" | "rankingContextId" | "previousVisitAt">;
  cursors: string[];
  exposed: string[];
  anchor?: { id: string; top: number; index: number };
  scrollY: number;
  selection: FeedSelection;
};

const SORT_LABELS: Record<FeedSort, readonly [string, string]> = {
  "for-you": ["Dla Ciebie", "For you"],
  latest: ["Najnowsze", "Latest"],
  top: ["Najważniejsze", "Top"],
};

const PERIOD_LABELS: Record<FeedPeriod, readonly [string, string]> = {
  history: ["Historia", "History"],
  latest: ["Ostatni digest", "Latest digest"],
  "since-visit": ["Od ostatniej wizyty", "Since last visit"],
};

const FEED_LABELS: Record<ReaderFeedId, readonly [string, string]> = {
  all: ["Wszystkie", "All"],
  geopolitics: ["Geopolityka", "Geopolitics"],
  business: ["Biznes", "Business"],
  ai: ["AI", "AI"],
  software: ["Oprogramowanie", "Software"],
  security: ["Bezpieczeństwo", "Security"],
};

const VIEW_LABELS: Record<ReaderViewId, readonly [string, string]> = {
  all: ["Wszystkie", "All"],
  unread: ["Nieprzeczytane", "Unread"],
  saved: ["Zapisane", "Saved"],
  archived: ["Archiwum", "Archive"],
};

const VISIBLE_READER_VIEWS = READER_VIEWS.filter((view) => view.id !== "archived");

function pageItems(page: ReaderFeedPage) {
  return [page.grouped.top, page.grouped.actionable, page.grouped.worthKnowing, page.grouped.more].flat();
}

function sourceAttributionMetadata(item: ReaderListItem, openedUrl = item.sourceUrl) {
  const source = item.sourceVariants.find((variant) => variant.url === openedUrl)
    || item.sourceVariants.find((variant) => variant.url === item.sourceUrl)
    || item.sourceVariants[0];
  return {
    readerSourceId: source?.readerSourceId ?? null,
    sourceUrl: source?.sourceFeedUrl ?? openedUrl,
  };
}

function readStoredFeedState(href: string): StoredFeedState | null {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(NEWS_LIST_STATE_STORAGE_KEY) || "null") as Partial<StoredFeedState> | null;
    return parsed?.href === href
      && typeof parsed.filtersOpen === "boolean"
      && typeof parsed.moreExpanded === "boolean"
      && typeof parsed.scrollY === "number"
      && Array.isArray(parsed.cursors) && parsed.cursors.every(value => typeof value === "string")
      && Array.isArray(parsed.exposed) && parsed.context?.rankingContextId
      && Boolean(parsed.selection)
      ? parsed as StoredFeedState
      : null;
  } catch {
    return null;
  }
}

function storeFeedState(state: StoredFeedState) {
  try {
    window.sessionStorage.setItem(NEWS_LIST_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The feed still works when private browsing or storage limits block persistence.
  }
}

async function apiBatchRead(itemIds: string[]) {
  return fetch("/api/news-items/state", {
    body: JSON.stringify({ action: "read", enabled: true, itemIds }),
    headers: { "Content-Type": "application/json" },
    method: "PATCH",
  });
}

function sendEvents(events: Array<Record<string, unknown>>) {
  if (!events.length) return Promise.resolve();
  return fetch("/api/feed-events", {
    body: JSON.stringify({ events }),
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    method: "POST",
  }).then(() => undefined).catch(() => undefined);
}

export function NewsFeed({
  deferCards,
  account,
  initialFeed,
  initialPage,
  initialPeriod,
  initialSort,
  initialView,
}: NewsFeedProps) {
  const l = useLocalize();
  const [selection, setSelection] = useState<FeedSelection>({
    feed: initialFeed,
    period: initialPeriod,
    sort: initialSort,
    view: initialView,
  });
  const [page, setPage] = useState(initialPage);
  const [expandedList, setExpandedList] = useState(!deferCards);
  const boundary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = boundary.current;
    if (!node || expandedList) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setExpandedList(true);
    }, { rootMargin: "900px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [page, expandedList]);
  const [isLoading, setIsLoading] = useState(false);
  const [isMarkingRead, setIsMarkingRead] = useState(false);
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [canPersist, setCanPersist] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const restore = useRef<StoredFeedState["anchor"]>(undefined);
  const cursors = useRef<string[]>([]);
  const [windowStart, setWindowStart] = useState(0);
  const context = { rankedAt: page.rankedAt, rankingContextId: page.rankingContextId, previousVisitAt: page.previousVisitAt };
  const abortRef = useRef<AbortController | null>(null);
  const canPersistRef = useRef(false);
  const isLeavingRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const exposedRecommendationsRef = useRef<Set<string>>(new Set());
  const didRecordVisitRef = useRef(false);
  const items = useMemo(() => pageItems(page), [page]);
  const visibleItems = moreExpanded ? items : items.slice(0, items.length - page.grouped.more.length);
  const visibleUnreadItems = (expandedList ? visibleItems : visibleItems.slice(0,10)).filter((item) => !item.readAt && !item.archivedAt);
  const currentListHref = newsListHref(selection);
  const stateRef = useRef<StoredFeedState>({
    filtersOpen,
    href: currentListHref,
    moreExpanded,
    account, context, cursors: cursors.current, exposed: [...exposedRecommendationsRef.current],
    scrollY: 0,
    selection,
  });
  stateRef.current = {
    filtersOpen,
    href: currentListHref,
    moreExpanded,
    account, context, cursors: cursors.current, exposed: [...exposedRecommendationsRef.current],
    scrollY: typeof window === "undefined" ? 0 : window.scrollY,
    selection,
  };

  useEffect(() => {
    sessionIdRef.current ||= crypto.randomUUID();
    if (!didRecordVisitRef.current) {
      didRecordVisitRef.current = true;
      void fetch("/api/reader/visit", { method: "POST" });
    }
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    const href = normalizeNewsListHref(`${window.location.pathname}${window.location.search}`);
    rememberNewsListHref(href);
    const saved=readStoredFeedState(href);
    const stored=saved?.account===account?saved:null;

    if (stored) {
      if (stored.anchor || stored.scrollY) setExpandedList(true);
      restore.current = stored.anchor;
      const index = stored.anchor?.index ?? 0;
      const cursor = stored.cursors[index - 1];
      if (cursor) {
        exposedRecommendationsRef.current = new Set(stored.exposed);
        cursors.current = stored.cursors.slice(0, index);
        void loadFeed(selection, cursor, false, stored.context, index);
      }
      setMoreExpanded(stored.moreExpanded);
      setFiltersOpen(stored.filtersOpen);
    }

    let secondFrame: number | null = null;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (!stored?.anchor && stored?.scrollY) window.scrollTo({ top: stored.scrollY });
        canPersistRef.current = true;
        setCanPersist(true);
      });
      stateRef.current.scrollY = stored?.scrollY ?? window.scrollY;
    });

    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  useEffect(() => {
    if (!canPersist) return;
    if (isLoading) return;
    if (restore.current) {
      const { id, top } = restore.current;
      restore.current = undefined;
      const target = Array.from(document.querySelectorAll<HTMLElement>("[data-news-id]"))
        .find(node => node.dataset.newsId === id);
      if (target) window.scrollBy(0, target.getBoundingClientRect().top - top);
      else window.scrollTo(0, 0);
    }
    storeFeedState({ ...stateRef.current, scrollY: window.scrollY });
  }, [canPersist, filtersOpen, moreExpanded, page, selection,isLoading,error]);

  useEffect(() => {
    function rememberScrollPosition() {
      if (isLeavingRef.current) return;
      stateRef.current.scrollY = window.scrollY;
    }

    function persistBeforeNavigation(event: MouseEvent) {
      if (event.button !== 0 || event.defaultPrevented) return;
      const target = event.target;
      const anchor = target instanceof Element ? target.closest("a") : null;
      if (!anchor || anchor.target === "_blank" || !anchor.href) return;

      const targetUrl = new URL(anchor.href, window.location.href);
      if (targetUrl.origin !== window.location.origin || targetUrl.href === window.location.href) return;

      isLeavingRef.current = true;
      const card = anchor.closest<HTMLElement>("[data-news-id]") ??
        Array.from(document.querySelectorAll<HTMLElement>("[data-news-id]")).find(node => node.getBoundingClientRect().bottom > 0);
      const state = { ...stateRef.current, scrollY: window.scrollY, exposed: [...exposedRecommendationsRef.current],
        anchor: card ? { id: card.dataset.newsId!, top: card.getBoundingClientRect().top,
          index: Math.floor(Number(card.dataset.position) / 20) } : undefined };
      stateRef.current = state;
      storeFeedState(state);
    }

    window.addEventListener("scroll", rememberScrollPosition, { passive: true });
    document.addEventListener("click", persistBeforeNavigation, true);
    return () => {
      window.removeEventListener("scroll", rememberScrollPosition);
      document.removeEventListener("click", persistBeforeNavigation, true);
    };
  }, []);

  useEffect(() => () => {
    if (!isLeavingRef.current && canPersistRef.current && stateRef.current.href) {
      storeFeedState(stateRef.current);
    }
  }, []);

  function writeUrl(next: FeedSelection) {
    const href = newsListHref(next);
    window.history.replaceState(window.history.state, "", href);
    rememberNewsListHref(href);
  }

  async function loadFeed(next: FeedSelection, cursor: string | null = null, append = false, source = context, index = 0) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setIsLoading(true);

    try {
      const params = new URLSearchParams({
        feed: next.feed,
        period: next.period,
        sort: next.sort,
        view: next.view,
      });
      if (cursor) params.set("cursor", cursor);
      if (cursor) params.set("rankedAt", source.rankedAt);
      if (cursor) params.set("rankingContextId", source.rankingContextId);
      params.set("since", source.previousVisitAt ?? "");
      const response = await fetch(`/api/news-feed?${params}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.status === 409 && cursor) {
        restore.current = undefined;
        void loadFeed(next, null, false, source);
        return;
      }
      const payload = (await response.json().catch(() => null)) as ReaderFeedPage & { error?: string };
      if (!response.ok || !payload?.grouped) throw new Error(payload?.error || l("Nie udało się wczytać feedu.", "Could not load the feed."));

      if(controller.signal.aborted)return;
      if (append) {
        if (cursor) cursors.current = [...cursors.current, cursor];
        const ids = new Set(items.map(item => item.id));
        const appendedItems = pageItems(payload).filter(item => !ids.has(item.id));
        setPage((current) => ({
          ...payload,
          grouped: selection.sort==="latest"?{...current.grouped,top:[...current.grouped.top,...appendedItems]}:{ ...current.grouped, more: [...current.grouped.more, ...appendedItems] },
        }));
        setMoreExpanded(true);
      } else {
        cursors.current = cursors.current.slice(0, index);
        setWindowStart(index);
        setPage(payload);
        setSelection(next);
        writeUrl(next);
        setMoreExpanded(index > 0);
        if (!restore.current && windowStart > 0) window.scrollTo(0,0);
      }
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === "AbortError") return;
      setError(loadError instanceof Error ? loadError.message : l("Nie udało się wczytać feedu.", "Could not load the feed."));
    } finally {
      if (abortRef.current === controller) setIsLoading(false);
    }
  }

  function changeSelection(patch: Partial<FeedSelection>) {
    restore.current = undefined;
    const next = { ...selection, ...patch };
    void loadFeed(next);
  }

  function updateItem(itemId: string, updater: (item: ReaderListItem) => ReaderListItem) {
    setPage((current) => ({
      ...current,
      grouped: Object.fromEntries(
        Object.entries(current.grouped).map(([key, group]) => [
          key,
          group.map((item) => (item.id === itemId ? updater(item) : item)),
        ]),
      ) as ReaderFeedPage["grouped"],
    }));
  }

  function trackInteraction(
    eventType: string,
    item: ReaderListItem,
    rank: number,
    metadata?: Record<string, unknown>,
    interactionOrigin: "direct" | "bulk" | "automatic" = "direct",
  ) {
    if (!sessionIdRef.current) return;
    const event={
      eventType,
      feed: page.selection.feed,
      interactionOrigin,
      isExploration: item.isExploration,
      metadata,
      modelRank: item.modelRank,
      newsItemId: item.id,
      policyVersion: item.policyVersion,
      rank,
      rankingContextId: page.rankingContextId,
      rankScore: item.rankScore,
      recommendationReasons: item.rankingReasons,
      scoreComponents: item.rankingScoreComponents,
      sessionId: sessionIdRef.current,
      sortMode: page.selection.sort,
      storyClusterId: item.storyClusterId,
    };
    if(interactionOrigin==="bulk")return event;
    void sendEvents([event]);
  }

  function trackExposure(item: ReaderListItem, rank: number) {
    if (!item.storyClusterId || restore.current) return;
    const key = `${page.rankingContextId}:${item.storyClusterId}`;
    if (exposedRecommendationsRef.current.has(key)) return;
    exposedRecommendationsRef.current.add(key);
    trackInteraction("impression", item, rank);
  }

  function updateItemState(
    itemId: string,
    state: Pick<ReaderListItem, "archivedAt" | "readAt" | "savedAt">,
  ) {
    const previous = items.find((item) => item.id === itemId);
    updateItem(itemId, (item) => ({ ...item, ...state }));
    if (!previous || !sessionIdRef.current) return;
    const eventType = !previous.savedAt && state.savedAt
      ? "save"
      : !previous.readAt && state.readAt
        ? "read"
        : !previous.archivedAt && state.archivedAt
          ? "archive"
          : null;
    if (eventType) trackInteraction(eventType, previous, items.indexOf(previous));
  }

  function updateFeedback(
    itemId: string,
    feedback: FeedbackSentiment | null,
    reason: FeedbackReason | null,
  ) {
    const previous = items.find((item) => item.id === itemId);
    updateItem(itemId, (item) => ({ ...item, feedback, feedbackReason: reason }));
    if (previous) {
      trackInteraction("feedback", previous, items.indexOf(previous), {
        feedback,
        reason,
        ...(reason === "source" ? sourceAttributionMetadata(previous) : {}),
      });
    }
  }

  async function markVisibleAsRead() {
    if (isMarkingRead || !visibleUnreadItems.length) return;
    const readAt = new Date().toISOString();
    setIsMarkingRead(true);
    setError(null);
    try {
      for(let offset=0;offset<visibleUnreadItems.length;offset+=100){
        const batch=visibleUnreadItems.slice(offset,offset+100);
        const response=await apiBatchRead(batch.map(item=>item.id));
        const payload=await response.json();
        const ids=new Set<string>(payload.confirmed??[]);
        setPage(current=>({...current,grouped:Object.fromEntries(Object.entries(current.grouped).map(([key,rows])=>[
          key,rows.map(item=>ids.has(item.id)&&!item.readAt?{...item,readAt}:item)
        ])) as ReaderFeedPage["grouped"]}));
        const events=batch.flatMap(item=>ids.has(item.id)?trackInteraction("read",item,items.indexOf(item),undefined,"bulk")??[]:[]);
        for(let i=0;i<events.length;i+=100) void sendEvents(events.slice(i,i+100));
        if(!response.ok||!payload.ok)throw Error(l("Nie zapisano całej partii.","Some stories were not saved."));
      }
    } catch (markError) {
      setError(markError instanceof Error ? markError.message : l("Nie udało się oznaczyć materiałów jako przeczytane.", "Could not mark stories as read."));
    } finally {
      setIsMarkingRead(false);
    }
  }

  const moreItems = moreExpanded ? page.grouped.more : [];
  function visibleGroup(group: ReaderListItem[], offset: number) {
    return expandedList ? group : group.slice(0, Math.max(0, 10 - offset));
  }
  const rankStart = windowStart * 20;
  const actionableOffset = rankStart + page.grouped.top.length;
  const worthOffset = actionableOffset + page.grouped.actionable.length;
  const moreOffset = worthOffset + page.grouped.worthKnowing.length;

  return (
    <>
      <section className="sticky top-14 z-40 -mx-4 grid gap-3 border-y bg-background/96 p-3 backdrop-blur-xl md:static md:mx-0 md:rounded-2xl md:border md:bg-card/75 md:p-4 md:shadow-sm" aria-label={l("Sterowanie listą newsów", "News feed controls")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="hidden size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground md:flex">
              <SlidersHorizontal className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">{l("Twój feed", "Your feed")}</h2>
              <p className="text-xs text-muted-foreground">{l(`${items.length} materiałów w tym widoku`, `${items.length} stories in this view`)}</p>
            </div>
          </div>
          <Button
            type="button"
            variant={filtersOpen ? "secondary" : "outline"}
            size="lg"
            className="md:hidden"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((value) => !value)}
          >
            <SlidersHorizontal aria-hidden="true" />
            {l("Filtry", "Filters")}
          </Button>
          <div className="hidden flex-wrap items-center gap-1.5 md:flex">
            <Button type="button" variant={selection.view === "unread" ? "secondary" : "outline"} size="sm" onClick={() => changeSelection({ view: selection.view === "unread" ? "all" : "unread" })}>
              <EyeOff aria-hidden="true" /> {selection.view === "unread" ? l("Tylko nieprzeczytane", "Unread only") : l("Ukryj przeczytane", "Hide read")}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={isMarkingRead || !visibleUnreadItems.length} onClick={() => void markVisibleAsRead()}>
              {isMarkingRead ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CheckCheck aria-hidden="true" />} {l("Oznacz przeczytane", "Mark as read")}
            </Button>
          </div>
        </div>

        <div className={cn(filtersOpen ? "grid" : "hidden", "gap-3 md:grid")}>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-muted/35 p-1" aria-label={l("Sortowanie newsów", "News sorting")}>
            {FEED_SORTS.map((sort) => (
              <Button key={sort} type="button" size="sm" variant={selection.sort === sort ? "default" : "ghost"} onClick={() => changeSelection({ sort })}>
                {l(SORT_LABELS[sort][0], SORT_LABELS[sort][1])}
              </Button>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {l("Kategoria", "Category")}
            <select
              className="h-9 w-full rounded-lg border bg-background px-2.5 text-sm font-medium text-foreground outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/25"
              value={selection.feed}
              onChange={(event) => changeSelection({ feed: event.target.value as ReaderFeedId })}
            >
              {READER_FEEDS.map((feed) => (
                <option key={feed.id} value={feed.id}>{l(FEED_LABELS[feed.id][0], FEED_LABELS[feed.id][1])} ({page.feedCounts[feed.id] || 0})</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {l("Status", "Status")}
            <select
              className="h-9 w-full rounded-lg border bg-background px-2.5 text-sm font-medium text-foreground outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/25"
              value={selection.view}
              onChange={(event) => changeSelection({ view: event.target.value as ReaderViewId })}
            >
              {VISIBLE_READER_VIEWS.map((view) => (
                <option key={view.id} value={view.id}>{l(VIEW_LABELS[view.id][0], VIEW_LABELS[view.id][1])}{page.selection.view!=="saved" || view.id==="saved" ? " ("+(page.viewCounts[view.id] || 0)+")" : ""}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {l("Okres", "Period")}
            <select
              className="h-9 w-full rounded-lg border bg-background px-2.5 text-sm font-medium text-foreground outline-none transition focus:border-ring focus:ring-3 focus:ring-ring/25"
              value={selection.period}
              onChange={(event) => changeSelection({ period: event.target.value as FeedPeriod })}
            >
              {FEED_PERIODS.map((period) => (
                <option key={period} value={period}>{l(PERIOD_LABELS[period][0], PERIOD_LABELS[period][1])}</option>
              ))}
            </select>
          </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 md:hidden">
            <Button type="button" variant={selection.view === "unread" ? "secondary" : "outline"} size="sm" onClick={() => changeSelection({ view: selection.view === "unread" ? "all" : "unread" })}>
              <EyeOff aria-hidden="true" /> {selection.view === "unread" ? l("Tylko nieprzeczytane", "Unread only") : l("Ukryj przeczytane", "Hide read")}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={isMarkingRead || !visibleUnreadItems.length} onClick={() => void markVisibleAsRead()}>
              {isMarkingRead ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CheckCheck aria-hidden="true" />} {l("Oznacz przeczytane", "Mark as read")}
            </Button>
          </div>
        </div>

        {isLoading || error ? (
          <div>
            {isLoading ? <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" role="status"><Loader2 className="size-3 animate-spin" aria-hidden="true" />{l("Aktualizuję feed…", "Updating feed…")}</span> : null}
            {error ? <span className="text-xs text-destructive" role="alert">{error}</span> : null}
          </div>
        ) : null}
      </section>

      {windowStart > 0 && <Button type="button" disabled={isLoading} variant="outline"
        onClick={() => void loadFeed(selection, cursors.current[windowStart - 2] ?? null, false, context, windowStart - 1)}>
        {l("Wczytaj poprzednie", "Load previous")}
      </Button>}
      <p role="status" className="text-sm text-muted-foreground">{l("Pokazano","Showing")} {items.length} {l("z","of")} {page.totalCount}</p>
      <div className={cn("grid gap-4 transition-opacity", isLoading && "pointer-events-none opacity-60")}>
        {items.length ? (
          <>
            <NewsFeedSection exposureContextId={page.rankingContextId} label={selection.sort==="latest"?l("Najnowsze","Latest"):l("Najważniejsze", "Top stories")} items={visibleGroup(page.grouped.top, 0)} rankOffset={rankStart} returnHref={currentListHref} onExposure={trackExposure} onFeedbackChange={updateFeedback} onItemStateChange={updateItemState} onFastRead={(item, rank) => trackInteraction("fast_read", item, rank)} onSourceOpen={(item, rank, sourceUrl) => trackInteraction("source_open", item, rank, sourceAttributionMetadata(item, sourceUrl))} />
            <NewsFeedSection exposureContextId={page.rankingContextId} label={l("Do działania", "Actionable")} items={visibleGroup(page.grouped.actionable, page.grouped.top.length)} rankOffset={actionableOffset} returnHref={currentListHref} onExposure={trackExposure} onFeedbackChange={updateFeedback} onItemStateChange={updateItemState} onFastRead={(item, rank) => trackInteraction("fast_read", item, rank)} onSourceOpen={(item, rank, sourceUrl) => trackInteraction("source_open", item, rank, sourceAttributionMetadata(item, sourceUrl))} />
            <NewsFeedSection exposureContextId={page.rankingContextId} label={l("Warto wiedzieć", "Worth knowing")} items={visibleGroup(page.grouped.worthKnowing, worthOffset - rankStart)} rankOffset={worthOffset} returnHref={currentListHref} onExposure={trackExposure} onFeedbackChange={updateFeedback} onItemStateChange={updateItemState} onFastRead={(item, rank) => trackInteraction("fast_read", item, rank)} onSourceOpen={(item, rank, sourceUrl) => trackInteraction("source_open", item, rank, sourceAttributionMetadata(item, sourceUrl))} />
            {!expandedList && moreOffset - rankStart > 10 && (
              <Button ref={boundary} type="button" variant="outline" onClick={() => setExpandedList(true)}>
                {l("Pokaż dalsze pozycje", "Show remaining items")}
              </Button>
            )}
            {page.grouped.more.length ? (
              <section className="grid gap-2">
                <Button type="button" variant="outline" onClick={() => { setExpandedList(true); setMoreExpanded((value) => !value); }}>{moreExpanded ? l("Ukryj pozostałe", "Hide remaining") : l(`Pokaż jeszcze ${page.grouped.more.length}`, `Show ${page.grouped.more.length} more`)}</Button>
                <NewsFeedSection exposureContextId={page.rankingContextId} label={l("Pozostałe", "More")} items={moreItems} rankOffset={moreOffset} returnHref={currentListHref} onExposure={trackExposure} onFeedbackChange={updateFeedback} onItemStateChange={updateItemState} onFastRead={(item, rank) => trackInteraction("fast_read", item, rank)} onSourceOpen={(item, rank, sourceUrl) => trackInteraction("source_open", item, rank, sourceAttributionMetadata(item, sourceUrl))} />
              </section>
            ) : null}
            {page.nextCursor ? <Button type="button" variant="outline" disabled={isLoading} onClick={() => { setExpandedList(true); void loadFeed(selection, page.nextCursor, true); }}>{l("Wczytaj więcej", "Load more")}</Button> : null}
          </>
        ) : (
          <Card><CardContent className="flex items-center gap-3 text-muted-foreground"><Inbox className="size-5" aria-hidden="true" /><p className="text-sm">{l("Brak materiałów pasujących do tego widoku.", "No stories match this view.")}</p></CardContent></Card>
        )}
      </div>
    </>
  );
}
