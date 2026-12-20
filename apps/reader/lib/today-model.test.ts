import { expect, it } from "vitest";
import { mergeDay, dayPage, type Publication } from "./today-model";
import { publicAffairs } from "./public-affairs";

const day = "2026-12-11";
const morning = day + "T06:00:00Z";
const afternoon = day + "T15:00:00Z";
function entry(n: number, at = morning): Publication {
  return {
    digest_run_id: at,
    report_date: day,
    published_at: at,
    article_date: null,
    story_cluster_id: String(n),
    news_item_id: String(n),
    category: "Business",
    score: 100 - n,
    title: "Decyzja " + n,
    source: "A",
    summary: "Fakt " + n,
    content_hash: "v1",
    sources: ["A"],
    limited: false,
  };
}
it("keeps all 25 stories through repeats, an empty run and delayed AI", () => {
  const first = Array.from({ length: 18 }, (_, i) => entry(i));
  const next = Array.from({ length: 14 }, (_, i) => ({
    ...entry(i + 11, afternoon),
    content_hash: i < 3 ? "v2" : "v1",
  }));
  const merged = mergeDay([...first, ...next, ...next], day, morning);
  const initial = dayPage(merged, {}, {});
  expect(initial.counts).toMatchObject({ all: 25, new: 7, updated: 3 });
  expect(initial.items).toHaveLength(15);
  expect(
    new Set([...initial.items, ...dayPage(merged, { offset: 15 }, {}).items].map((i) => i.news_item_id)).size,
  ).toBe(25);
  expect(dayPage(merged, { change: "new" }, {}).items).toHaveLength(7);
  expect(dayPage(merged, { change: "updated" }, {}).items).toHaveLength(3);
  expect(mergeDay([...first, ...next], day, morning)).toEqual(merged);
});
it("distinguishes return, confirmation, and material change even across midnight", () => {
  const prior = { ...entry(1), report_date: "2026-12-10", published_at: day + "T00:02:00Z" };
  const repeat = { ...entry(1), score: 20 };
  expect(mergeDay([prior, repeat], day, null)[0].change).toBe("earlier");
  expect(mergeDay([prior, { ...repeat, sources: ["A", "B"] }], day, null)[0].change).toBe("source");
  expect(mergeDay([prior, { ...repeat, content_hash: "v2" }], day, null)[0].change).toBe("updated");
  expect(mergeDay([repeat, { ...entry(2), title: repeat.title }], day, null)).toHaveLength(2);
});
it("uses institutions and actions, keeping proposals and votes distinct", () => {
  for (const text of ["Sejm przegłosował ustawę", "Polish parliament passed the bill"]) {
    expect(publicAffairs(text)).toMatchObject({ poland: true, politics: true, decision: true });
  }
  expect(publicAffairs("Komisja Europejska proponuje zmiany dla Polski")).toMatchObject({
    poland: true,
    eu: true,
    proposal: true,
  });
  expect(publicAffairs("PE ratio of the stock").eu).toBe(false);
});

it("deduplicates before ranking and pagination, including a low-ranked copy of a featured item", () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ ...entry(i), source_url: "https://example.org/article?id=" + i }));
  const copy = { ...entry(30), source_url: rows[2].source_url + "&utm_source=rss#intro" };
  const sameItem = { ...entry(31), news_item_id: rows[0].news_item_id };
  const stories = mergeDay([...rows, copy, sameItem], day, null);
  const first = dayPage(stories, {}, {});
  const more = dayPage(stories, { offset: first.next! }, {});
  expect(first.total).toBe(25);
  expect(first.counts.all).toBe(25);
  expect(more.next).toBeNull();
  expect([...first.items, ...more.items].map(i => i.news_item_id)).toEqual(rows.map(i => i.news_item_id));
  expect(dayPage(stories, { feed: stories[0].feed }, {}).total).toBe(25);
});

it("keeps a second publisher and their analysis on the current story", () => {
  const early = { ...entry(1), title: "Warszawa otwiera nowy most nad Wisłą dla rowerzystów",
    summary: "Przeprawa łączy dwa brzegi rzeki obok stacji metra.", source_url: "https://one.test/most" };
  const later = { ...entry(2, afternoon), title: "Warszawa otwiera nowy most nad Wisłą dla rowerzystów i pieszych",
    summary: early.summary, source: "B", sources: ["B"], source_url: "https://two.test/most" };
  const stories = mergeDay([later, early], day, null);
  expect(stories).toHaveLength(1);
  expect(stories[0]).toMatchObject({ title: later.title, first: morning, score: early.score,
    related: [{ id: "1", run: morning, url: early.source_url }] });
  expect(new Set(stories[0].sources)).toEqual(new Set(["A", "B"]));
});

it("keeps different decisions and distinct story numbers even with similar titles", () => {
  const one = { ...entry(1), title: "Rada miasta przyjęła projekt rozbudowy sieci tramwajowej",
    summary: "Trasa ma prowadzić do nowej dzielnicy." };
  const two = { ...entry(2), title: "Rada miasta przyjęła projekt rozbudowy sieci wodociągowej",
    summary: "Wodociągi obejmą dodatkowe osiedla na południu miasta." };
  expect(mergeDay([one, two], day, null)).toHaveLength(2);
  expect(mergeDay([one, two].map((s, i) => ({ ...s, title: one.title + " nr " + i, summary: one.summary })), day, null)).toHaveLength(2);
});
