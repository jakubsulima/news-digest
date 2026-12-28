import { timed } from "./reader-timing";
import "server-only";

import type { Database, Json } from "./database.types";
import { selectCachedArticle, type CachedArticle } from "./cached-article";
import {supabaseInFilterBatches} from "./supabase-batching";
import { createSupabaseAdminClient } from "./supabase";
import { cleanArticleSummary, plainTextFromHtml } from "./text";
import {
  isReaderFeedbackSchemaError,
  type FeedbackReason,
  type FeedbackSentiment,
} from "./reader-feedback";
import { getReaderNoteCount, getReaderNoteCounts } from "./reader-notes";
import { evidenceDetailsFromPayload, type EvidenceDetails } from "./evidence";
import type { ReaderLocale } from "./reader-locale";

export type NewsItemPreview = {
  clickIf: string;
  practicalBucket: string;
  whatHappened: string;
  whyItMatters: string;
};

export type LocalizedNewsItemContent = Pick<NewsItemPreview, "clickIf" | "whatHappened" | "whyItMatters"> & {
  locale: ReaderLocale;
  recommendedAction: string | null;
  summary: string;
};

export type NewsSourceVariant = {
  articleId: string;
  name: string;
  priority: number;
  publishedAt: string | null;
  readerSourceId: string | null;
  sourceFeedUrl: string | null;
  url: string;
};

export type StoryUpdate = {
  changedFields: string[];
  createdAt: string;
  digestRunId: string;
  snapshot: Record<string, Json | undefined>;
};

export type NewsItemWithState = {
  id: string;
  storyClusterId: string | null;
  digestRunId: string | null;
  externalId: string;
  digestDate: string;
  title: string;
  summary: string;
  source: string;
  sourceUrl: string;
  category: string;
  importanceScore: number | null;
  editorialScore: number;
  selectionScore: number;
  firstSelectedAt: string | null;
  lastSelectedAt: string | null;
  lastMaterialChangeAt: string | null;
  changedFields: string[];
  sourceCount: number;
  sourceVariants: NewsSourceVariant[];
  topicTags: string[];
  entityTags: string[];
  evidence?: EvidenceDetails;
  updateHistory: StoryUpdate[];
  practicalBucket: string | null;
  preview: NewsItemPreview | null;
  publishedAt: string | null;
  recommendedAction: string | null;
  readAt: string | null;
  savedAt: string | null;
  archivedAt: string | null;
  scoreComponents: Record<string, string | number | boolean>;
  feedback: FeedbackSentiment | null;
  feedbackReason: FeedbackReason | null;
  whyInteresting: string | null;
  noteCount: number;
  cachedArticle?: CachedArticle | null;
};

export type NewsItemInteractions = Pick<NewsItemWithState, "feedback" | "feedbackReason" | "noteCount">;

type NewsItemRow = Pick<
  Database["public"]["Tables"]["news_items"]["Row"],
  | "id"
  | "external_id"
  | "digest_date"
  | "title"
  | "summary"
  | "source"
  | "source_url"
  | "category"
  | "importance_score"
  | "story_cluster_id"
  | "editorial_score"
  | "selection_score"
  | "first_selected_at"
  | "last_selected_at"
  | "last_material_change_at"
  | "changed_fields"
  | "source_count"
  | "source_variants"
  | "topic_tags"
  | "entity_tags"
  | "published_at"
  | "raw_payload"
>;
type ReaderItemStateRow = Pick<
  Database["public"]["Tables"]["reader_item_states"]["Row"],
  "read_at" | "saved_at" | "archived_at"
>;

const NEWS_ITEM_COLUMNS =
  "id, external_id, digest_date, title, summary, source, source_url, category, importance_score, story_cluster_id, editorial_score, selection_score, first_selected_at, last_selected_at, last_material_change_at, changed_fields, source_count, source_variants, topic_tags, entity_tags, published_at, raw_payload";

const CACHED_ARTICLE_COLUMNS =
  "id, canonical_url, source, raw_summary, enriched_text, enriched_word_count, enriched_fetched_at, content_mode";

async function cachedArticleForNewsItem(item: NewsItemRow) {
  const supabase = createSupabaseAdminClient();
  const variantIds = sourceVariantsFromJson(item.source_variants).map((variant) => variant.articleId);
  const candidates = variantIds.length
    ? await supabase.from("articles").select(CACHED_ARTICLE_COLUMNS).in("id", variantIds)
    : await supabase.from("articles").select(CACHED_ARTICLE_COLUMNS).eq("canonical_url", item.source_url).limit(1);

  if (candidates.error) throw candidates.error;

  return selectCachedArticle(candidates.data || [], item.source_url);
}

function jsonRecord(value: Json | undefined): Record<string, Json | undefined> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function jsonString(value: Json | undefined) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function jsonStringList(value: Json | undefined) {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

export function sourceVariantsFromJson(value: Json): NewsSourceVariant[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    const record = jsonRecord(entry);
    const articleId = jsonString(record.articleId);
    const name = jsonString(record.name);
    const url = jsonString(record.url);
    const priority = typeof record.priority === "number" ? record.priority : 0;
    const publishedAt = jsonString(record.publishedAt);
    const readerSourceId = jsonString(record.readerSourceId);
    const sourceFeedUrl = jsonString(record.sourceFeedUrl);

    return articleId && name && url
      ? [{ articleId, name, priority, publishedAt, readerSourceId, sourceFeedUrl, url }]
      : [];
  });
}

function scoreComponentsFromPayload(rawPayload: Json): Record<string, string | number | boolean> {
  const score = jsonRecord(rawPayload).score;
  const components = jsonRecord(score).components;
  const componentRecord = jsonRecord(components);

  return Object.fromEntries(
    Object.entries(componentRecord).filter(
      (entry): entry is [string, string | number | boolean] =>
        typeof entry[1] === "string" || typeof entry[1] === "number" || typeof entry[1] === "boolean",
    ),
  );
}

function previewFromPayload(rawPayload: Json): NewsItemPreview | null {
  const payload = jsonRecord(rawPayload);
  const preview = jsonRecord(payload.preview);
  const whatHappened = jsonString(preview.whatHappened);
  const whyItMatters = jsonString(preview.whyItMatters);
  const clickIf = jsonString(preview.clickIf);
  const practicalBucket = jsonString(preview.practicalBucket) || jsonString(payload.practicalBucket);

  if (!whatHappened || !whyItMatters || !clickIf || !practicalBucket) {
    return null;
  }

  return {
    clickIf,
    practicalBucket,
    whatHappened,
    whyItMatters,
  };
}

function newsItemWithState(
  item: NewsItemRow,
  state: ReaderItemStateRow | null | undefined,
  feedback: { reason: FeedbackReason; sentiment: FeedbackSentiment } | null,
  options: { noteCount?: number; updateHistory?: StoryUpdate[] } = {},
): NewsItemWithState {
  const { noteCount = 0, updateHistory = [] } = options;
  const title = plainTextFromHtml(item.title);
  const rawPayload = jsonRecord(item.raw_payload);
  const sourceVariants = sourceVariantsFromJson(item.source_variants);
  const evidence = evidenceDetailsFromPayload(
    item.raw_payload,
    item.source_count,
    sourceVariants.map((variant) => variant.name),
  );
  const preview = evidence.status === "limited" ? null : previewFromPayload(item.raw_payload);

  return {
    id: item.id,
    storyClusterId: item.story_cluster_id,
    digestRunId: jsonString(rawPayload.digestRunId),
    externalId: item.external_id,
    digestDate: item.digest_date,
    title,
    summary: cleanArticleSummary(item.summary, title) || title,
    source: item.source,
    sourceUrl: item.source_url,
    category: item.category,
    importanceScore: item.importance_score,
    editorialScore: item.editorial_score,
    selectionScore: item.selection_score,
    firstSelectedAt: item.first_selected_at,
    lastSelectedAt: item.last_selected_at,
    lastMaterialChangeAt: item.last_material_change_at,
    changedFields: jsonStringList(item.changed_fields),
    sourceCount: item.source_count,
    sourceVariants,
    topicTags: jsonStringList(item.topic_tags),
    entityTags: jsonStringList(item.entity_tags),
    updateHistory,
    practicalBucket: preview?.practicalBucket ?? jsonString(rawPayload.practicalBucket),
    preview,
    publishedAt: item.published_at,
    recommendedAction: evidence.status === "limited" ? null : jsonString(rawPayload.recommendedAction),
    readAt: state?.read_at ?? null,
    savedAt: state?.saved_at ?? null,
    archivedAt: state?.archived_at ?? null,
    scoreComponents: scoreComponentsFromPayload(item.raw_payload),
    feedback: feedback?.sentiment ?? null,
    feedbackReason: feedback?.reason ?? null,
    whyInteresting: evidence.status === "limited" ? null : jsonString(rawPayload.whyInteresting),
    evidence,
    noteCount,
  };
}

export async function getReaderNewsItemInteractions(
  userId: string,
  items: Pick<NewsItemRow, "id" | "story_cluster_id">[],
): Promise<Record<string, NewsItemInteractions>> {
  if (!items.length) return {};

  const supabase = createSupabaseAdminClient();
  const itemIds = items.map((item) => item.id);
  const clusterIds = [...new Set(items.flatMap((item) => item.story_cluster_id ? [item.story_cluster_id] : []))];
  const [{ data: storyFeedback, error: storyError }, { data: itemFeedback, error: itemError }, noteCounts] = await Promise.all([
    clusterIds.length
      ? supabase.from("reader_story_feedback").select("story_cluster_id, sentiment, reason").eq("user_id", userId).in("story_cluster_id", clusterIds)
      : { data: [], error: null },
    supabase.from("reader_item_feedback").select("news_item_id, sentiment").eq("user_id", userId).in("news_item_id", itemIds),
    getReaderNoteCounts(userId, itemIds),
  ]);

  if (storyError && !isReaderFeedbackSchemaError(storyError)) throw storyError;
  if (itemError && !isReaderFeedbackSchemaError(itemError)) throw itemError;

  const feedbackByClusterId = new Map((storyFeedback ?? []).map((row) => [row.story_cluster_id, row]));
  const feedbackByItemId = new Map((itemFeedback ?? []).map((row) => [row.news_item_id, row.sentiment]));

  return Object.fromEntries(items.map((item) => {
    const story = item.story_cluster_id ? feedbackByClusterId.get(item.story_cluster_id) : undefined;
    const legacySentiment = feedbackByItemId.get(item.id);
    return [item.id, {
      feedback: story?.sentiment ?? legacySentiment ?? null,
      feedbackReason: story?.reason ?? (legacySentiment ? "topic" : null),
      noteCount: noteCounts.get(item.id) ?? 0,
    }];
  }));
}

// Only ranking and filtering fields are needed until a page has been selected.
const RANKING_COLUMNS =
  "id,story_cluster_id,digest_date,title,summary,source,category,editorial_score,selection_score,first_selected_at,last_selected_at,last_material_change_at,changed_fields,source_count,topic_tags,entity_tags,published_at,run:raw_payload->>digestRunId,identity:raw_payload->>readerSourceId";

export type RankingRow = Omit<NewsItemRow, "external_id" | "source_url" | "source_variants" | "importance_score" | "raw_payload"> &
  { run: unknown; identity: unknown };

export function rankingCandidate(row: RankingRow, state?: ReaderItemStateRow) {
  return newsItemWithState({
    ...row, external_id: "", source_url: "", source_variants: [], importance_score: null,
    raw_payload: { digestRunId: typeof row.run === "string" ? row.run : null,
      score: { components: { readerSourceId: typeof row.identity === "string" ? row.identity : null } } },
  }, state, null);
}

export async function getReaderNewsItems(
  userId: string,
  request: { period: string; view: string },
  anchor: string | null = null,
) {
  const db = createSupabaseAdminClient();
  const saved = request.view === "saved";
  async function loadStates() {
    const states = new Map<string, ReaderItemStateRow>();
    for (let start = 0; ; start += 500) {
      let query = db.from("reader_item_states").select("news_item_id,read_at,saved_at,archived_at").eq("user_id", userId);
      if (saved) query = query.not("saved_at", "is", null);
      const { data, error } = await query.order("news_item_id").range(start, start + 499);
      if (error) throw error;
      for (const state of data) states.set(state.news_item_id, state);
      if (data.length < 500) break;
    }
    return states;
  }
  const items: NewsItemWithState[] = [];
  const latest = !saved && request.view !== "archived" && request.period === "latest";
  const [states, edition] = await Promise.all([
    loadStates(),
    latest
      ? db
          .from("news_items")
          .select("digest_date,run:raw_payload->>digestRunId")
          .order("last_selected_at", { ascending: false, nullsFirst: false })
          .order("digest_date", { ascending: false })
          .order("id")
          .limit(1)
          .maybeSingle()
      : null,
  ]);
  if (edition?.error) throw edition.error;
  const idsToRank = new Set([...states].filter(([, state]) => state.saved_at || state.archived_at).map(([id]) => id));
  if (saved && anchor) idsToRank.add(anchor);
  // Saved and archived counts span editions. Include their lightweight records
  // alongside the latest edition and hydrate only the requested page.
  const stateBatches = supabaseInFilterBatches([...idsToRank]);
  const batches = saved ? stateBatches : latest ? [null, ...stateBatches] : [null];
  const seen = new Set<string>();
  async function readBatch(ids: string[] | null, start: number) {
    let query = db.from("news_items").select(RANKING_COLUMNS);
    if (ids) query = query.in("id", ids);
    if (!ids && edition?.data)
      query = edition.data.run
        ? query.contains("raw_payload", { digestRunId: edition.data.run })
        : query.eq("digest_date", edition.data.digest_date);
    const { data, error } = await query
      .order("last_selected_at", { ascending: false, nullsFirst: false })
      .order("digest_date", { ascending: false })
      .order("id")
      .range(start, start + 499);
    if (error) throw error;
    return data;
  }

  function append(rows: RankingRow[]) {
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      items.push(rankingCandidate(row, states.get(row.id)));
    }
  }

  // Limit concurrent reads and keep edition rows first when a saved item overlaps.
  for (let i = 0; i < batches.length; i += 2) {
    const pair = batches.slice(i, i + 2);
    const pages = await Promise.all(pair.map((ids) => readBatch(ids, 0)));
    for (const [index, ids] of pair.entries()) {
      let rows = pages[index];
      append(rows);
      for (let start = 500; rows.length === 500; start += 500) {
        rows = await readBatch(ids, start);
        append(rows);
      }
    }
  }
  return items;
}

export async function hydrateReaderPage(userId: string, items: Pick<NewsItemWithState, "id" | "storyClusterId" | "savedAt" | "readAt" | "archivedAt">[]) {
  const db = createSupabaseAdminClient();
  async function loadRows() {
    const rows: NewsItemRow[] = [];
    for (const ids of supabaseInFilterBatches(items.map((i) => i.id))) {
      const { data, error } = await db.from("news_items").select(NEWS_ITEM_COLUMNS).in("id", ids);
      if (error) throw error;
      rows.push(...data);
    }
    return rows;
  }
  const refs = items.map(({ id, storyClusterId }) => ({ id, story_cluster_id: storyClusterId }));
  const [rows, interactions] = await Promise.all([
    timed("cards", loadRows()), timed("interactions", getReaderNewsItemInteractions(userId, refs)),
  ]);
  const clusters = new Map(refs.map(ref => [ref.id, ref.story_cluster_id]));
  const changed = rows.filter(row => row.story_cluster_id !== clusters.get(row.id));
  if (changed.length) Object.assign(interactions, await getReaderNewsItemInteractions(userId, changed));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return items.map((item) => {
    const row = byId.get(item.id);
    return row
      ? {
          ...newsItemWithState(
            row,
            { saved_at: item.savedAt, read_at: item.readAt, archived_at: item.archivedAt },
            null,
          ),
          ...interactions[item.id],
        }
      : null;
  });
}

export async function getReaderNewsItem(itemId: string, userId: string): Promise<NewsItemWithState | null> {
  const supabase = createSupabaseAdminClient();

  const [
    { data: item, error: itemError },
    { data: state, error: stateError },
    { data: legacyFeedback, error: legacyFeedbackError },
    noteCount,
  ] = await Promise.all([
    supabase
      .from("news_items")
      .select(NEWS_ITEM_COLUMNS)
      .eq("id", itemId)
      .single(),
    supabase
      .from("reader_item_states")
      .select("news_item_id, read_at, saved_at, archived_at")
      .eq("user_id", userId)
      .eq("news_item_id", itemId)
      .maybeSingle(),
    supabase
      .from("reader_item_feedback")
      .select("news_item_id, sentiment")
      .eq("user_id", userId)
      .eq("news_item_id", itemId)
      .maybeSingle(),
    getReaderNoteCount(userId, itemId),
  ]);

  if (itemError) {
    if (itemError.code === "PGRST116") {
      return null;
    }
    throw itemError;
  }
  if (stateError) {
    throw stateError;
  }
  if (legacyFeedbackError && !isReaderFeedbackSchemaError(legacyFeedbackError)) throw legacyFeedbackError;

  const [
    { data: storyFeedback, error: storyFeedbackError },
    { data: updates, error: updatesError },
    cachedArticle,
  ] = item.story_cluster_id
    ? await Promise.all([
        supabase
          .from("reader_story_feedback")
          .select("story_cluster_id, sentiment, reason")
          .eq("user_id", userId)
          .eq("story_cluster_id", item.story_cluster_id)
          .maybeSingle(),
        supabase
        .from("story_updates")
        .select("digest_run_id, changed_fields, snapshot, created_at")
        .eq("story_cluster_id", item.story_cluster_id)
        .order("created_at", { ascending: false })
        .limit(20),
        cachedArticleForNewsItem(item),
      ])
    : [{ data: null, error: null }, { data: [], error: null }, await cachedArticleForNewsItem(item)];

  if (storyFeedbackError && !isReaderFeedbackSchemaError(storyFeedbackError)) throw storyFeedbackError;
  if (updatesError && !isReaderFeedbackSchemaError(updatesError)) throw updatesError;

  const updateHistory: StoryUpdate[] = (updates || []).map((update) => ({
    changedFields: jsonStringList(update.changed_fields),
    createdAt: update.created_at,
    digestRunId: update.digest_run_id,
    snapshot: jsonRecord(update.snapshot),
  }));

  const feedback = !storyFeedbackError && storyFeedback
    ? { reason: storyFeedback.reason, sentiment: storyFeedback.sentiment }
    : !legacyFeedbackError && legacyFeedback?.sentiment
      ? { reason: "topic" as const, sentiment: legacyFeedback.sentiment }
      : null;

  return {
    ...newsItemWithState(item, state, feedback, { noteCount, updateHistory }),
    cachedArticle,
  };
}
