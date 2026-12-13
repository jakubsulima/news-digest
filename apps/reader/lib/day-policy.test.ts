import { expect, it, vi } from "vitest";
import { diverseCandidates, fetchByHost, normalizedStory, wideDayTargets } from "./digest-builder/day-policy";
import { areLikelyDuplicateStories } from "./digest-builder/dedupe";
import { cardJob, validateDescription } from "./card-descriptions";
import { setReaderItemsRead } from "./reader-item-states";

vi.mock("server-only", () => ({}));
const upsert = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({ createSupabaseAdminClient: () => ({ from: () => ({ upsert }) }) }));

it("keeps every zero target disabled and redistributes a fixed total", () => {
  const base = { ai: 1, business: 3, geopolitics: 3, software: 0, security: 0 };
  const targets = wideDayTargets(base);
  expect(Object.values(targets).reduce((a, b) => a + b)).toBe(30);
  expect(targets).toMatchObject({ software: 0, security: 0 });
  expect(base.ai).toBe(1);
  expect(wideDayTargets({ ...base, ai: 0, business: 0, geopolitics: 0 }).ai).toBe(0);
});

it("takes one candidate per cluster before alternate sources", () => {
  const candidates = Array.from({ length: 60 }, (_, n) => ({ id: String(n) }));
  const groups = new Map(candidates.map(({ id }) => [id, String(Math.floor(Number(id) / 2))]));
  for (const n of [40, 60]) {
    const chosen = diverseCandidates(candidates, groups, n);
    expect(chosen).toHaveLength(n);
    expect(new Set(chosen.slice(0, 30).map((c) => groups.get(c.id))).size).toBe(30);
  }
  expect(normalizedStory("Fakt", "Zmiana  5%", 120)).toBe(normalizedStory("FAKT", "Zmiana 5%", 120));
  expect(normalizedStory("Fakt", "Zmiana 6%", 120)).not.toBe(normalizedStory("Fakt", "Zmiana 5%", 120));
});

it("serializes each host, bounds sockets and preserves input order", async () => {
  const active = new Set<string>();
  const values = ["a", "b", "a", "c", "b", "d"];
  const result = await fetchByHost(
    values,
    (v) => v,
    async (v) => {
      expect(active.has(v)).toBe(false);
      active.add(v);
      expect(active.size).toBeLessThanOrEqual(2);
      await Promise.resolve();
      active.delete(v);
      return v;
    },
    2,
  );
  expect(result).toEqual(values);
});

it("does not promote a proposal to law or accept an unsupported figure", () => {
  const material = {
    contentMode: "readable",
    title: "A bill",
    source: "News",
    url: "https://example.org",
    text: "The Commission proposed a bill to reduce costs by 20 percent.",
  };
  const original = {
    title: "Projekt Komisji",
    summary: "Komisja przedstawiła projekt obniżenia kosztów o 20 procent.",
    quote: material.text,
  };
  expect(validateDescription(original, material)).toBeTruthy();
  expect(validateDescription({ ...original, title: "Parlament przyjął ustawę" }, material)).toBeNull();
  expect(validateDescription({ ...original, title: "Koszty spadną o 80 procent" }, material)).toBeNull();
  expect(
    validateDescription({ ...original, quote: "A different quote that is not in this text" }, material),
  ).toBeNull();
  expect(cardJob("a", material, "en").key).not.toBe(cardJob("a", material, "pl").key);
  const polish = { ...material, text: original.summary };
  const english = { title: "Commission proposal", summary: material.text, quote: polish.text };
  expect(validateDescription(english, polish, "en")).toBeTruthy();
  expect(validateDescription({ ...english, title: "Parliament passed the bill" }, polish, "en")).toBeNull();
  expect(cardJob("a", material).key).toBe(cardJob("a", { ...material }).key);
  expect(cardJob("a", material).key).not.toBe(cardJob("b", material).key);
});

it("returns only confirmed IDs on second batch failure", async () => {
  const ids = Array.from({ length: 101 }, (_, i) => String(i));
  upsert
    .mockImplementationOnce((data) => ({ select: async () => ({ data }) }))
    .mockReturnValueOnce({ select: async () => ({ error: true }) });
  expect(await setReaderItemsRead("user", [...ids, "0"], true)).toEqual(ids.slice(0, 100));
  expect(upsert.mock.calls.map(([rows]) => rows.length)).toEqual([100, 1]);
});

it("links a recorded vote across languages without merging separate bills or conflicting reports", () => {
  const story = { id: "pl", title: "Sejm przyjął ustawę o energii, druk nr 1234" };
  const match = (title: string) => areLikelyDuplicateStories(story, { id: "en", title });
  expect(match("Polish parliament passed energy bill No. 1234")).toBe(true);
  expect(match("Sejm przyjął ustawę o energii, druk nr 1235")).toBe(false);
  expect(match("Sejm odrzucił ustawę o energii, druk nr 1234")).toBe(false);
});
