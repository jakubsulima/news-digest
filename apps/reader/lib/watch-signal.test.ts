import { expect, it } from "vitest";
import { noteSources, watchDraft, watchSignal } from "./watch-signal";

const source = {
  newsItemId: "110d1a4a-b64a-4690-9bea-6bb65c4af608", publicationId: "1b04fd8b-cec7-4b98-9732-115d2bd53db0",
  title: "Article", source: "Publisher", sourceUrl: "https://example.org/news",
};
const signal = "Planowane wsparcie do 31 maja 2027 roku.";

it("keeps conditions and the original date exactly once in a draft", () => {
  expect(watchSignal({ signal, why: signal, references: [source] })).toEqual({
    title: "Planowane wsparcie", date: "do 31 maja 2027 roku", explanation: undefined,
  });
  expect(watchDraft(signal, source)).toBe([signal, source.source, source.sourceUrl].join("\n"));
  expect(watchSignal({ signal: "Support may last until May 31, 2027.", why: "", references: [] })).toMatchObject({
    title: "Support may last", date: "until May 31, 2027",
  });
});

it("never derives dates from the current day or guesses a source", () => {
  for (const text of ["Podpisanie w przyszłym roku.", "Decyzja w ciągu dwóch tygodni.", "No date given."])
    expect(watchSignal({ signal: text, why: "", references: [] })).toMatchObject({ title: text, date: "" });
  expect(noteSources([{ ...source, publicationId: undefined }, { ...source, newsItemId: "bad" }])).toEqual([]);
  const other = { ...source, newsItemId: "510da8d7-432a-4c3c-93da-3e89f989f7bc" };
  expect(noteSources([source, source, other])).toEqual([source, other]);
});
