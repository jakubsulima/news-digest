import { beforeEach, expect, it, vi } from "vitest";
import { getReaderFeedPage } from "./reader-feed";
import { getReaderNewsItems, hydrateReaderPage, type NewsItemWithState } from "./news";
import { DEFAULT_DIGEST_SETTINGS } from "./digest-settings";
import { getReaderLastVisit } from "./reader-profile";
import { buildFeedbackProfile, getFeedbackProfileForUser } from "./reader-feedback";
import { getRecommendationPolicyGate } from "./recommendation-policy-server";

vi.mock("./news", () => ({ getReaderNewsItems: vi.fn(), hydrateReaderPage: vi.fn() }));
vi.mock("./reader-profile", () => ({ getReaderLastVisit: vi.fn() }));
vi.mock("./recommendation-policy-server", () => ({ getRecommendationPolicyGate: vi.fn() }));
vi.mock("./reader-feedback", async () => ({
  ...(await vi.importActual<typeof import("./reader-feedback")>("./reader-feedback")),
  getFeedbackProfileForUser: vi.fn(),
}));

const request = { sort: "for-you", period: "history", feed: "all", view: "all" } as const;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getReaderLastVisit).mockResolvedValue(null);
  vi.mocked(getReaderNewsItems).mockResolvedValue([]);
  vi.mocked(hydrateReaderPage).mockResolvedValue([]);
});

it("starts profile and policy gate before candidates finish", async () => {
  let release!: () => void;
  vi.mocked(getReaderNewsItems).mockReturnValue(
    new Promise((resolve) => {
      release = () => resolve([]);
    }),
  );
  vi.mocked(getFeedbackProfileForUser).mockResolvedValue(buildFeedbackProfile([]));
  vi.mocked(getRecommendationPolicyGate).mockRejectedValue(new Error("unavailable"));
  const page = getReaderFeedPage(
    "reader",
    request,
    Promise.resolve({
      ...DEFAULT_DIGEST_SETTINGS,
      personalizationEnabled: true,
      recommendationPolicyMode: "v2",
    }),
  );
  expect(getReaderLastVisit).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(getFeedbackProfileForUser).toHaveBeenCalledOnce();
  expect(getRecommendationPolicyGate).toHaveBeenCalledOnce();
  release();
  expect((await page).totalCount).toBe(0);
});

it.each([null, "2026-01-02T10:00:00Z"])(
  "keeps supplied visit %s and skips disabled preferences",
  async (previousVisitAt) => {
    const page = await getReaderFeedPage(
      "reader",
      { ...request, previousVisitAt },
      Promise.resolve({
        ...DEFAULT_DIGEST_SETTINGS,
        personalizationEnabled: false,
        recommendationPolicyMode: "v1",
      }),
    );
    expect(page.previousVisitAt).toBe(previousVisitAt);
    expect(getReaderLastVisit).not.toHaveBeenCalled();
    expect(getFeedbackProfileForUser).not.toHaveBeenCalled();
    expect(getRecommendationPolicyGate).not.toHaveBeenCalled();
  },
);

it("reselects only once when records disappear and never exposes partial candidates", async () => {
  const row = {
    id: "x",
    category: "Software",
    title: "Test",
    summary: "Text",
    source: "Test",
    sourceVariants: [],
    changedFields: [],
    topicTags: [],
    entityTags: [],
    scoreComponents: {},
    editorialScore: 70,
    sourceCount: 1,
  } as unknown as NewsItemWithState;
  vi.mocked(getReaderNewsItems).mockResolvedValue([row]);
  vi.mocked(hydrateReaderPage).mockResolvedValue([null]);
  const page = await getReaderFeedPage(
    "reader",
    { ...request, sort: "latest" },
    Promise.resolve(DEFAULT_DIGEST_SETTINGS),
  );
  expect(getReaderNewsItems).toHaveBeenCalledTimes(2);
  expect(Object.values(page.grouped).flat()).toEqual([]);
  expect(getFeedbackProfileForUser).not.toHaveBeenCalled();
});

it.each(["v1", "v2"] as const)("matches the full profile ranking, groups, counts and cursor in %s", async (mode) => {
  const { rankReaderItems, groupReaderItems } = await import("./reader-feed-ranking");
  const { encodeFeedCursor } = await import("./reader-feed");
  const rankedAt = "2026-12-10T12:00:00.000Z";
  const previousVisitAt = "2026-12-10T07:00:00.000Z";
  const rows = Array.from({ length: 501 }, (_, i) => ({
    id: String(i).padStart(3, "0"),
    category: "Software / IT",
    title: "Test",
    summary: "Description",
    source: i % 2 ? "Example" : "Other",
    digestDate: "2026-12-10",
    firstSelectedAt: i % 2 ? rankedAt : previousVisitAt,
    lastSelectedAt: rankedAt,
    changedFields: [],
    sourceVariants: [],
    topicTags: [],
    entityTags: [],
    scoreComponents: {},
    editorialScore: 90 - (i % 50),
    sourceCount: 1,
    readAt: i % 2 ? rankedAt : null,
    savedAt: i === 500 ? rankedAt : null,
  })) as unknown as NewsItemWithState[];
  const rich = buildFeedbackProfile([
    { category: "Software", sentiment: "more", source: "Example", title: "Test", summary: "Description" },
  ]);
  vi.mocked(getRecommendationPolicyGate).mockResolvedValue({ passed: true } as Awaited<
    ReturnType<typeof getRecommendationPolicyGate>
  >);
  vi.mocked(getFeedbackProfileForUser).mockResolvedValue(rich);
  vi.mocked(getReaderNewsItems).mockResolvedValue(rows);
  vi.mocked(hydrateReaderPage).mockImplementation(async (_user, items) => items.map(item => rows.find(row => row.id === item.id)!));
  for (const sort of ["for-you", "latest", "top"] as const) {
    const ranked = rankReaderItems(rows, rich, sort, previousVisitAt, Date.parse(rankedAt), mode);
    const selection = {
      ...request,
      sort,
      rankedAt,
      previousVisitAt,
      rankingContextId: "10000000-0000-4000-8000-000000000001",
    };
    const page = await getReaderFeedPage(
      "reader",
      { ...selection, cursor: encodeFeedCursor(ranked[79].id) },
      Promise.resolve({ ...DEFAULT_DIGEST_SETTINGS, personalizationEnabled: true, recommendationPolicyMode: mode }),
    );
    const slice = ranked.slice(80, 100);
    expect(page.grouped).toEqual(
      sort === "latest" ? { top: slice, more: [], actionable: [], worthKnowing: [] } : groupReaderItems(slice),
    );
    expect(page.nextCursor).toBe(encodeFeedCursor(ranked[99].id));
    expect(page.totalCount).toBe(501);
    expect(page.viewCounts).toEqual({ all: 501, unread: 251, saved: 1, archived: 0 });
    expect(page.feedCounts).toEqual({ all: 501, software: 501, security: 0, ai: 0, business: 0, geopolitics: 0 });
  }
  expect(getFeedbackProfileForUser).toHaveBeenCalledOnce();
});
