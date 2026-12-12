import { expect, it } from "vitest";
import { storyFact, storyText } from "./story-text";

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
