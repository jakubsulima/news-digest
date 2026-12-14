import edition from "./fixtures/edition-2026-12-13.json";
import { expect, it } from "vitest";
import type { DigestBrief, DigestBriefSection } from "./digest-brief";
import {
  eventId, previewSentence, readingIntro, readingSections, selectLead, storyCopy,
  storyFact, storyPreview, storyText,
} from "./story-text";

it("skips the headline and keeps a complete sentence including abbreviations", () => {
  const title = "Metro wydłuża kursy";
  const fact = "Ostatni pociąg odjedzie o godz. 23.30.";
  const text = title + "! " + fact + " Zmiana obowiązuje do piątku.";
  expect(storyFact(text, title)).toBe(fact);
  expect(storyText(text, title, fact)).toEqual(["Zmiana obowiązuje do piątku."]);
});

it("omits a duplicate, teaser or truncated text", () => {
  expect(storyFact("New airport service.", "New airport service")).toBe("");
  expect(storyFact("Read more about the change…")).toBe("");
  expect(storyFact("Nowe zasady obowiązują od…")).toBe("");
});

const item = { title: "New timetable", summary: "Trains run at night.", language: "en", limited: false };
const translation = { title: "Nowy rozkład", summary: "Pociągi kursują nocą." };
const highlight = { whatHappened: "Nowy rozkład.", whyItMatters: "Podróżni zdążą na poranny lot." };

it("pairs a Polish translation with the consequence even when the highlight repeats the title", () => {
  expect(storyPreview(item, translation, highlight, "", "")).toEqual({
    title: translation.title, description: translation.summary, impact: highlight.whyItMatters,
  });
  expect(storyPreview(item, translation, highlight, "", highlight.whyItMatters).impact).toBe("");
  expect(storyPreview(item, translation, { ...highlight, whyItMatters: translation.summary }, "", "").impact).toBe("");
});

it("uses the Polish briefing before an untranslated preview only for unrestricted material", () => {
  expect(storyPreview(item, null, undefined, translation.summary, "").description).toBe(translation.summary);
  expect(storyPreview({ ...item, limited: true }, null, highlight, translation.summary, "")).toEqual({
    title: item.title, description: item.summary, impact: "",
  });
});

it("does not put the original description below a translated headline", () => {
  const source = { ...translation, language: "pl", limited: false };
  expect(storyPreview(source, { title: item.title, summary: "" }, undefined, "", "", "en").description).toBe("");
  expect(storyPreview(source, { title: item.title, summary: "" }, undefined, item.summary, "", "en").description).toBe(item.summary);
});

it("does not repeat the on-screen lead when the publisher has no extra detail", () => {
  const lead = "Miasto zamknęło most kolejowy przed remontem.";
  expect(previewSentence(lead, "", lead)).toBe("");
});


const ref = (id: string, cluster = id) => ({
  newsItemId: id, publicationId: "run", storyClusterId: cluster, source: "Daily", sourceUrl: null, title: "Headline " + id,
});
const section = (id: string, category: string, text: string, cluster = id): DigestBriefSection => ({
  title: "Topic " + id, category, paragraphs: [{ text, references: [ref(id, cluster)] }],
});
const morning: DigestBrief = {
  digestDate: "2026-12-13", summary: "The agency suspended operations. Other systems are offline.",
  coverageNote: "", summaryReferences: [], watchlist: [], readingTimeMinutes: 2,
  highlights: [{ ...ref("a"), supportsSummary: true, whatHappened: "The agency suspended operations.", whyItMatters: "Employees lost access to Teams." }],
  sections: [
    section("a", "Technology", "Agency staff lost access to mail."),
    section("b", "Technology", "Other systems are offline."),
    section("c", "Politics", "Leaders from 35 countries will meet in Miami."),
  ],
};

it("selects different subjects with their own citations, including a second story from the same publisher", () => {
  const featured = [{ newsItemId: "c", title: "Leaders travel to Miami" }];
  const lead = selectLead(morning, featured, "en");
  expect(lead.text).toBe("The agency suspended operations. Leaders from 35 countries will meet in Miami.");
  expect(lead.facts.map(f => f.references[0].newsItemId)).toEqual(["a", "c"]);
  expect(selectLead(morning, featured, "en")).toEqual(lead);
});

it("does not split a collective attribution or use a context-dependent sentence", () => {
  const mixed = section("b", "Politics", "Leaders are meeting today.");
  mixed.paragraphs[0].references.push(ref("c"));
  expect(eventId(mixed.paragraphs[0].references)).toBeUndefined();
  const brief = { ...morning, sections: [mixed, section("d", "Politics", "It will take three days.")] };
  expect(selectLead(brief, [], "en").facts.map(f => f.event)).toEqual(["a", "a"]);
  expect(selectLead({ ...brief, highlights: [] }, [], "en").facts).toEqual([]);
});

it("keeps the two orjson reports apart unless their cluster is confirmed", () => {
  const [one, two] = structuredClone(edition.sections.filter(s => /orjson/i.test(s.title)));
  expect(readingSections([one, two])).toHaveLength(2);
  two.paragraphs[0].references[0].storyClusterId = one.paragraphs[0].references[0].storyClusterId;
  expect(readingSections([one, two])[0].paragraphs).toEqual([...one.paragraphs, ...two.paragraphs]);
  expect(one.paragraphs).toHaveLength(1);
});

it("collapses only a repeated lead and keeps dependent context together", () => {
  const first = "The agency suspended operations.";
  expect(readingIntro(first, first.toUpperCase()).visible).toBe("");
  expect(readingIntro(morning.summary, first).visible).toBe("Other systems are offline.");
  const dependent = first + " It will reopen tomorrow.";
  expect(readingIntro(dependent, first).visible).toBe(dependent);
});

it("retains numeric, status and attribution changes and expands long sentences in place", () => {
  const lead = "Według A zamknięto 12 szkół.";
  for (const change of ["Według B zamknięto 12 szkół.", "Według A nie zamknięto 12 szkół.", "Według A zamknięto 13 szkół."])
    expect(storyCopy(change, "", lead, "").full).toBe(change);
  const long = "Dzisiaj " + "kolejne słowa ".repeat(20) + "kończą zdanie.";
  expect(storyCopy(long, "", "", "")).toMatchObject({ full: long, origin: "description", short: expect.stringMatching(/…$/) });
});

it("keeps the December 13 digest, card copy and introduction tied to their own references", () => {
  const featured = edition.sections.slice(0, 3).map(s => ({
    title: s.title, newsItemId: s.paragraphs[0].references[0].newsItemId,
  }));
  const lead = selectLead(edition, featured, "pl");
  expect(lead.text).toHaveLength(219);
  expect(lead.facts.map(f => f.references[0].newsItemId)).toEqual(featured.slice(0, 2).map(f => f.newsItemId));
  expect(lead.facts[1].text).toContain("35 państw");
  expect(edition.summaryReferences.some(r => r.newsItemId === featured[1].newsItemId)).toBe(false);
  const first = edition.highlights[0];
  const copy = storyCopy(first.whatHappened, first.whyItMatters, lead.text, featured[0].title);
  expect(copy.origin).toBe("impact");
  expect(copy.short).toContain("Teams");
  expect(copy.extra).toEqual([]);
});

it("protects the sign, date and unit in similar facts", () => {
  const initial = "Wynik 13 grudnia wyniósł +12%.";
  expect(storyCopy("WYNIK  13 grudnia wyniósł +12%.", "", initial, "").full).toBe("");
  for (const change of ["Wynik 13 grudnia wyniósł -12%.", "Wynik 14 grudnia wyniósł +12%.", "Wynik 13 grudnia wyniósł +12 zł."])
    expect(storyCopy(change, "", initial, "").full).toBe(change);
});
