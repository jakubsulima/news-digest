import { describe, expect, it } from "vitest";

import type { NewsItemWithState } from "./news";
import { buildFeedbackProfile } from "./reader-feedback";
import {
  filterFeedItems,
  groupReaderItems,
  priorityLabel,
  rankReaderItems,
  READER_RANKING_POLICY_VERSION,
} from "./reader-feed-ranking";

function item(id: string, overrides: Partial<NewsItemWithState> = {}): NewsItemWithState {
  return {
    archivedAt: null,
    category: "Software / Engineering",
    changedFields: ["new"],
    digestDate: "2026-07-11",
    digestRunId: "run-latest",
    editorialScore: 60,
    entityTags: [],
    externalId: `story:${id}`,
    feedback: null,
    feedbackReason: null,
    firstSelectedAt: "2026-07-11T08:00:00.000Z",
    id,
    importanceScore: 60,
    lastMaterialChangeAt: "2026-07-11T08:00:00.000Z",
    lastSelectedAt: "2026-07-11T08:00:00.000Z",
    noteCount: 0,
    practicalBucket: "product_trend",
    preview: null,
    publishedAt: "2026-07-11T07:00:00.000Z",
    readAt: null,
    recommendedAction: null,
    savedAt: null,
    scoreComponents: {},
    selectionScore: 60,
    source: "Example",
    sourceCount: 1,
    sourceUrl: `https://example.com/${id}`,
    sourceVariants: [],
    storyClusterId: id,
    summary: "A software platform release",
    title: `Story ${id}`,
    topicTags: ["software"],
    updateHistory: [],
    whyInteresting: null,
    ...overrides,
  };
}

describe("reader feed ranking", () => {
  it.each(["v1","v2"] as const)("orders by article date then first appearance and ID in %s",mode=>{
    const items=[item("b",{publishedAt:"2026-07-11T13:00:00Z"}),item("a",{publishedAt:"2026-07-11T13:00:00Z"}),
      item("morning",{publishedAt:"2026-07-11T09:00:00Z"}),item("undated",{publishedAt:null})];
    expect(rankReaderItems(items,buildFeedbackProfile([]),"latest",null,Date.now(),mode).map(r=>r.id))
      .toEqual(["a","b","morning","undated"]);
  });

  it("supports top, latest, and personalized ordering", () => {
    const items = [
      item("older-top", { category: "Business", editorialScore: 90, lastSelectedAt: "2026-07-10T08:00:00.000Z", source: "Top Source", summary: "Macro markets report", topicTags: ["markets"] }),
      item("newer", { editorialScore: 72, lastSelectedAt: "2026-07-11T09:00:00.000Z", source: "Preferred" }),
    ];
    const profile = buildFeedbackProfile([{ category: "Software", sentiment: "more", source: "Preferred", summary: "software platform", title: "Platform" }]);
    const now = Date.parse("2026-07-11T10:00:00.000Z");

    expect(rankReaderItems(items, profile, "top", null, now)[0].id).toBe("older-top");
    expect(rankReaderItems(items, profile, "latest", null, now)[0].id).toBe("newer");
    expect(rankReaderItems(items, profile, "for-you", null, now)[0].id).toBe("newer");
  });

  it("adds sort-specific, versioned decision metadata without changing order", () => {
    const items = [
      item("older-top", { editorialScore: 90, lastSelectedAt: "2026-07-10T08:00:00.000Z" }),
      item("newer", { editorialScore: 72, lastSelectedAt: "2026-07-11T09:00:00.000Z" }),
    ];
    const profile = buildFeedbackProfile([]);
    const now = Date.parse("2026-07-11T10:00:00.000Z");
    const top = rankReaderItems(items, profile, "top", null, now);
    const latest = rankReaderItems(items, profile, "latest", null, now);
    const personalized = rankReaderItems(items, profile, "for-you", null, now);

    expect(top.map((value) => value.id)).toEqual(["older-top", "newer"]);
    expect(top[0]).toMatchObject({
      isExploration: false,
      modelRank: 0,
      policyVersion: READER_RANKING_POLICY_VERSION,
      rankScore: 90,
      rankingScoreComponents: { editorial: 90 },
    });
    expect(latest.map((value) => value.id)).toEqual(["newer", "older-top"]);
    expect(latest[0]).toMatchObject({ modelRank: 0, rankScore: null });
    expect(latest[0].rankingScoreComponents).toHaveProperty("selectedAt");
    expect(personalized.every((value, index) => value.modelRank === index)).toBe(true);
    expect(personalized.every((value) => value.policyVersion === READER_RANKING_POLICY_VERSION)).toBe(true);
  });

  it("uses v2 caps and version metadata only after activation", () => {
    const profile = buildFeedbackProfile(Array.from({ length: 10 }, () => ({
      category: "Software",
      sentiment: "more" as const,
      source: "Preferred",
      summary: "software agents platform",
      title: "Agents platform",
    })));
    const ranked = rankReaderItems(
      [item("preferred", { source: "Preferred" })],
      profile,
      "for-you",
      null,
      Date.parse("2026-07-11T10:00:00.000Z"),
      "v2",
    );

    expect(ranked[0].policyVersion).toBe("reader-ranking-v2");
    expect(ranked[0].rankingScoreComponents.preference).toBe(9);
  });

  it("filters latest, history, and since-visit periods", () => {
    const items = [
      item("old", { digestDate: "2026-07-10", firstSelectedAt: "2026-07-10T08:00:00.000Z", lastMaterialChangeAt: null }),
      item("updated", { digestDate: "2026-07-10", firstSelectedAt: "2026-07-10T08:00:00.000Z", lastMaterialChangeAt: "2026-07-11T09:00:00.000Z" }),
      item("latest"),
    ];
    const common = { feed: "all" as const, latestDigestDate: "2026-07-11", latestDigestRunId: null, previousVisitAt: "2026-07-11T07:00:00.000Z", view: "all" as const };

    expect(filterFeedItems(items, { ...common, period: "latest" }).map((value) => value.id)).toEqual(["latest"]);
    expect(filterFeedItems(items, { ...common, period: "since-visit" }).map((value) => value.id)).toEqual(["updated", "latest"]);
    expect(filterFeedItems(items, { ...common, period: "history" })).toHaveLength(3);
  });

  it("shows only the newest run when several digests share the same date", () => {
    const items = [
      item("earlier", { digestRunId: "run-earlier", lastSelectedAt: "2026-07-11T08:00:00.000Z" }),
      item("latest-1", { digestRunId: "run-latest", lastSelectedAt: "2026-07-11T10:00:00.000Z" }),
      item("latest-2", { digestRunId: "run-latest", lastSelectedAt: "2026-07-11T10:00:00.000Z" }),
    ];

    expect(filterFeedItems(items, {
      feed: "all",
      latestDigestDate: "2026-07-11",
      latestDigestRunId: "run-latest",
      period: "latest",
      previousVisitAt: null,
      view: "all",
    }).map((value) => value.id)).toEqual(["latest-1", "latest-2"]);
  });

  it("groups top, actionable, worth-knowing, and remaining stories without duplication", () => {
    const profile = buildFeedbackProfile([]);
    const ranked = rankReaderItems(
      Array.from({ length: 22 }, (_, index) => item(String(index), { editorialScore: 100 - index, practicalBucket: index === 6 ? "security_risk" : "product_trend" })),
      profile,
      "top",
      null,
      Date.parse("2026-07-11T10:00:00.000Z"),
    );
    const grouped = groupReaderItems(ranked);
    const ids = [grouped.top, grouped.actionable, grouped.worthKnowing, grouped.more].flat().map((value) => value.id);

    expect(grouped.top).toHaveLength(5);
    expect(grouped.actionable.map((value) => value.id)).toEqual(["6"]);
    expect(new Set(ids).size).toBe(22);
    expect(priorityLabel(85)).toBe("Critical");
    expect(priorityLabel(54)).toBe("Background");
  });
});

it.each(["v1", "v2"] as const)("preserves complete latest/top decisions without preferences in %s", (mode) => {
  const rows = Array.from({ length: 25 }, (_, i) => item(String(i), { editorialScore: (i % 4) + 70 }));
  const rich = buildFeedbackProfile([
    { category: "Software", sentiment: "more", source: "Example", summary: "software platform", title: "Platform" },
  ]);
  for (const sort of ["latest", "top"] as const) {
    const rank = (profile: typeof rich) =>
      rankReaderItems(rows, profile, sort, "2026-07-10T00:00Z", Date.parse("2026-07-11T10:00Z"), mode);
    expect(rank(rich)).toEqual(rank(buildFeedbackProfile([])));
  }
});
