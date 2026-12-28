import type { DigestBrief, DigestBriefReference, DigestBriefSection } from "./digest-brief";
import type { ReaderLocale } from "./reader-locale";

const segmenter = new Intl.Segmenter("pl", { granularity: "sentence" });
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function storyText(text: string, ...shown: string[]) {
  const skip = new Set(shown.map(sentenceKey));
  const parts: string[] = [];
  for (const { segment } of segmenter.segment(text.trim())) {
    const sentence = segment.trim();
    const previous = parts.at(-1);
    if (previous && /\b(?:np|m\.in|ok|godz|mln|tys|proc|dr|prof|Mr|Mrs|Dr|vs)\.$/i.test(previous))
      parts[parts.length - 1] += " " + sentence;
    else parts.push(sentence);
  }
  return parts.filter((part) => !skip.has(sentenceKey(part)));
}

export function storyFact(text: string, ...titles: string[]) {
  return (
    storyText(text, ...titles).find(
      (s) =>
        s.length <= 280 &&
        normalize(s).split(" ").length >= 3 &&
        !/(?:…|\.\.\.|\?|:)$/u.test(s) &&
        !/^(?:https?:|czytaj więcej|read more|zobacz też)/i.test(s),
    ) ?? ""
  );
}

export function storyPreview(
  item: { title: string; summary: string; language?: string; limited: boolean },
  translation: { title: string; summary: string } | null,
  highlight: { whatHappened: string; whyItMatters: string } | undefined,
  paragraph: string,
  lead: string,
  locale: "pl" | "en" = "pl",
) {
  const title = translation?.title || item.title;
  const titles = [title, item.title];
  const fact = !item.limited && highlight ? storyFact(highlight.whatHappened, ...titles) : "";
  const localized = fact || translation?.summary || (item.language === locale ? item.summary : "") ||
    (!item.limited && storyFact(paragraph, ...titles));
  const description = localized || (translation ? "" : item.summary);
  const why = highlight?.whyItMatters.trim() ?? "";
  const impact = why && localized && !item.limited && !/^Selected as\b/i.test(why)
    ? storyFact(why, ...titles, description, ...storyText(lead))
    : "";
  return { title, description, impact };
}

// Keep quantities, units and dates together when a complete sentence won't fit.
export function storyExcerpt(text: string, limit = 160) {
  const sentences = storyText(text);
  const complete = sentences.find(s => s.length <= limit && /[.!?][”"»)]?$/u.test(s) && !s.endsWith("..."));
  if (complete) return complete;
  if (text.length <= limit) return text;
  const words = text.trim().split(/\s+/u);
  let end = 0;
  let length = 0;
  while (end < words.length && length + words[end].length < limit) {
    length += words[end++].length + 1;
  }
  // Don't break between an approximation, a number, a month or a unit.
  const quantity = /^(?:około|ponad|about|around|nearly|over|mln|mld|tys\.|million|billion)$/iu;
  const month = /^(?:January|February|March|April|May|June|July|August|September|October|November|December)$/i;
  while (end < words.length && end > 0) {
    const previous = words[end - 1];
    if (!quantity.test(previous) && !/\d,?$/u.test(previous) &&
        !(month.test(previous) && /^\d/.test(words[end])) &&
        !(/^\d{4}\b/.test(words[end]) && /^\d/.test(words[end - 2] ?? ""))) break;
    end++;
  }
  if (!end || end === words.length) return text;
  return words.slice(0, end).join(" ").replace(/[,;:–-]+$/, "") + "…";
}

// Compare word prefixes so Polish case endings don't hide a repeated headline.
function sharedTerms(text: string, other: string) {
  const stems = (value: string) => new Set(
    normalize(value).split(" ").filter(word => word.length >= 4).map(word => word.slice(0, 5)),
  );
  const terms = stems(other);
  return [...stems(text)].filter(word => terms.has(word)).length;
}

// Keep signs, percentages, punctuation inside dates and source attribution.
const sentenceKey = (s: string) => s.trim().toLowerCase().replace(/\s+/gu, " ").replace(/[.!]$/, "");

export function storyCopy(description: string, impact: string, lead: string, title: string, context = "") {
  const seen = new Set([title, ...storyText(lead)].map(sentenceKey));
  const options = [];
  for (const [origin, text] of [["description", description], ["impact", impact], ["context", context]] as const) {
    for (const sentence of storyText(text)) {
      const key = sentenceKey(sentence);
      if (seen.has(key)) continue;
      seen.add(key);
      if (origin === "context" && !independent(sentence)) continue;
      options.push({ origin, sentence });
    }
  }
  const main = options.find(o => o.origin === "description" && o.sentence.length <= 160) ?? options.find(o => o.origin === "description");
  const consequence = options.find(o => o.origin === "impact");
  const chosen = main && consequence && sharedTerms(main.sentence, lead + " " + title) >= 4
    ? consequence : main ?? consequence ?? options[0];
  const full = chosen?.sentence ?? "";
  return {
    origin: chosen?.origin,
    full,
    short: storyExcerpt(full),
    extra: options.filter(o => o !== chosen && o.origin !== "context").map(o => o.sentence),
  };
}

export function previewSentence(description: string, impact: string, lead: string) {
  return storyCopy(description, impact, lead, "").short;
}

export function briefExcerpt(summary: string, headline: string) {
  const sentences = storyText(summary);
  const facts = sentences.filter(s =>
    /[.!?][”"»)]?$/u.test(s) && !s.endsWith("...") &&
    !/^(?:w tym wydaniu|w dzisiejszym (?:wydaniu|przeglądzie)|dzisiejsze wydanie|in this (?:edition|briefing)|today.s (?:edition|briefing))\b/iu.test(s)
  );
  const first = facts[0] ?? sentences[0] ?? "";
  const overlaps = sharedTerms(first, headline);
  const context = facts.find(s => normalize(s) !== normalize(first) && normalize(s) !== normalize(headline));
  return context && (overlaps >= 2 || normalize(first) === normalize(headline)) ? first + " " + context : first;
}

type Featured = { newsItemId: string; title: string };
type Fact = {
  text: string;
  event: string;
  topic: string;
  locale: ReaderLocale;
  references: DigestBriefReference[];
};
export type MobileLead = { text: string; facts: Fact[] };

function independent(text: string) {
  return /[.!][”"»)]?$/u.test(text) && !text.endsWith("...") &&
    !/^(?:to|ta|te|ten|tym|jego|jej|ich|one|on|ona|oni|ono|firma|agencja|test|the test|badanie|źródło|zmiana|dlatego|ponadto|równolegle|jednak|natomiast|według niego|w związku z tym|doszło do niego|zapowiedział|przyznał|it|this|that|these|those|they|he|she|its|their|however|also|the company|selected as)(?:[\s,.:]|$)/iu.test(text);
}

export function eventId(refs: DigestBriefReference[]) {
  if (!refs.length || refs.some(r => !r.newsItemId)) return undefined;
  const ids = new Set(refs.map(r => r.storyClusterId || r.newsItemId));
  return ids.size === 1 ? [...ids][0] : undefined;
}

function topicFor(category: string, sentence: string) {
  // Broad editorial categories such as "World" can also carry security reports.
  if (/cyber|włamani|zero-day|data breach/i.test(sentence)) return "security";
  const area = category.split("/").map(s => s.trim().toLowerCase()).find(s => !["świat", "world", ""].includes(s));
  if (/cyber|security|bezpieczeństwo/.test(area ?? "")) return "security";
  return area ?? "";
}

export function selectLead(brief: DigestBrief, featured: Featured[], locale: ReaderLocale): MobileLead {
  const facts: Fact[] = [];
  const topics = new Map<string, string>();
  const titles = new Set(featured.map(i => sentenceKey(i.title)));
  for (const section of brief.sections) {
    for (const paragraph of section.paragraphs) {
      const event = eventId(paragraph.references);
      if (event && !topics.has(event)) topics.set(event, section.category);
    }
  }

  function add(text: string, references: DigestBriefReference[]) {
    const event = eventId(references);
    if (!event || references.some(r => !r.publicationId || !r.title || !r.source)) return;
    for (const sentence of storyText(text)) {
      if (!independent(sentence) || sentence.length > 220 || sentence.split(/\s+/).length < 3) continue;
      if (titles.has(sentenceKey(sentence)) || facts.some(f => sentenceKey(f.text) === sentenceKey(sentence))) continue;
      const topic = topicFor(topics.get(event) ?? "", sentence);
      facts.push({ text: sentence, event, topic, references, locale });
    }
  }

  for (const highlight of brief.highlights) add(highlight.whatHappened, [highlight]);
  for (const section of brief.sections) {
    for (const paragraph of section.paragraphs) add(paragraph.text, paragraph.references);
  }
  for (const h of brief.highlights) {
    if (sentenceKey(h.whyItMatters) !== sentenceKey(h.whatHappened)) add(h.whyItMatters, [h]);
  }
  if (!facts.length) return { text: briefExcerpt(brief.summary, featured[0]?.title ?? ""), facts: [] };

  const first = facts[0];
  const fits = (a: Fact, b: Fact) => a.text.length + b.text.length + 1 <= 230;
  const different = (f: Fact) => f.event !== first.event && first.topic && f.topic && f.topic !== first.topic;
  const alternatives = facts.filter(different);
  function addsDetail(fact: Fact) {
    const title = featured.find(story => fact.references.some(r => r.newsItemId === story.newsItemId))?.title;
    if (!title) return true;
    const known = new Set(normalize(title).split(" "));
    return normalize(fact.text).split(" ").some(word => (word.length >= 4 || /\d/.test(word)) && !known.has(word));
  }
  // Try a shorter fact about the first event before settling for one subject.
  for (const main of [first, ...facts.filter(f => f.event === first.event && f.text.length < first.text.length)]) {
    const second = alternatives.find(f => fits(main, f) && addsDetail(f)) ?? alternatives.find(f => fits(main, f));
    if (second) return { text: main.text + " " + second.text, facts: [main, second] };
  }
  const other = facts.find(f => f.event !== first.event && fits(first, f) && addsDetail(f))
    ?? facts.find(f => f.event !== first.event && fits(first, f));
  const effect = facts.find(f => f.event === first.event && fits(first, f) &&
    brief.highlights.some(h => h.whyItMatters === f.text) && f !== first);
  const second = other ?? effect;
  const selected = second ? [first, second] : [first];
  return { text: selected.map(f => f.text).join(" "), facts: selected };
}

export function readingSections(sections: DigestBriefSection[]) {
  const groups = new Map<string, DigestBriefSection>();
  const ordered: DigestBriefSection[] = [];
  for (const section of sections) {
    const event = eventId(section.paragraphs.flatMap(p => p.references));
    const existing = event && groups.get(event);
    if (existing) existing.paragraphs.push(...section.paragraphs);
    else {
      const copy = { ...section, paragraphs: [...section.paragraphs] };
      if (event) groups.set(event, copy);
      ordered.push(copy);
    }
  }
  return ordered;
}

export function readingIntro(summary: string, lead: string) {
  const seen = new Set(storyText(lead).map(sentenceKey));
  const sentences = storyText(summary);
  const start = sentences.findIndex(s => !seen.has(sentenceKey(s)));
  if (start < 0) return { collapsed: summary, visible: "" };
  if (!start || !independent(sentences[start])) return { collapsed: "", visible: summary };
  return { collapsed: sentences.slice(0, start).join(" "), visible: sentences.slice(start).join(" ") };
}

// Compare source text, never a translation against an original.
export function storyChange(current: { title: string; summary: string }, previous: typeof current) {
  const clean = (s: string) => s.trim().replace(/\s+/g, " ");
  const before = storyText(previous.summary).map(clean);
  const after = storyText(current.summary).map(clean);
  const added = after.find(s => !before.includes(s));
  const removed = before.find(s => !after.includes(s));
  if (added && added.length <= 420) {
    return { now: added, before: removed && removed.length <= 420 ? removed : undefined };
  }
  if (clean(current.title) !== clean(previous.title)) {
    return { now: current.title, before: previous.title };
  }
  return null;
}
