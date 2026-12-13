import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv } from "./env";
import type { Json } from "./database.types";
import { createSupabaseAdminClient } from "./supabase";
import { hydrateReaderPage, rankingCandidate, type RankingRow } from "./news";
import type { ReaderFeedRequest, resolveRankingSnapshot } from "./reader-feed";
import {
  groupReaderItems,
  rankReaderItems,
  READER_RANKING_POLICY_VERSION,
  type RankedNewsItem,
} from "./reader-feed-ranking";
import { READER_RECOMMENDATION_POLICY_VERSION, type RecommendationPolicyMode } from "./recommendation-policy";
import type { FeedbackProfile } from "./reader-feedback";
import { timed, startTiming } from "./reader-timing";

export class FeedExpired extends Error {}
type Snapshot = ReturnType<typeof resolveRankingSnapshot>;
type Key = { id: string; k: number; t: number; offset: number; revision?: string };
type Decision = ReturnType<typeof decision>;
type Row = RankingRow &
  Decision & {
    k: number;
    t: number;
    read_at: string | null;
    saved_at: string | null;
    archived_at: string | null;
  };
type Result = {
  rows: Row[];
  totalCount: number;
  latestDigestDate: string | null;
  feedCounts: Record<string, number>;
  viewCounts: Record<string, number>;
  revision: string;
  hit: boolean;
  countMs: number;
};

function decision({
  id,
  modelRank,
  isExploration,
  rankingReasons,
  rankingScoreComponents,
  rankScore,
  policyVersion,
  isNew,
  isUpdated,
}: Pick<
  RankedNewsItem,
  | "id"
  | "modelRank"
  | "isExploration"
  | "rankingReasons"
  | "rankingScoreComponents"
  | "rankScore"
  | "policyVersion"
  | "isNew"
  | "isUpdated"
>) {
  return {
    id,
    modelRank,
    isExploration,
    rankingReasons,
    rankingScoreComponents,
    rankScore,
    policyVersion,
    isNew,
    isUpdated,
  };
}

function signature(user: string, context: Json, body: string) {
  return createHmac("sha256", requireEnv("SUPABASE_SERVICE_ROLE_KEY"))
    .update(JSON.stringify(["reader-feed-v2", user, context, body]))
    .digest("base64url");
}

function readKey(user: string, context: Json, cursor: string): Key {
  try {
    const [, body, mac, ...rest] = cursor.split(".");
    const expected = signature(user, context, body);
    if (rest.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) throw new FeedExpired();
    const key: Key = JSON.parse(Buffer.from(body, "base64url").toString());
    if (
      !Number.isFinite(key.k) ||
      ![key.t, key.offset].every(Number.isSafeInteger) ||
      key.offset < 1 ||
      !/^[a-f0-9-]{36}$/i.test(key.id)
    )
      throw new FeedExpired();
    return key;
  } catch {
    throw new FeedExpired();
  }
}

export function useSqlFeed(request: ReaderFeedRequest) {
  const enabled =
    process.env.READER_FEED_SQL === "1" &&
    request.period !== "latest" &&
    (request.view === "all" || request.view === "unread");
  if (request.cursor?.startsWith("v2.") && !enabled) throw new FeedExpired();
  return enabled && (!request.cursor || request.cursor.startsWith("v2."));
}

export async function sqlFeed(
  user: string,
  request: ReaderFeedRequest,
  snapshot: Snapshot,
  previousVisitAt: string | null,
  policy: RecommendationPolicyMode,
  profile: () => Promise<FeedbackProfile>,
  personalization: string,
  retry = true,
): Promise<
  Snapshot &
    Pick<Result, "feedCounts" | "viewCounts" | "totalCount" | "latestDigestDate"> & {
      grouped: ReturnType<typeof groupReaderItems>;
      nextCursor: string | null;
      policyVersion: string;
      previousVisitAt: string | null;
      selection: Pick<ReaderFeedRequest, "feed" | "period" | "view" | "sort">;
    }
> {
  const db = createSupabaseAdminClient();
  const { feed, period, view, sort } = request;
  const selection = { feed, period, view, sort };
  const limit = Math.max(5, Math.min(100, Math.trunc(request.limit ?? 20)));
  const policyVersion = policy === "v2" ? READER_RECOMMENDATION_POLICY_VERSION : READER_RANKING_POLICY_VERSION;
  const context = {
    ...snapshot,
    ...selection,
    limit,
    policyVersion,
    personalization,
    since: previousVisitAt ? new Date(previousVisitAt).toISOString() : null,
  };
  const after = request.cursor ? readKey(user, context, request.cursor) : null;
  if (after && Date.now() - Date.parse(snapshot.rankedAt) > 3600000) throw new FeedExpired();
  const cache = sort === "for-you" && process.env.READER_RANK_SNAPSHOT === "1";
  const { data, error } = await timed(
    "feed.sql",
    db.rpc("reader_feed_page_v1", {
      p_user: user,
      p_feed: feed,
      p_period: period,
      p_view: view,
      p_sort: sort,
      p_limit: limit,
      p_after: after,
      p_since: previousVisitAt,
      p_context: cache ? context : null,
    }),
  );
  if (error) throw error;
  const { rows, hit, revision, countMs, ...counts } = data as unknown as Result;
  if (after?.revision && cache && after.revision !== revision) throw new FeedExpired();
  if (process.env.READER_TIMINGS === "1")
    console.info(JSON.stringify({ phase: "feed.counts", duration: countMs, hit, candidates: rows.length }));
  let offset = after?.offset ?? 0;
  let slice = rows.slice(0, limit);
  let decisions: Decision[] | undefined;
  if (hit) {
    decisions = rows.map(decision);
  } else if (sort === "for-you") {
    const prefs = await profile();
    const end = startTiming("ranking");
    const ranked = rankReaderItems(
      rows.map((row) => rankingCandidate(row, row)),
      prefs,
      sort,
      previousVisitAt,
      Date.parse(snapshot.rankedAt),
      policy,
    );
    end();
    if (after) {
      offset = ranked.findIndex((item) => item.id === after.id) + 1;
      if (!offset) throw new FeedExpired();
    }
    const byId = new Map(rows.map((row) => [row.id, row]));
    decisions = ranked.slice(offset, offset + limit).map(decision);
    slice = decisions.map((item) => byId.get(item.id)!);
    if (cache && ranked.length >= 500 && offset % limit === 0) {
      const pages = [];
      for (let i = 0; i < ranked.length; i += limit) pages.push(ranked.slice(i, i + limit).map(decision));
      const saved = await timed(
        "ranking.save",
        db.rpc("save_reader_rank_v1", {
          p_user: user,
          p_revision: revision,
          p_context: context,
          p_pages: pages,
        }),
      ).catch(() => ({ error: true }));
      if (saved.error) console.warn("Reader ranking snapshot unavailable");
    }
  }
  const hydrated = await hydrateReaderPage(
    user,
    slice.map((row) => ({
      id: row.id,
      storyClusterId: row.story_cluster_id,
      readAt: row.read_at,
      savedAt: row.saved_at,
      archivedAt: row.archived_at,
    })),
  );
  const items = hydrated.filter((item) => item !== null);
  if (items.length !== slice.length) {
    if (!retry) throw new FeedExpired();
    return sqlFeed(user, request, snapshot, previousVisitAt, policy, profile, personalization, false);
  }
  const ranked = decisions
    ? items.map((item, index) => ({ ...item, ...decisions[index] }))
    : rankReaderItems(items, await profile(), sort, previousVisitAt, Date.parse(snapshot.rankedAt), policy).map(
        (item, i) => ({ ...item, modelRank: offset + i }),
      );
  const last = slice.at(-1);
  let nextCursor: string | null = null;
  if (last && (sort === "for-you" ? offset + slice.length < counts.totalCount : rows.length > limit)) {
    const body = Buffer.from(
      JSON.stringify({
        revision: cache ? revision : undefined,
        id: last.id,
        k: last.k ?? 0,
        t: last.t ?? 0,
        offset: offset + slice.length,
        sort,
        context: snapshot.rankingContextId,
      }),
    ).toString("base64url");
    nextCursor = "v2." + body + "." + signature(user, context, body);
  }
  return {
    ...counts,
    ...snapshot,
    selection,
    previousVisitAt,
    nextCursor,
    policyVersion,
    grouped: sort === "latest" ? { top: ranked, more: [], actionable: [], worthKnowing: [] } : groupReaderItems(ranked),
  };
}
