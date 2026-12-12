import { expect, it, vi } from "vitest";

import { getLatestDigestBrief } from "./digest-brief";
import { createSupabaseAdminClient } from "./supabase";

vi.mock("./supabase", () => ({ createSupabaseAdminClient: vi.fn() }));

it("loads the reader's saved interactions for references in a stored briefing", async () => {
  const readerId = "reader-1";
  const likedId = "10000000-0000-4000-8000-000000000001";
  const legacyId = "10000000-0000-4000-8000-000000000002";
  const removedId = "10000000-0000-4000-8000-000000000003";
  const clusterId = "20000000-0000-4000-8000-000000000001";
  const reference = (newsItemId: string) => ({ newsItemId, title: "News title", source: "Publisher" });
  const rows: Record<string, Array<Record<string, unknown>>> = {
    digest_summaries: [{
      digest_date: "2026-12-05",
      summary: "Summary",
      coverage_note: "Coverage",
      highlights: [{ ...reference(likedId), whyItMatters: "Context", supportsSummary: true }],
      sections: [{ category: "AI", title: "News", paragraphs: [{
        text: "More detail",
        references: [reference(likedId), reference(legacyId), reference(removedId)],
      }] }],
      watchlist: [],
    }],
    news_items: [
      { id: likedId, source_url: "https://example.com/a", story_cluster_id: clusterId },
      { id: legacyId, source_url: "https://example.com/b", story_cluster_id: null },
    ],
    reader_story_feedback: [
      { user_id: readerId, story_cluster_id: clusterId, sentiment: "more", reason: "source" },
    ],
    reader_item_feedback: [
      { user_id: readerId, news_item_id: likedId, sentiment: "less" },
      { user_id: readerId, news_item_id: legacyId, sentiment: "more" },
      { user_id: "reader-2", news_item_id: legacyId, sentiment: "less" },
    ],
    reader_notes: [{ user_id: readerId, news_item_id: legacyId }],
  };

  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from(table: string) {
      let selected = rows[table] ?? [];
      const query = {
        select: () => query,
        order: () => query,
        limit: () => query,
        in: (column: string, values: string[]) => {
          selected = selected.filter((row) => values.includes(String(row[column])));
          return query;
        },
        eq: (column: string, value: string) => {
          selected = selected.filter((row) => row[column] === value);
          return query;
        },
        not: () => query,
        maybeSingle: async () => ({ data: selected[0] ?? null, error: null }),
        then: (resolve: (result: { data: typeof selected; error: null }) => void) =>
          resolve({ data: selected, error: null }),
      };
      return query;
    },
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);

  const result = await getLatestDigestBrief(readerId);

  expect(result).toMatchObject({
    brief: { summaryReferences: [{ newsItemId: likedId, sourceUrl: "https://example.com/a" }] },
    interactionsByNewsItemId: {
      [likedId]: { feedback: "more", feedbackReason: "source", noteCount: 0 },
      [legacyId]: { feedback: "more", feedbackReason: "topic", noteCount: 1 },
    },
  });
  expect(result?.interactionsByNewsItemId).not.toHaveProperty(removedId);
});
