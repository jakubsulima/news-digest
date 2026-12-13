import { expect, it, vi } from "vitest";
import { dayHeadings } from "./day-headings";
import type { Publication } from "./today-model";

it("shares only pinned raw headings, drops errors, expires and bounds entries", async () => {
  const edition = { date: "2026-12-13", version: "run", until: "2026-12-13T10:00:00Z", revision: "one" };
  const load = vi.fn(async (): Promise<Publication[]> => []);
  load.mockRejectedValueOnce(Error("offline"));
  await expect(dayHeadings(edition, load)).rejects.toThrow("offline");
  await Promise.all([dayHeadings(edition, load), dayHeadings(edition, load)]);
  expect(load).toHaveBeenCalledTimes(2);
  await dayHeadings({ ...edition, revision: "two" }, load);
  await dayHeadings({ ...edition, until: edition.until + "1" }, load);
  expect(load).toHaveBeenCalledTimes(4);
  for (let i = 0; i < 8; i++) await dayHeadings({ ...edition, version: String(i) }, load);
  await dayHeadings(edition, load);
  expect(load).toHaveBeenCalledTimes(13);
  vi.useFakeTimers();
  try {
    vi.advanceTimersByTime(60001);
    await dayHeadings(edition, load);
    expect(load).toHaveBeenCalledTimes(14);
    load.mockResolvedValueOnce([{ title: "x".repeat(4 * 1024 * 1024) } as Publication]);
    await dayHeadings({ ...edition, version: "big" }, load);
    await dayHeadings({ ...edition, version: "big" }, load);
    expect(load).toHaveBeenCalledTimes(16);
  } finally {
    vi.useRealTimers();
  }
});
