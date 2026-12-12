import "server-only";
import { getSourcePortfolioSuggestions } from "./source-portfolio";
import { getReaderSources } from "./reader-sources";
import { sourceVariantsFromJson } from "./news";
import { createSupabaseAdminClient } from "./supabase";

export async function todaySources() {
  const db = createSupabaseAdminClient();
  const [sources, rows, history, proposals, muted] = await Promise.all([
    getReaderSources(),
    db
      .from("digest_publications")
      .select(
        "story_cluster_id,title:card->>title,source_url:card->>source_url,source_variants:card->source_variants,published_at",
      )
      .order("published_at", { ascending: false }),
    db
      .from("source_run_observations")
      .select("reader_source_id,created_at,status")
      .order("created_at", { ascending: false })
      .limit(1000),
    getSourcePortfolioSuggestions(),
    db.from("reader_sources").select("id").eq("suggestions_muted", true),
  ]);
  if (rows.error || history.error || muted.error) throw rows.error || history.error || muted.error;
  const stats = new Map<string, { unique: Set<string>; repeat: number; confirm: Set<string>; examples: Set<string> }>();
  for (const row of rows.data) {
    const card = row;
    for (const v of sourceVariantsFromJson(card.source_variants)) {
      if (!v.readerSourceId) continue;
      const s = stats.get(v.readerSourceId) ?? {
        unique: new Set<string>(),
        repeat: 0,
        confirm: new Set<string>(),
        examples: new Set<string>(),
      };
      if (s.unique.has(row.story_cluster_id) || s.confirm.has(row.story_cluster_id)) s.repeat++;
      (v.url === card.source_url ? s.unique : s.confirm).add(row.story_cluster_id);
      if (s.examples.size < 3) s.examples.add(String(card.title));
      stats.set(v.readerSourceId, s);
    }
  }
  const suggestions = proposals
    .filter((p) => p.runCount >= 3 && !muted.data.some((m) => m.id === p.sourceId))
    .slice(0, 3);
  return sources
    .map((s) => {
      const h = history.data.filter((r) => r.reader_source_id === s.id);
      const stat = stats.get(s.id);
      return {
        ...s,
        muted: muted.data.some((m) => m.id === s.id),
        last: h.find((r) => r.status === "succeeded")?.created_at,
        errors: h.filter((r) => r.status === "failed").length,
        runs: h.length,
        unique: stat?.unique.size ?? 0,
        confirm: stat?.confirm.size ?? 0,
        repeat: stat?.repeat ?? 0,
        examples: [...(stat?.examples ?? [])],
        suggestion: suggestions.find((v) => v.sourceId === s.id),
      };
    })
    .sort((a, b) => Number(!!b.suggestion) - Number(!!a.suggestion));
}
export type Channel = Awaited<ReturnType<typeof todaySources>>[number];
