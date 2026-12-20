import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { TodayPage } from "@/lib/today";
import { ReaderLocaleProvider } from "./reader-locale-provider";
import { coverageLabel, TodayBrief } from "./digest-brief";
import { briefExcerpt, previewSentence, storyExcerpt } from "@/lib/story-text";
import type { DigestBrief } from "@/lib/digest-brief";
import { previewFor, Story, StoryActions, visibleChanges } from "./today";

vi.mock("@/lib/actions", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const item: TodayPage["items"][number] = {
  sourceUrl: null, related: undefined, relatedLinks: undefined,
  news_item_id: "1", digest_run_id: "run", title: "Original headline", source: "Daily",
  language: "en", limited: false, feed: "software", change: "earlier", tags: { kind: null },
  first: "2026-12-13T05:07:00Z", article_date: null, translation: null, translating: true,
  summary: "A useful summary.", sourceCount: 1, saved: false, read: false, votes: {}, noteCount: 0,
};

function story(data: typeof item, open = false, mobile = true) {
  return renderToStaticMarkup(
    <ReaderLocaleProvider locale="pl">
      <Story item={data} featured open={open} preview={previewFor(data, "pl")}
        showChange={false} mobile={mobile} onToggle={() => {}} onPatch={() => {}} />
    </ReaderLocaleProvider>,
  );
}

it("labels the original headline and only falls back to the source if it is missing", () => {
  const html = story(item);
  expect(html).toContain('lang="en">Original headline');
  expect(html).toContain("Trwa tłumaczenie");
  expect(html).not.toContain("Pokaż oryginał");
  expect(story({ ...item, title: "" })).toContain("Daily · Pokaż oryginał");
});

it.each([true, false])("only shows the selected summary below metadata when expanded (mobile=%s)", mobile => {
  const summary = "Pełna treść wiadomości " + "z ważnym kontekstem ".repeat(9) + "na końcu.";
  const data = { ...item, summary, language: "pl" };
  const closed = story(data, false, mobile);
  expect(closed).toContain(data.title);
  expect(closed).toContain('aria-expanded="false"');
  expect(closed).not.toContain("Pełna treść wiadomości");
  expect(closed).not.toContain("<a ");
  const opened = story(data, true, mobile);
  expect(opened).toContain('aria-expanded="true"');
  expect(opened.indexOf(summary)).toBeGreaterThan(opened.indexOf("</time>"));
  expect(opened.indexOf(summary)).toBeLessThan(opened.indexOf("Dodaj notatkę"));
  expect(opened.split(summary)).toHaveLength(2);
});

it("shows only paragraphs and watch signals citing the selected publication", () => {
  const ref = { newsItemId: "1", publicationId: "run", source: "Daily", sourceUrl: null, title: "Headline" };
  const other = { ...ref, newsItemId: "2" };
  const edition: DigestBrief = {
    digestDate: "2026-12-13", summary: "", coverageNote: "", readingTimeMinutes: 1,
    highlights: [], summaryReferences: [],
    sections: [{ title: "Shared topic", category: "AI", paragraphs: [
      { text: "Shared analysis", references: [other, ref] },
      { text: "Another story", references: [other] },
      { text: "Old analysis", references: [{ ...ref, publicationId: "old" }] },
    ] }],
    watchlist: [
      { signal: "Relevant signal", why: "Reason", references: [ref] },
      { signal: "Other signal", why: "Reason", references: [other] },
    ],
  };
  const render = (id: string) => renderToStaticMarkup(
    <Story item={{ ...item, news_item_id: id }} featured open edition={edition}
      preview={previewFor(item, "en")} showChange={false} onToggle={() => {}} onPatch={() => {}} />,
  );
  const html = render("1");
  expect(html).toContain("Shared analysis");
  expect(html).toContain("Relevant signal");
  expect(html).not.toMatch(/Another story|Old analysis|Other signal/);
  expect(render("3")).toContain("no separate analysis");
  const grouped = renderToStaticMarkup(
    <Story item={{ ...item, news_item_id: "3", related: [{ id: "1", run: "run", source: "Daily" }] }}
      featured open edition={edition} preview={previewFor(item, "en")} showChange={false}
      onToggle={() => {}} onPatch={() => {}} />,
  );
  expect(grouped).toContain("Shared analysis");
  expect(grouped).not.toContain("Old analysis");
});

it("keeps a selected empty filter and hides inactive zeros and first-visit changes", () => {
  const page = { counts: { new: 0, updated: 3 }, firstVisit: false };
  expect(visibleChanges(page, "new")).toEqual(["new", "updated"]);
  expect(visibleChanges(page)).toEqual(["updated"]);
  expect(visibleChanges({ ...page, firstVisit: true })).toEqual([]);
});

it("counts distinct stories in a partial brief and attaches reading time to the analysis", () => {
  const ref = { newsItemId: "1", source: "Daily", sourceUrl: "https://example.org/", title: "Title" };
  const html = renderToStaticMarkup(
    <TodayBrief total={3} interactionsByNewsItemId={{}} brief={{
      digestDate: "2026-12-13", scope: "day", summary: "Summary", coverageNote: "",
      highlights: [], watchlist: [], readingTimeMinutes: 5,
      summaryReferences: [{ ...ref, whatHappened: "Event" }],
      sections: [{ title: "Details", category: "AI", paragraphs: [{ text: "Text", references: [ref] }] }],
    }} />,
  );
  expect(html).not.toContain("Read analysis");
  expect(html).toContain("Daily summary");
  expect(html).toContain("Coverage · 1 / 3");
  expect(html).toContain("Full analysis and what to watch · 5 min");
  expect(html).toContain('href="https://example.org/"');
});

function mobileSummary(data: Partial<DigestBrief>) {
  const brief: DigestBrief = {
    digestDate: "2026-12-13", summary: "First sentence.", coverageNote: "",
    highlights: [], sections: [], summaryReferences: [], watchlist: [], readingTimeMinutes: 0,
    ...data,
  };
  return renderToStaticMarkup(<TodayBrief mobile brief={brief} total={3} interactionsByNewsItemId={{}} />);
}

it("provides direct actions only for available content", () => {
  const short = mobileSummary({});
  expect(short).toContain("Edition summary");
  expect(short).not.toContain("<button");
  const incomplete = mobileSummary({
    sections: [{ title: "Empty", category: "AI", paragraphs: [] }],
    watchlist: [{ signal: "", why: "", references: [] }],
  });
  expect(incomplete).not.toContain("<button");
  const long = mobileSummary({ summary: "First sentence. Additional context." });
  expect(long).toContain("Read in full");
  expect(long).not.toContain("Read analysis");
  expect(long).not.toContain("What to watch");
  const watch = mobileSummary({ summary: "", watchlist: [{ signal: "Signal", why: "Reason", references: [] }] });
  expect(watch).toContain("What to watch");
  expect(watch).not.toContain("Read analysis");
  expect(watch).not.toContain("0 min");
});

it("deduplicates coverage and shows the actual duration only for the full reading view", () => {
  const ref = { newsItemId: "1", title: "Test", source: "Daily", sourceUrl: null };
  const html = mobileSummary({
    scope: "day", summaryReferences: [{ ...ref, whatHappened: "Event" }],
    sections: [{ title: "Details", category: "AI", paragraphs: [{ text: "Text", references: [ref] }] }],
    watchlist: [{ signal: "Signal", why: "Reason", references: [ref] }], readingTimeMinutes: 8,
  });
  expect(html).toContain("Daily summary");
  expect(html).toContain("Analysis covers 1 story");
  expect(html).toContain("Read analysis · 8 min");
  expect(html).toContain("What to watch");
  expect(html).not.toContain("Details");
});

it("skips generic intros and adds context when Polish case endings differ", () => {
  expect(briefExcerpt("W tym wydaniu omawiamy wydarzenia. Brytyjska agencja zawiesiła prace. Ewakuowano budynek. Trwa kontrola.",
    "Przerwa w brytyjskiej agencji")).toBe("Brytyjska agencja zawiesiła prace. Ewakuowano budynek.");
});

it.each([
  ["około 35 państw", "około 35"],
  ["13 grudnia 2026 r.", "13"],
  ["12,5 %", "12,5"],
  ["35 procent", "35"],
  ["December 13, 2026", "December"],
])("does not split %s in a preview", (quantity, prefix) => {
  const lead = "Podano ";
  expect(storyExcerpt(lead + quantity + " podczas dzisiejszego spotkania w stolicy.", lead.length + prefix.length + 1))
    .toContain(quantity);
});

it.each([false, true])("labels icon buttons for read=%s", read => {
  const html = renderToStaticMarkup(
    <ReaderLocaleProvider locale="pl">
      <StoryActions item={{ ...item, read }} pending={false} onRead={() => {}} />
    </ReaderLocaleProvider>,
  );
  expect(html).toContain("Dodaj notatkę");
  expect(html).toContain(read ? "Oznacz jako nieprzeczytane" : "Oznacz jako przeczytane");
  expect(html).not.toContain('data-size="icon-lg"');
});

it("shows the consequence when the lead already tells the story", () => {
  const description = "Miasto zamknęło most kolejowy przed remontem.";
  expect(previewSentence(description, "Pociągi zmieniły trasę.", description)).toBe("Pociągi zmieniły trasę.");
  expect(previewSentence(description, "", description)).toBe("");
});

it("shows a translated summary without also displaying the source text", () => {
  const translation = { locale: "pl" as const, title: "Awaria usług", summary: "Pracownicy nie mieli dostępu do poczty." };
  const data = { ...item, translation };
  expect(story(data)).toContain(translation.title);
  expect(story(data)).not.toContain(translation.summary);
  expect(story(data, true)).toContain(translation.summary);
  expect(story(data, true)).not.toContain(item.summary);
  expect(story(item, true)).toContain(item.summary);
});

it("labels only known positive analysis counts in the reader's language", () => {
  const counts = [0, 1, 2, 5, 12, 22];
  expect(counts.map(n => coverageLabel(n, "pl"))).toEqual([
    "", "Analiza obejmuje 1 wydarzenie", "Analiza obejmuje 2 wydarzenia",
    "Analiza obejmuje 5 wydarzeń", "Analiza obejmuje 12 wydarzeń", "Analiza obejmuje 22 wydarzenia",
  ]);
  expect(counts.map(n => coverageLabel(n, "en"))).toEqual([
    "", "Analysis covers 1 story", "Analysis covers 2 stories", "Analysis covers 5 stories",
    "Analysis covers 12 stories", "Analysis covers 22 stories",
  ]);
});
