import { dedupeTokens, tokenJaccard } from "./digest-builder/dedupe";
import { articleKey } from "./story-url";
import type { Database } from "./database.types";
import { readerFeedForCategory } from "./feed-categories";
import { publicAffairs } from "./public-affairs";

export type Publication = Omit<
  Database["public"]["Tables"]["digest_publications"]["Row"],
  "card" | "position" | "brief_input" | "translation_key"
> & {
  source_url?: string | null;
  related_links?: { name: string; url: string }[];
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
  related?: { id: string; run: string; source: string; url?: string | null }[];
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
    (a, b) => Date.parse(a.published_at) - Date.parse(b.published_at) || a.digest_run_id.localeCompare(b.digest_run_id) || a.story_cluster_id.localeCompare(b.story_cluster_id),
  )) {
    const id = row.story_cluster_id || row.news_item_id;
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
  return uniqueStories([...merged.values()]);
}

function profile(story: DayStory) {
  const title = story.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return {
    story, title, words: new Set(dedupeTokens(title)), facts: new Set(dedupeTokens(story.summary)),
    numbers: (title.match(/\d+/g) ?? []).sort().join(","),
    at: Date.parse(story.article_date || story.first),
  };
}

function sameReport(a: ReturnType<typeof profile>, b: ReturnType<typeof profile>) {
  if (a.numbers !== b.numbers || Math.abs(a.at - b.at) > 86400000) return false;
  if (a.title === b.title && a.title.length >= 24 && a.words.size >= 4) {
    return a.story.source === b.story.source || tokenJaccard(a.facts, b.facts) >= 0.3;
  }
  // Require corroborating text as well as a matching headline. Never chain weak matches.
  return a.words.size >= 4 && b.words.size >= 4 && a.facts.size >= 5 && b.facts.size >= 5 &&
    tokenJaccard(a.words, b.words) >= 0.7 && tokenJaccard(a.facts, b.facts) >= 0.65;
}

function uniqueStories(stories: DayStory[]) {
  // Resolve exact identities first, even when a third record connects two groups.
  const groups = new Set<DayStory[]>();
  const byKey = new Map<string, DayStory[]>();
  const keys = (s: DayStory) => [s.news_item_id, articleKey(s.source_url)].filter((k): k is string => !!k);
  for (const story of stories) {
    const group = [story];
    for (const key of keys(story)) {
      const match = byKey.get(key);
      if (match && groups.delete(match)) group.push(...match);
    }
    groups.add(group);
    for (const member of group) for (const key of keys(member)) byKey.set(key, group);
  }
  const events: ReturnType<typeof profile>[][] = [];
  for (const group of groups) {
    const reports = group.map(profile);
    const existing = events.find(event => event.every(a => reports.every(b => sameReport(a, b))));
    if (existing) existing.push(...reports);
    else events.push(reports);
  }
  return events.map(event => {
    const [main, ...others] = event.map(p => p.story).sort((a, b) =>
      Date.parse(b.published_at) - Date.parse(a.published_at) || byImportance(a, b));
    if (!others.length) return main;
    const all = [main, ...others];
    const sources = [...new Set(all.flatMap(s => s.sources))];
    const change = (["new", "updated", "source", "earlier"] as const).find(c => all.some(s => s.change === c))!;
    return {
      ...main, sources, change,
      first: all.map(s => s.first).sort((a, b) => Date.parse(a) - Date.parse(b))[0],
      score: Math.max(...all.map(s => s.score)),
      related_links: all.flatMap(s => s.related_links ?? []),
      related: others.map(s => ({ id: s.news_item_id, run: s.digest_run_id, source: s.source, url: s.source_url })),
    };
  });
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
