const segmenter = new Intl.Segmenter("pl", { granularity: "sentence" });
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function storyText(text: string, ...shown: string[]) {
  const skip = new Set(shown.map(normalize));
  const parts: string[] = [];
  for (const { segment } of segmenter.segment(text.trim())) {
    const sentence = segment.trim();
    const previous = parts.at(-1);
    if (previous && /\b(?:np|m\.in|ok|godz|mln|tys|proc|dr|prof|Mr|Mrs|Dr|vs)\.$/i.test(previous))
      parts[parts.length - 1] += " " + sentence;
    else parts.push(sentence);
  }
  return parts.filter((part) => !skip.has(normalize(part)));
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
