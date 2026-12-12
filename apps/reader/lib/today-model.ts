import type { Database } from "./database.types";
import { readerFeedForCategory } from "./feed-categories";
import { publicAffairs } from "./public-affairs";

export type Publication = Omit<
  Database["public"]["Tables"]["digest_publications"]["Row"],
  "card" | "position" | "brief_input" | "translation_key"
> & {
  language?: string;
  translation_key?: string | null;
  title: string;
  summary: string;
  source: string;
  limited: boolean;
  sources: string[];
};
type Change = "new" | "updated" | "earlier" | "source";
export type DayStory = Publication & {
  first: string;
  changed: string | null;
  change: Change;
  prior: string | null;
  feed: string;
  tags: ReturnType<typeof publicAffairs>;
};
export type DayFilter = { change?: string; feed?: string; tag?: string; sort?: string; offset?: number };

export function mergeDay(rows: Publication[], date: string, since: string | null) {
  const previous = new Map<string, Publication>();
  const merged = new Map<string, DayStory>();
  const after = (at: string) => !since || Date.parse(at) > Date.parse(since);
  for (const row of [...rows].sort(
    (a, b) => Date.parse(a.published_at) - Date.parse(b.published_at) || a.digest_run_id.localeCompare(b.digest_run_id),
  )) {
    const id = row.story_cluster_id;
    const prev = previous.get(id);
    previous.set(id, row);
    if (row.report_date !== date) continue;
    const current = merged.get(id);
    const changed = prev && prev.content_hash !== row.content_hash;
    const extra = prev && row.sources.some((s) => !prev.sources.includes(s));
    let change: Change = current?.change ?? "earlier";
    if (!prev && after(row.published_at)) change = "new";
    else if (after(row.published_at) && change !== "new") {
      if (changed) change = "updated";
      else if (extra && change !== "updated") change = "source";
    }
    merged.set(id, {
      ...row,
      change,
      first: current?.first ?? row.published_at,
      changed: changed || extra ? row.published_at : (current?.changed ?? null),
      prior: changed || extra ? prev!.digest_run_id : (current?.prior ?? null),
      feed: readerFeedForCategory(row.category),
      tags: publicAffairs(row.title + " " + row.summary),
    });
  }
  return [...merged.values()];
}

const matchesChange = (s: DayStory, c?: string) =>
  !c || c === "all" || s.change === c || (c === "updated" && s.change === "source");
const matchesTag = (s: DayStory, t?: string) =>
  !t || t === "all" || ((t === "poland" || t === "eu" || t === "politics") && s.tags[t]);
const matchesFeed = (s: DayStory, f?: string) => !f || f === "all" || s.feed === f;
const byImportance = (a: DayStory, b: DayStory) =>
  b.score - a.score || a.story_cluster_id.localeCompare(b.story_cluster_id);

export function dayPage(stories: DayStory[], filter: DayFilter, weights: Record<string, number>) {
  const counts: Record<string, number> = {};
  for (const c of ["all", "new", "updated"])
    counts[c] = stories.filter(
      (s) => matchesChange(s, c) && matchesTag(s, filter.tag) && matchesFeed(s, filter.feed),
    ).length;
  const subset = stories.filter((s) => matchesChange(s, filter.change));
  for (const t of ["poland", "eu", "politics"])
    counts[t] = subset.filter((s) => matchesFeed(s, filter.feed) && matchesTag(s, t)).length;
  for (const s of subset) if (matchesTag(s, filter.tag)) counts[s.feed] = (counts[s.feed] ?? 0) + 1;
  const ordered = subset.filter((s) => matchesTag(s, filter.tag) && matchesFeed(s, filter.feed)).sort(byImportance);
  const featured = ![filter.change, filter.feed, filter.tag, filter.sort].some((v) => v && v !== "all");
  if (filter.sort === "latest") {
    const timestamp = (s: DayStory) => Date.parse(s.article_date || s.first);
    ordered.sort(
      (a, b) =>
        timestamp(b) - timestamp(a) ||
        Date.parse(b.first) - Date.parse(a.first) ||
        a.story_cluster_id.localeCompare(b.story_cluster_id),
    );
  } else if (featured) {
    const selected = ordered.splice(0, 1);
    while (selected.length < 3 && ordered.length) {
      const value = (s: DayStory) =>
        s.score + Math.min(3, (weights[s.feed] ?? 0) / 3) + (selected.some((p) => p.feed === s.feed) ? 0 : 3);
      const best = ordered.reduce((top, s) => (value(s) > value(top) ? s : top));
      selected.push(...ordered.splice(ordered.indexOf(best), 1));
    }
    for (const [region, target] of [
      ["poland", 3],
      ["eu", 2],
    ] as const) {
      while (selected.filter((s) => s.tags[region]).length < target) {
        const i = ordered.findIndex(
          (s) => s.tags[region] && s.tags.decision && s.score >= Math.max(50, (ordered[8]?.score ?? 0) - 8),
        );
        if (i < 0) break;
        selected.push(...ordered.splice(i, 1));
      }
    }
    ordered.unshift(...selected);
  }
  const offset = filter.offset ?? 0;
  const limit = featured && !offset ? 15 : 12;
  const items = ordered.slice(offset, offset + limit);
  return {
    items,
    counts,
    total: ordered.length,
    featured: featured && offset === 0,
    next: offset + items.length < ordered.length ? offset + items.length : null,
  };
}
