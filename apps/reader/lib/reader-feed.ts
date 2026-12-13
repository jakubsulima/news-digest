import { startTiming, timed } from "./reader-timing";
import "server-only";
import { sqlFeed, useSqlFeed } from "./reader-feed-sql";

import { READER_FEEDS, type ReaderFeedId } from "./feed-categories";
import { getReaderNewsItems, hydrateReaderPage } from "./news";
import { getReaderDigestSettings } from "./digest-settings";
import { buildFeedbackProfile, getFeedbackProfileForUser } from "./reader-feedback";
import {
  filterFeedItems,
  groupReaderItems,
  rankReaderItems,
  READER_RANKING_POLICY_VERSION,
  type FeedPeriod,
  type FeedSort,
} from "./reader-feed-ranking";
import { READER_VIEWS, type ReaderViewId } from "./reader-feed-filters";
import { getReaderLastVisit } from "./reader-profile";
import { READER_RECOMMENDATION_POLICY_VERSION } from "./recommendation-policy";
import { getRecommendationPolicyGate } from "./recommendation-policy-server";

export type ReaderFeedRequest = {
  cursor?: string | null;
  feed: ReaderFeedId;
  limit?: number;
  period: FeedPeriod;
  previousVisitAt?: string | null;
  rankedAt?: string | null;
  rankingContextId?: string | null;
  sort: FeedSort;
  view: ReaderViewId;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function resolveRankingSnapshot(request: Pick<ReaderFeedRequest, "cursor" | "rankedAt" | "rankingContextId">) {
  const rankedAtIsValid = Boolean(request.rankedAt && !Number.isNaN(Date.parse(request.rankedAt)));
  const canContinue = Boolean(
    request.cursor && request.rankingContextId && UUID_PATTERN.test(request.rankingContextId) && rankedAtIsValid,
  );

  return canContinue
    ? {
        rankedAt: new Date(request.rankedAt!).toISOString(),
        rankingContextId: request.rankingContextId!,
      }
    : {
        rankedAt: new Date().toISOString(),
        rankingContextId: crypto.randomUUID(),
      };
}

export function decodeFeedCursor(cursor: string | null | undefined) {
  if (!cursor) return null;
  try {
    return Buffer.from(cursor, "base64url").toString("utf8") || null;
  } catch {
    return null;
  }
}

export function encodeFeedCursor(itemId: string) {
  return Buffer.from(itemId, "utf8").toString("base64url");
}

export async function getReaderFeedPage(
  userId: string,
  request: ReaderFeedRequest,
  settingsRead?: ReturnType<typeof getReaderDigestSettings>,
) {
  const snapshot = resolveRankingSnapshot(request);
  const sql = useSqlFeed(request);
  const settings = settingsRead ?? timed("settings", getReaderDigestSettings(userId));
  if (sql) {
    const [config, visit] = await Promise.all([
      settings,
      request.previousVisitAt === undefined ? timed("visit", getReaderLastVisit(userId)) : request.previousVisitAt,
    ]);
    const mode = config.recommendationPolicyMode;
    const gate = mode === "v2" && (await getRecommendationPolicyGate().catch(() => null));
    const policy = gate && gate.passed ? "v2" : mode === "v1" ? "v1" : "shadow";
    return sqlFeed(
      userId,
      request,
      snapshot,
      visit,
      policy,
      async () =>
        request.sort === "for-you" && config.personalizationEnabled
          ? timed(
              "profile",
              getFeedbackProfileForUser(userId, { includeImplicit: config.implicitPersonalizationEnabled }),
            )
          : buildFeedbackProfile([]),
      JSON.stringify([config.personalizationEnabled, config.implicitPersonalizationEnabled, mode]),
    );
  }
  const preferences = settings.then(async (config) => {
    const mode = config.recommendationPolicyMode;
    const [profile, gate] = await Promise.all([
      request.sort === "for-you" && config.personalizationEnabled
        ? timed(
            "profile",
            getFeedbackProfileForUser(userId, { includeImplicit: config.implicitPersonalizationEnabled }),
          )
        : buildFeedbackProfile([]),
      mode === "v2" ? getRecommendationPolicyGate().catch(() => ({ passed: false })) : null,
    ]);
    const policy: "v1" | "v2" | "shadow" = gate?.passed ? "v2" : mode === "v1" ? "v1" : "shadow";
    return { profile, policy } as const;
  });
  const candidates = () => getReaderNewsItems(userId, request, decodeFeedCursor(request.cursor));
  const [items, { profile, policy }, visit] = await Promise.all([
    candidates(),
    preferences,
    request.previousVisitAt === undefined ? timed("visit", getReaderLastVisit(userId)) : request.previousVisitAt,
  ]);
  const build = (rows: typeof items) => buildPage(userId, request, rows, profile, policy, visit, snapshot);
  const first = await build(items);
  return first.missing ? (await build(await candidates())).page : first.page;
}

async function buildPage(
  userId: string,
  request: ReaderFeedRequest,
  items: Awaited<ReturnType<typeof getReaderNewsItems>>,
  profile: ReturnType<typeof buildFeedbackProfile>,
  effectiveRecommendationPolicyMode: "v1" | "shadow" | "v2",
  previousVisitAt: string | null,
  rankingSnapshot: ReturnType<typeof resolveRankingSnapshot>,
) {
  const endRanking = startTiming("ranking");
  const latestDigestItem = items.reduce<(typeof items)[number] | null>((latest, item) => {
    if (!latest) return item;
    const itemSelectedAt = Date.parse(item.lastSelectedAt || "") || 0;
    const latestSelectedAt = Date.parse(latest.lastSelectedAt || "") || 0;
    if (itemSelectedAt !== latestSelectedAt) return itemSelectedAt > latestSelectedAt ? item : latest;
    return item.digestDate > latest.digestDate ? item : latest;
  }, null);
  const latestDigestDate = latestDigestItem?.digestDate || null;
  const latestDigestRunId = latestDigestItem?.digestRunId || null;
  const periodItems = filterFeedItems(items, {
    feed: request.feed,
    latestDigestDate,
    latestDigestRunId,
    period: request.period,
    previousVisitAt,
    view: request.view,
  });
  const cursorId = decodeFeedCursor(request.cursor);
  const anchor = cursorId ? items.find((item) => item.id === cursorId) : null;
  const ranked = rankReaderItems(
    anchor && !periodItems.includes(anchor) ? [...periodItems, anchor] : periodItems,
    profile,
    request.sort,
    previousVisitAt,
    Date.parse(rankingSnapshot.rankedAt),
    effectiveRecommendationPolicyMode,
  );
  const cursorIndex = cursorId ? ranked.findIndex((item) => item.id === cursorId) : -1;
  const offset = cursorIndex >= 0 ? cursorIndex + 1 : 0;
  const limit = Math.max(5, Math.min(100, request.limit ?? 20));
  const slice = ranked.slice(offset, offset + limit);
  endRanking();
  const hydrated = await hydrateReaderPage(userId, slice);
  const pageItems = slice.flatMap((item, i) => (hydrated[i] ? [{ ...item, ...hydrated[i] }] : []));
  const hasMore = offset + slice.length < ranked.length;

  const feedCounts = Object.fromEntries(
    READER_FEEDS.map((feed) => [
      feed.id,
      filterFeedItems(items, {
        feed: feed.id,
        latestDigestDate,
        latestDigestRunId,
        period: request.period,
        previousVisitAt,
        view: request.view,
      }).length,
    ]),
  );
  const viewCounts = Object.fromEntries(
    READER_VIEWS.map((view) => [
      view.id,
      filterFeedItems(items, {
        feed: request.feed,
        latestDigestDate,
        latestDigestRunId,
        period: request.period,
        previousVisitAt,
        view: view.id,
      }).length,
    ]),
  );

  const page = {
    feedCounts,
    grouped:
      request.sort === "latest"
        ? { top: pageItems, more: [], actionable: [], worthKnowing: [] }
        : groupReaderItems(pageItems),
    latestDigestDate,
    nextCursor: hasMore && pageItems.length ? encodeFeedCursor(pageItems.at(-1)!.id) : null,
    policyVersion:
      effectiveRecommendationPolicyMode === "v2" ? READER_RECOMMENDATION_POLICY_VERSION : READER_RANKING_POLICY_VERSION,
    previousVisitAt,
    rankedAt: rankingSnapshot.rankedAt,
    rankingContextId: rankingSnapshot.rankingContextId,
    selection: {
      feed: request.feed,
      period: request.period,
      sort: request.sort,
      view: request.view,
    },
    totalCount: periodItems.length,
    viewCounts,
  };
  return { page, missing: pageItems.length !== slice.length };
}

function listItem({
  cachedArticle,
  updateHistory,
  externalId,
  digestRunId,
  digestDate,
  importanceScore,
  selectionScore,
  lastSelectedAt,
  lastMaterialChangeAt,
  topicTags,
  entityTags,
  practicalBucket,
  scoreComponents,
  editorialScore,
  preview,
  ...item
}: import("./reader-feed-ranking").RankedNewsItem) {
  return { ...item, preview: preview && { whyItMatters: preview.whyItMatters } };
}

export function listPage(page: Awaited<ReturnType<typeof getReaderFeedPage>>) {
  const { top, actionable, worthKnowing, more } = page.grouped;
  return {
    ...page,
    grouped: {
      top: top.map(listItem),
      actionable: actionable.map(listItem),
      worthKnowing: worthKnowing.map(listItem),
      more: more.map(listItem),
    },
  };
}

export type ReaderListItem = ReturnType<typeof listItem>;
export type ReaderFeedPage = ReturnType<typeof listPage>;
