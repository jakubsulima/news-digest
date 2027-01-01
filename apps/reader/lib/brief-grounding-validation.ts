import type { NvidiaDigestBrief } from "./ai-summary";
import { briefEvidence, type BriefInputV2 } from "./digest-brief-job";
import { unsupportedModelPriceClaims } from "./brief-price-validation";

function normalizeEnglishNumberWords(text: string) {
  const small = "zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen";
  const tens = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
  const underHundred = `(?:(?:${tens})(?:[ -]+(?:${small}))?|(?:${small}))`;
  // Consume the entire number, including compounds, but allow a following
  // hyphenated noun such as thirteen-year-old or twenty-one-million.
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}-])(?:(?:one|two|three|four|five|six|seven|eight|nine)[ -]+hundred(?:[ -]+(?:and[ -]+)?${underHundred})?|${underHundred})(?![\\p{L}\\p{N}])`, "giu");
  const values: Record<string, number> = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
    fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  };
  return text.replace(pattern, phrase => {
    let value = 0;
    for (const word of phrase.toLowerCase().split(/[ -]+/u)) {
      if (word === "hundred") value *= 100;
      else if (word !== "and") value += values[word];
    }
    return String(value);
  });
}

function numericValues(text: string, source = false) {
  // Be conservative for old frozen inputs without a language tag: recognize
  // comma grouping only in clearly English prose, never in Polish output.
  const englishMarkers = new Set(text.toLowerCase().match(/\b(?:the|of|to|and|with|for|from|than)\b/gu) || []);
  const polishMarkers = new Set(text.toLowerCase().match(/(?<!\p{L})(?:oraz|jest|wynosi|który|które|się|przez|państwa|budżetu|wonów)(?!\p{L})/gu) || []);
  const englishGrouping = source && englishMarkers.size >= 3 && !/\b(?:oraz|jest|wynosi|który|które|się)\b/iu.test(text);
  if (englishGrouping) {
    text = text.replace(/(?<![\d.,])\b\d{1,3}(?:,\d{3})+(?:\.\d+)?(?!\d|,\d)/gu, value => value.replace(/,/gu, ""));
  }
  if (source) {
    const dozens: Record<string, number> = { "half a": 6, a: 12, one: 12, two: 24, three: 36 };
    text = text.replace(/\b(half a|a|one|two|three) dozen\b/giu, (_, count: string) => String(dozens[count.toLowerCase()]));
    text = normalizeEnglishNumberWords(text);
  }
  const times = new Set<string>();
  const suffixedValues = new Set<string>();
  // English publishers also write 3.30am. Require AM/PM so an ordinary
  // decimal such as 3.30 seconds can never authorize a clock time.
  text = text.replace(/\b(\d{1,2})\.([0-5]\d)(?=\s*[ap]\.?m\.?(?!\w))/giu, "$1:$2");
  // Polish sources use a dot after an explicit clock label. Do not treat
  // unlabelled decimals (prices, measurements, versions) as clock times.
  text = text.replace(/(\bgodz(?:ina|inie|iny)?\.?\s+)([01]?\d|2[0-3])\.([0-5]\d)(?!\d)/giu, "$1$2:$3");
  // A compact clock needs an explicit zone to distinguish it from a year or count.
  text = text.replace(/\b([01]\d|2[0-3])([0-5]\d)(?=\s+(?:GMT|UTC)\b)/giu, "$1:$2");
  // Compare whole clock times, not their hour/minute fragments. A translation
  // from 10:00 p.m. to 22:00 must not authorize an unrelated quantity of 22.
  const withoutTimes = text.replace(/\b(\d{1,2})(?::([0-5]\d)\s*(a\.?m\.?|p\.?m\.?)?|(\s*(?:a\.?m\.?|p\.?m\.?)))(?!\w)/giu,
    (match, hourText: string, minuteText: string | undefined, marker: string | undefined, hourMarker: string | undefined) => {
      let hour = Number(hourText);
      const period = (marker || hourMarker || "").replace(/[.\s]/gu, "").toLowerCase();
      if (period ? hour < 1 || hour > 12 : hour > 23) return match;
      if (period) hour = hour % 12 + (period === "pm" ? 12 : 0);
      times.add(`time:${String(hour).padStart(2, "0")}:${minuteText || "00"}`);
      return " ";
    });
  // Some upstream extractors insert a space inside decimal numbers and model versions.
  const normalized = withoutTimes
    .replace(/(?<![\d.,])\b\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)/gu, (value) => value.replace(/\s/gu, ""))
    .replace(/\b(\d{1,3})\.\s+(\d{1,3})\b/gu, "$1.$2")
    // Keep ambiguous suffixes tied to their context: 1.4m wide and Y2K
    // are not scaled counts. Expand before comparison on both sides.
    .replace(/([$£€])\s*(\d+(?:[.,]\d+)?)\s*k\b/giu, "$1$2 thousand")
    .replace(/([$£€])\s*(\d+(?:[.,]\d+)?)\s*m\b/giu, "$1$2 million")
    .replace(/([$£€])\s*(\d+(?:[.,]\d+)?)\s*tn\b/giu, "$1$2 trillion")
    .replace(/\b(\d+(?:[.,]\d+)?)m(?=\s+(?:tonnes|(?:internal\s+)?transcripts)\b)/giu, "$1 million")
    .replace(/\b(\d+(?:[.,]\d+)?)M(?=[\s\u2010\u2011-]+tokens?\b)/gu, "$1 million")
    .replace(/\b(\d+(?:[.,]\d+)?)\s*bcm\b/giu, "$1 billion cubic metres")
    // B is ambiguous (bytes, part numbers). Expand it only when the adjacent
    // wording explicitly describes a model or its parameter count.
    .replace(/\b(\d+(?:[.,]\d+)?)B\b/gu, (match, coefficient: string, offset: number, fullText: string) => {
      const modelSize = /^[\s\u2010\u2011-]+(?:parameters?|model)\b/u.test(fullText.slice(offset + match.length));
      // Preserve exact shorthand as a distinct value too; copying "70B" must
      // not authorize a bare count of 70 or turn arbitrary bytes into billions.
      if (source || !modelSize) suffixedValues.add(`B:${Number(coefficient.replace(",", "."))}`);
      return modelSize ? `${coefficient} billion` : " ";
    })
    .replace(/(\d+(?:[.,]\d+)?)\s*(milion|miliard|bilion)(?:a|y|ów|owi|om|em|ach|ami)?(?![\p{L}\p{N}_])/giu,
      (_, coefficient: string, unit: string) => `${coefficient} ${{ milion: "million", miliard: "billion", bilion: "trillion" }[unit.toLowerCase()]}`)
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:tysiąc(?:a|e|owi|em|om|ach|ami)?|tysięcy)(?![\p{L}\p{N}_])/giu, "$1 thousand")
    // Output is Polish. Frozen sources can also be Polish, where bln means
    // trillion; require language evidence because English bln means billion.
    .replace(/(\d+(?:[.,]\d+)?)\s*bln\b\.?/giu,
      (match, coefficient: string) => source && polishMarkers.size < 2 ? match : `${coefficient} trillion`)
    // The Polish between/and form also shares the final magnitude. Require
    // the leading marker so unrelated counts joined by "a" stay separate.
    .replace(/\b((?:po)?między)\s+(\d+(?:[.,]\d+)?)\s+a\s+(\d+(?:[.,]\d+)?)\s*(thousand|million|billion|trillion|tys|mln|mld|bn|mn)\b/giu,
      (_, marker: string, from: string, to: string, unit: string) => `${marker} ${from} ${unit} – ${to} ${unit}`)
    // A range shares its trailing magnitude: 15–16 mld means 15bn–16bn.
    // Expand before scaling so the first endpoint is never compared as 15.
    .replace(/\b(\d+(?:[.,]\d+)?)\s*(?:[–—-]|do\b|to\b)\s*([$£€]?\s*)(\d+(?:[.,]\d+)?)\s*(thousand|million|billion|trillion|tys|mln|mld|bn|mn)\b/giu,
      (_, from: string, _currency: string, to: string, unit: string) => `${from} ${unit} – ${to} ${unit}`)
    // English attributive amounts use a hyphen: a $14-billion arms deal.
    .replace(/(\d+(?:[.,]\d+)?)[\s\u2010\u2011-]*(thousand|million|billion|trillion|tys|mln|mld|bn|mn)\b\.?/giu,
      (_, coefficient: string, unit: string) => {
        const scale: Record<string, number> = { thousand: 1e3, tys: 1e3, million: 1e6, mln: 1e6, mn: 1e6,
          billion: 1e9, mld: 1e9, bn: 1e9, trillion: 1e12 };
        return String(Number((Number(coefficient.replace(",", ".")) * scale[unit.toLowerCase()]).toPrecision(15)));
      });
  const values = new Set([...times, ...suffixedValues, ...[...normalized.matchAll(/\d+(?:[.,]\d+)?/gu)]
    .map((match) => String(Number(match[0].replace(",", "."))))]);
  for (const match of normalized.matchAll(/\b(?:19|20)(\d)0s\b/giu)) values.add(String(Number(match[1]) * 10));
  return values;
}

export function unsupportedNumericClaims(brief: NvidiaDigestBrief, input: BriefInputV2) {
  const errors: string[] = [];
  const check = (text: string, articleIndexes: number[], label: string) => {
    const articles = [...new Set(articleIndexes)].flatMap((index) => input.articles[index] ? [input.articles[index]] : []);
    // A publisher's numeric brand is attribution, not a factual quantity.
    // Match only cited publishers, including the name without its English
    // edition label. Strip the whole name on both sides rather than allowing
    // its digits as unrelated counts in the briefing.
    const publishers = [...new Set(articles.flatMap(article => [article.source, ...briefEvidence(article).sourceMaterials.map(material => material.source)])
      .flatMap(name => [name.trim(), name.trim().replace(/\s+English$/iu, "")])
      .filter(name => /\d/u.test(name)))].sort((a, b) => b.length - a.length);
    const publisherPattern = publishers.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${publishers
      .map(name => name.split(/\s+/u).map(part => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("\\s+"))
      .join("|")})(?![\\p{L}\\p{N}])`, "giu") : null;
    const withoutPublishers = (value: string) => publisherPattern ? value.replace(publisherPattern, " ") : value;
    const sourceTexts = articles.flatMap((article) => {
      const { sourceMaterials: materials, summary } = briefEvidence(article);
      const storyContext = [article.title, summary].filter(Boolean).join("\n");
      return materials.length ? materials.map((material) => `${storyContext}\n${material.title}\n${material.text}`) : [storyContext];
    });
    const sourceValues = new Set(sourceTexts.flatMap(text => [...numericValues(withoutPublishers(text), true)]));
    const missing = [...numericValues(withoutPublishers(text))].filter((value) => !sourceValues.has(value));
    if (missing.length) errors.push(`${label} contains numbers absent from its cited sources: ${missing.slice(0, 8).join(", ")}.`);
  };
  check(brief.summary, brief.summaryArticleIndexes, "Lead");
  brief.highlights.forEach((highlight) => check(`${highlight.whatHappened} ${highlight.whyItMatters}`, [highlight.articleIndex], `Highlight ${highlight.articleIndex}`));
  brief.sections.forEach((section) => {
    const indexes = [...new Set(section.paragraphs.flatMap(paragraph => paragraph.articleIndexes))];
    check(section.title, indexes, `Section ${indexes.join(",")} title`);
    section.paragraphs.forEach((paragraph) =>
      check(paragraph.text, paragraph.articleIndexes, `Section ${paragraph.articleIndexes.join(",")}`));
  });
  brief.watchlist.forEach((item) => check(`${item.signal} ${item.why}`, item.articleIndexes, "Watchlist"));
  return errors.slice(0, 12);
}

export function validateBriefGrounding(brief: NvidiaDigestBrief, input: BriefInputV2) {
  return [...unsupportedNumericClaims(brief, input), ...unsupportedModelPriceClaims(brief, input)].slice(0, 12);
}
