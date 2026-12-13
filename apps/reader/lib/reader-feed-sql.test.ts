import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { buildFeedbackProfile } from "./reader-feedback";
import { groupReaderItems, rankReaderItems } from "./reader-feed-ranking";
import { rankingCandidate, hydrateReaderPage, type RankingRow } from "./news";
import { FeedExpired, sqlFeed, useSqlFeed } from "./reader-feed-sql";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));
vi.mock("./news", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./news")>()),
  hydrateReaderPage: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const selection = { feed: "all", period: "history", view: "all", sort: "latest" } as const;
it("keeps old cursors on the old path and rejects v2 after rollback", () => {
  vi.stubEnv("READER_FEED_SQL", "1");
  expect(useSqlFeed({ ...selection, cursor: "YWJj" })).toBe(false);
  expect(useSqlFeed(selection)).toBe(true);
  vi.stubEnv("READER_FEED_SQL", "0");
  expect(() => useSqlFeed({ ...selection, cursor: "v2.x" })).toThrow(FeedExpired);
});

type Row = RankingRow & { read_at: string | null; saved_at: string | null; archived_at: string | null };
type Fixture = { rows: Row[]; latest: { rows: Row[] }[]; top: { rows: Row[] }[] };
const file = process.env.READER_SQL_FIXTURE;
it.runIf(file)("matches PostgreSQL pages against both full TypeScript rankings", async () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  const fixture = JSON.parse(readFileSync(file!, "utf8")) as Fixture;
  const items = fixture.rows.map((row) => rankingCandidate(row, row));
  const snapshot = { rankedAt: new Date().toISOString(), rankingContextId: crypto.randomUUID() };
  const profile = buildFeedbackProfile([]);
  vi.mocked(hydrateReaderPage).mockImplementation(async (_user, refs) =>
    refs.map((ref) => items.find((item) => item.id === ref.id)!),
  );
  for (const policy of ["v1", "v2"] as const)
    for (const sort of ["latest", "top"] as const) {
      const ranked = rankReaderItems(items, profile, sort, null, Date.parse(snapshot.rankedAt), policy);
      let cursor: string | null = null;
      for (const [i, data] of fixture[sort].entries()) {
        rpc.mockResolvedValueOnce({ data });
        const run = (user: string) =>
          sqlFeed(user, { ...selection, sort, cursor }, snapshot, null, policy, async () => profile, "");
        const page = await run("one");
        expect(page.totalCount).toBe(501);
        const slice = ranked.slice(i * 20, i * 20 + 20);
        expect(page.grouped).toEqual(
          sort === "top" ? groupReaderItems(slice) : { top: slice, more: [], actionable: [], worthKnowing: [] },
        );
        if (i) expect(rpc.mock.calls.at(-1)![1].p_after.id).toBe(ranked[i * 20 - 1].id);
        cursor = page.nextCursor;
        expect(cursor).toMatch(/^v2\./);
        await expect(run("two")).rejects.toThrow(FeedExpired);
      }
    }
});

it.runIf(file)("hydrates fresh states without rereading preferences on a ranking hit", async () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  vi.stubEnv("READER_RANK_SNAPSHOT", "1");
  const fixture = JSON.parse(readFileSync(file!, "utf8")) as Fixture;
  const items = fixture.rows.map((row) => rankingCandidate(row, row));
  const snapshot = { rankedAt: new Date().toISOString(), rankingContextId: crypto.randomUUID() };
  const profile = vi.fn(async () => buildFeedbackProfile([]));
  vi.mocked(hydrateReaderPage).mockImplementation(async (_user, refs) =>
    refs.map((ref) => ({ ...items.find((item) => item.id === ref.id)!, ...ref })),
  );
  const request = { ...selection, sort: "for-you" as const };
  const run = (cursor: string | null) => sqlFeed("reader", { ...request, cursor }, snapshot, null, "v2", profile, "");
  const data = { revision: "initial", totalCount: 501, rows: fixture.rows };
  rpc.mockResolvedValueOnce({ data }).mockResolvedValueOnce({ error: null });
  const first = await run(null);
  const pages = rpc.mock.calls[1][1].p_pages;
  expect(pages).toHaveLength(26);
  expect(pages[1][0]).not.toHaveProperty("title");
  const read_at = snapshot.rankedAt;
  rpc.mockResolvedValueOnce({
    data: { ...data, hit: true, rows: pages[1].map((row: object) => ({ ...row, read_at })) },
  });
  const second = await run(first.nextCursor);
  expect(second.grouped.top[0]).toMatchObject({ modelRank: 20, readAt: read_at });
  expect(profile).toHaveBeenCalledOnce();
  rpc.mockResolvedValueOnce({ data: { ...data, revision: "changed" } });
  await expect(run(second.nextCursor)).rejects.toThrow(FeedExpired);
});
