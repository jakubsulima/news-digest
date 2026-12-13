import { timed } from "./reader-timing";
import "server-only";
import { z } from "zod";
import { getWarsawDate } from "./date-utils";
import { getReaderDigestSettings } from "./digest-settings";
import { getReaderNewsItemInteractions, sourceVariantsFromJson } from "./news";
import { createSupabaseAdminClient } from "./supabase";
import { storyFact } from "./story-text";
import { dayPage, mergeDay, type DayFilter, type Publication } from "./today-model";

type Request = DayFilter & { date?: string; version?: string; since?: string | null; cursor?: string };
const pageOptions = z.object({
  date: z.iso.date().optional(),
  version: z.uuid().optional(),
  since: z.iso.datetime({ offset: true }).nullish(),
  offset: z.number().int().nonnegative().safe().optional(),
  change: z.enum(["new", "updated", "all"]).optional(),
  sort: z.enum(["latest", "top", "all"]).optional(),
  tag: z.enum(["poland", "eu", "politics", "all"]).optional(),
  feed: z.enum(["geopolitics", "software", "business", "security", "ai", "all"]).optional(),
});
function parseOptions(request: Request) {
  const options = pageOptions.parse(
    request.cursor ? JSON.parse(Buffer.from(request.cursor, "base64url").toString()) : request,
  );
  if (request.cursor && (!options.version || !options.date || !options.offset)) throw Error("Invalid page");
  return options;
}

async function resolveEdition(options: ReturnType<typeof parseOptions>) {
  const db = createSupabaseAdminClient();
  let latest = db.from("digest_publications").select("report_date,digest_run_id,published_at");
  if (options.version) latest = latest.eq("digest_run_id", options.version);
  if (options.date) latest = latest.eq("report_date", options.date);
  const { data: edition, error } = await latest
    .order("report_date", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!edition) return null;
  return { date: edition.report_date, version: edition.digest_run_id, until: edition.published_at, options };
}

export function startToday(
  userId: string,
  request: Request,
  settingsRead?: ReturnType<typeof getReaderDigestSettings>,
) {
  const db = createSupabaseAdminClient();
  const options = parseOptions(request);
  const settings = settingsRead ?? timed("settings", getReaderDigestSettings(userId));
  const edition = timed("edition", resolveEdition(options));
  const profile =
    options.since === undefined
      ? timed("visit", db.from("reader_profiles").select("last_today_at").eq("user_id", userId).maybeSingle())
      : null;
  const page = edition.then((selected) => selected && buildToday(userId, selected, settings, profile));
  // Observe speculative reads even when there is no edition.
  void Promise.allSettled([settings, profile]);
  return { edition, page };
}

export function getToday(userId: string, request: Request = {}) {
  return startToday(userId, request).page;
}

async function buildToday(
  userId: string,
  { date, version, until, options }: NonNullable<Awaited<ReturnType<typeof resolveEdition>>>,
  settingsRead: ReturnType<typeof getReaderDigestSettings>,
  profileRead: PromiseLike<{ data: { last_today_at: string | null } | null; error: unknown }> | null,
) {
  const db = createSupabaseAdminClient();
  const [headings, profile, settings, previous, failures] = await Promise.all([
    timed("headings", db.rpc("today_headings", { p_date: date, p_until: until })),
    profileRead,
    settingsRead,
    db
      .from("digest_publications")
      .select("report_date")
      .lt("report_date", date)
      .order("report_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db.from("source_run_observations").select("source_name").eq("digest_run_id", version).eq("status", "failed"),
  ]);
  if (headings.error || profile?.error || previous.error || failures.error)
    throw headings.error || profile?.error || previous.error || failures.error;
  const since = options.since === undefined ? (profile?.data?.last_today_at ?? null) : options.since;
  const stories = mergeDay(headings.data as Publication[], date, since);
  const { items, next, ...page } = dayPage(stories, options, settings.feedTargets);
  const refs = items.map((i) => ({ id: i.news_item_id, story_cluster_id: i.story_cluster_id }));
  const keys = items.flatMap((s) => (s.translation_key ? [s.translation_key] : []));
  const [states, interactions, votes, jobs] = await Promise.all([
    refs.length
      ? db
          .from("reader_item_states")
          .select("news_item_id,saved_at,read_at")
          .eq("user_id", userId)
          .in(
            "news_item_id",
            refs.map((i) => i.id),
          )
      : null,
    timed("interactions", getReaderNewsItemInteractions(userId, refs)),
    refs.length
      ? db
          .from("reader_preference_signals")
          .select("story_cluster_id,dimension,reader_source_id,sentiment")
          .eq("user_id", userId)
          .eq("origin", "explicit")
          .in(
            "story_cluster_id",
            refs.map((i) => i.story_cluster_id),
          )
      : null,
    keys.length ? db.from("digest_card_jobs").select("key,state,result").in("key", keys) : null,
  ]);
  if (states?.error || votes?.error || jobs?.error) throw states?.error || votes?.error || jobs?.error;
  const filter = { change: options.change, feed: options.feed, tag: options.tag, sort: options.sort };
  return {
    ...page,
    date,
    until,
    version,
    since,
    dayTotal: stories.length,
    previous: previous.data?.report_date,
    firstVisit: !since || getWarsawDate(new Date(since)) < date,
    failures: failures.data.map((i) => i.source_name),
    cursor: next
      ? Buffer.from(JSON.stringify({ ...filter, date, version, since, offset: next })).toString("base64url")
      : null,
    items: items.map(({ sources, content_hash, score, translation_key, ...item }) => {
      const job = jobs?.data?.find((j) => j.key === translation_key);
      const translation = (job?.state === "ready" ? job.result : null) as {
        title: string;
        summary: string;
        locale?: string;
      } | null;
      const translating = job?.state === "pending" || job?.state === "running";
      const state = states?.data.find((row) => row.news_item_id === item.news_item_id);
      const feedback = interactions[item.news_item_id];
      const active = Object.fromEntries(
        (votes?.data ?? [])
          .filter((v) => v.story_cluster_id === item.story_cluster_id)
          .map((v) => [v.reader_source_id || (v.dimension === "repetition" ? "repetitive" : v.dimension), v.sentiment]),
      );
      if (!Object.keys(active).length && feedback.feedback && feedback.feedbackReason !== "source")
        active[feedback.feedbackReason ?? "topic"] = feedback.feedback;
      return {
        news_item_id: item.news_item_id,
        digest_run_id: item.digest_run_id,
        title: item.title,
        source: item.source,
        language: item.language,
        limited: item.limited,
        feed: item.feed,
        change: item.change,
        tags: { kind: item.tags.kind },
        first: item.first,
        article_date: item.article_date,
        translation: translation && {
          locale: translation.locale ?? "pl",
          title: translation.title,
          summary: storyFact(translation.summary, translation.title, item.title),
        },
        translating,
        summary: storyFact(item.summary, item.title),
        sourceCount: sources.length,
        saved: Boolean(state?.saved_at),
        read: Boolean(state?.read_at),
        votes: active,
        noteCount: feedback.noteCount,
      };
    }),
  };
}
export type TodayPage = NonNullable<Awaited<ReturnType<typeof getToday>>>;

export async function todayDetails(run: string, id: string) {
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("digest_publications")
    .select("card,published_at,story_cluster_id,translation_key")
    .eq("digest_run_id", run)
    .eq("news_item_id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const translation = data.translation_key
    ? await db
        .from("digest_card_jobs")
        .select("result")
        .eq("key", data.translation_key)
        .eq("state", "ready")
        .maybeSingle()
    : null;
  const { data: history, error: historyError } = await db
    .from("digest_publications")
    .select("card,published_at")
    .eq("story_cluster_id", data.story_cluster_id)
    .lte("published_at", data.published_at)
    .order("published_at", { ascending: false });
  if (historyError) throw historyError;
  const versions = history.map((row) => {
    const card = row.card as Record<string, import("./database.types").Json>;
    return {
      at: row.published_at,
      title: String(card.title),
      summary: String(card.summary),
      source: String(card.source),
      url: typeof card.source_url === "string" ? card.source_url : null,
      variants: sourceVariantsFromJson(card.source_variants),
    };
  });
  return {
    translation: (translation?.data?.result as { summary: string } | null)?.summary,
    current: versions[0],
    previous: versions.find(
      (v) =>
        v.title !== versions[0].title ||
        v.summary !== versions[0].summary ||
        v.variants.length !== versions[0].variants.length,
    ),
  };
}
