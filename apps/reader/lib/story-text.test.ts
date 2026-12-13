import { expect, it } from "vitest";
import { storyFact, storyPreview, storyText } from "./story-text";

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
