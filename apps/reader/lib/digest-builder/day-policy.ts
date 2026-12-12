import type { DigestFeedTargets } from "../digest-settings";
import { cleanArticleSummary, plainTextFromHtml } from "../text";
import { compactText } from "./utils";

export function wideDayTargets(input: DigestFeedTargets) {
  const keys = Object.keys(input) as (keyof DigestFeedTargets)[];
  const total = keys.reduce((sum, k) => sum + input[k], 0);
  if (!total) return { ...input };
  const share = (k: keyof DigestFeedTargets) => (input[k] * 30) / total;
  const targets = { ...input };
  for (const k of keys) targets[k] = Math.max(input[k] > 0 ? 1 : 0, Math.floor(share(k)));
  while (keys.reduce((sum, k) => sum + targets[k], 0) > 30) {
    const [key] = keys.filter((k) => targets[k] > 1).sort((a, b) => targets[b] - share(b) - (targets[a] - share(a)));
    targets[key]--;
  }
  const left = 30 - keys.reduce((sum, k) => sum + targets[k], 0);
  for (const k of keys
    .filter((k) => input[k] > 0)
    .sort((a, b) => (share(b) % 1) - (share(a) % 1))
    .slice(0, left))
    targets[k]++;
  return targets;
}
export function normalizedStory(title: string, summary: string, limit: number) {
  return (
    plainTextFromHtml(title) +
    " " +
    compactText(cleanArticleSummary(summary, title) || plainTextFromHtml(title), limit)
  )
    .toLowerCase()
    .replace(/[\s“”"„]+/gu, "");
}

export function diverseCandidates<T extends { id: string }>(ranked: T[], groups: Map<string, string>, limit: number) {
  const seen = new Set<string>();
  const primary: T[] = [],
    others: T[] = [];
  for (const a of ranked) {
    const key = groups.get(a.id) ?? a.id;
    (seen.has(key) ? others : primary).push(a);
    seen.add(key);
  }
  return [...primary, ...others].slice(0, limit);
}

// Bound the total number of sockets and serialize requests to each host.
export async function fetchByHost<T, R>(values: T[], host: (v: T) => string, work: (v: T) => Promise<R>, limit = 8) {
  const queues = new Map<string, number[]>(),
    out: R[] = [];
  values.forEach((value, i) => {
    const key = host(value);
    queues.set(key, [...(queues.get(key) ?? []), i]);
  });
  const pending = [...queues.values()];
  await Promise.all(
    Array.from({ length: Math.min(limit, pending.length) }, async () => {
      while (pending.length) {
        const queue = pending.shift()!;
        for (const i of queue) out[i] = await work(values[i]);
      }
    }),
  );
  return out;
}
