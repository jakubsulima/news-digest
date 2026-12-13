import "server-only";
import type { Publication } from "./today-model";

type Entry = { expires: number; bytes: number; rows: Promise<Publication[]> };
const entries = new Map<string, Entry>();
const MAX_BYTES = 4 * 1024 * 1024;

export function dayHeadings(
  edition: { date: string; version: string; until: string; revision?: string },
  load: () => Promise<Publication[]>,
) {
  if (!edition.revision) return load();
  const key = JSON.stringify([1, edition.date, edition.version, edition.until, edition.revision]);
  const now = Date.now();
  for (const [id, entry] of entries) if (entry.expires <= now) entries.delete(id);
  const existing = entries.get(key);
  if (existing) return existing.rows;
  const entry: Entry = { expires: now + 60000, bytes: 0, rows: load() };
  entries.set(key, entry);
  const evict = () => entries.delete(entries.keys().next().value!);
  while (entries.size > 8) evict();
  entry.rows = entry.rows
    .then((rows) => {
      if (entries.get(key) === entry) {
        entry.bytes = Buffer.byteLength(JSON.stringify(rows));
        if (entry.bytes > MAX_BYTES) entries.delete(key);
        while ([...entries.values()].reduce((sum, row) => sum + row.bytes, 0) > MAX_BYTES) evict();
      }
      return rows;
    })
    .catch((error) => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    });
  return entry.rows;
}
