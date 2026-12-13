import { describe, expect, it, vi } from "vitest";

import type { ReaderNote } from "./reader-note-types";
import { createSupabaseAdminClient } from "./supabase";
import { createReaderNote, noteMatchesQuery, parseCreateReaderNoteInput, parseUpdateReaderNoteInput } from "./reader-notes";

const newsItemId = "0f61a512-8b52-4f9a-9d89-dffdf4db93d6";

describe("reader notes", () => {
  it("accepts a quote without a comment", () => {
    expect(parseCreateReaderNoteInput({ kind: "knowledge", newsItemId, noteText: "", quoteText: "Important fact" }))
      .toMatchObject({ kind: "knowledge", noteText: "", quoteText: "Important fact" });
  });

  it("rejects empty and oversized note input", () => {
    expect(parseCreateReaderNoteInput({ kind: "thought", newsItemId, noteText: "" })).toBeNull();
    expect(parseCreateReaderNoteInput({ kind: "thought", newsItemId, noteText: "x".repeat(10_001) })).toBeNull();
  });

  it("accepts only supported updates", () => {
    expect(parseUpdateReaderNoteInput({ status: "done" })).toEqual({ status: "done" });
    expect(parseUpdateReaderNoteInput({ status: "deleted" })).toBeNull();
    expect(parseUpdateReaderNoteInput({})).toBeNull();
  });

  it("searches comments, quotes, stories, sources, topics, and entities", () => {
    const note: ReaderNote = {
      articleId: null,
      createdAt: "2026-07-20T10:00:00Z",
      entityTags: ["OpenAI"],
      id: "note-1",
      kind: "research",
      newsItemId,
      noteText: "Sprawdzić wpływ na rynek",
      publishedAt: null,
      quotePrefix: null,
      quoteSuffix: null,
      quoteText: "Nowy model zwiększa wydajność.",
      source: "Example Source",
      sourceUrl: "https://example.com/story",
      status: "open",
      storyClusterId: null,
      title: "Nowy model AI",
      topicTags: ["inference"],
      updatedAt: "2026-07-20T10:00:00Z",
    };

    expect(noteMatchesQuery(note, "openai")).toBe(true);
    expect(noteMatchesQuery(note, "wydajność")).toBe(true);
    expect(noteMatchesQuery(note, "energia")).toBe(false);
  });
});

vi.mock("./supabase", () => ({ createSupabaseAdminClient: vi.fn() }));

it("replays only the same submitted note after a lost response", async () => {
  const requestId = "8d94ca6a-a600-4d59-8fb4-408d69f0b697";
  const payload = { kind: "thought", newsItemId, noteText: "Reminder", requestId };
  expect(parseCreateReaderNoteInput({ ...payload, requestId: "bad" })).toBeNull();
  const input = parseCreateReaderNoteInput(payload)!;
  expect(input.requestId).toBe(requestId);
  let row: Record<string, unknown> | undefined;
  const query = {
    select: () => query,
    eq: vi.fn(() => query),
    insert(data: Record<string, unknown>) {
      row ??= data;
      return query;
    },
    maybeSingle: () => ({ data: row }),
    single: () => ({ error: { code: "23505" } }),
  };
  vi.mocked(createSupabaseAdminClient).mockReturnValue({
    from: (table: string) => table === "news_items"
      ? { select: () => ({ eq: () => ({ maybeSingle: () => ({ data: { id: newsItemId, title: "News" } }) }) }) }
      : query,
  } as unknown as ReturnType<typeof createSupabaseAdminClient>);
  expect(await createReaderNote("reader", input)).toMatchObject({ id: requestId, noteText: "Reminder" });
  expect(query.eq).toHaveBeenCalledWith("user_id", "reader");
  expect(query.eq).toHaveBeenCalledWith("news_item_id", newsItemId);
  expect(query.eq).toHaveBeenCalledWith("id", requestId);
  await expect(createReaderNote("reader", { ...input, noteText: "Other" })).rejects.toMatchObject({ code: "23505" });
});
