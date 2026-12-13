import { expect, it, vi } from "vitest";
import { hydrateReaderPage, type NewsItemWithState } from "./news";
import { createSupabaseAdminClient } from "./supabase";

vi.mock("./supabase", () => ({ createSupabaseAdminClient: vi.fn() }));

it("starts actions before full cards, restores order and rechecks only changed clusters", async () => {
  const calls: string[][] = [];
  let release!: () => void;
  const rows = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from(table: string) {
      const query = {
        select: () => query,
        eq: (field: string, value: string) => {
          expect([field, value]).toEqual(["user_id", "reader"]);
          return query;
        },
        in: async (_field: string, ids: string[]) => {
          calls.push([table, ...ids]);
          if (table === "news_items") {
            await rows;
            return {
              data: ["b", "a"].map((id) => ({
                id,
                story_cluster_id: id === "a" ? "new" : "stable",
                title: "Example",
                summary: "Description",
                category: "Software",
                source: "Publisher",
                raw_payload: {},
                source_count: 1,
                source_variants: [],
              })),
            };
          }
          if (table === "reader_story_feedback")
            return {
              data: ids.map((story_cluster_id) => ({
                story_cluster_id,
                sentiment: story_cluster_id === "new" ? "more" : "less",
                reason: "topic",
              })),
            };
          return { data: [] };
        },
      };
      return query;
    },
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);
  const result = hydrateReaderPage("reader", [
    { id: "a", storyClusterId: "old" },
    { id: "b", storyClusterId: "stable" },
    { id: "c", storyClusterId: null },
  ] as NewsItemWithState[]);
  expect(calls).toContainEqual(["news_items", "a", "b", "c"]);
  expect(calls).toContainEqual(["reader_story_feedback", "old", "stable"]);
  expect(calls).toContainEqual(["reader_notes", "a", "b", "c"]);
  release();
  expect(await result).toMatchObject([{ id: "a", feedback: "more" }, { id: "b", feedback: "less" }, null]);
  expect(calls.filter(([name]) => name === "reader_story_feedback")).toEqual([
    ["reader_story_feedback", "old", "stable"],
    ["reader_story_feedback", "new"],
  ]);
});
