import type { DigestBriefWatchItem, DigestBriefReference } from "./digest-brief";
import { isUuid } from "./reader-note-types";
import { storyText } from "./story-text";

// Only separate an explicit, trailing calendar date. Preserve qualifiers like "until".
const deadline = /\s+((?:do|od|na|until|by|on|from|through)\s+(?:\d{1,2}\s+(?:stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)\s+\d{4}(?:\s+(?:roku|r\.))?|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}))\.?$/iu;

export function watchSignal({ signal, why }: DigestBriefWatchItem) {
  const match = signal.trim().match(deadline);
  const title = match ? signal.trim().slice(0, match.index) : signal;
  const explanation = storyText(why, signal, title).find(sentence =>
    !/^(?:To podany w źródle termin działań dla |This is the deadline given in the source)/i.test(sentence)
  );
  return { title, date: match?.[1] ?? "", explanation };
}

export function noteSources(references: DigestBriefReference[]) {
  const valid = references.filter(r => isUuid(r.newsItemId) && isUuid(r.publicationId) && r.title.trim() && r.source.trim());
  return [...new Map(valid.map(r => [r.newsItemId, r])).values()];
}

export function watchDraft(signal: string, source: DigestBriefReference) {
  return [signal.trim(), source.source, source.sourceUrl].filter(Boolean).join("\n");
}
