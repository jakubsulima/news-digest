import "server-only";

import type { Database } from "./database.types";
import { createSupabaseAdminClient } from "./supabase";

export type ReaderItemStateField = "read_at" | "saved_at" | "archived_at";

export async function setReaderItemState(
  userId: string,
  newsItemId: string,
  field: ReaderItemStateField,
  enabled: boolean,
) {
  const supabase = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const row: Database["public"]["Tables"]["reader_item_states"]["Insert"] = {
    news_item_id: newsItemId,
    user_id: userId,
  };

  row[field] = enabled ? now : null;

  const { error } = await supabase.from("reader_item_states").upsert(row, {
    onConflict: "news_item_id,user_id",
  });

  if (error) {
    throw error;
  }
}

export async function setReaderItemsRead(userId: string, newsItemIds: string[], enabled: boolean) {
  const supabase = createSupabaseAdminClient();
  const ids = [...new Set(newsItemIds)];
  const confirmed: string[] = [];
  const read_at = enabled ? new Date().toISOString() : null;
  for (let offset = 0; offset < ids.length; offset += 100) {
    const rows = ids.slice(offset, offset + 100).map((news_item_id) => ({ user_id: userId, news_item_id, read_at }));
    const { data, error } = await supabase
      .from("reader_item_states")
      .upsert(rows, { onConflict: "news_item_id,user_id" })
      .select("news_item_id");
    if (error) break;
    confirmed.push(...data.map((row) => row.news_item_id));
  }
  return confirmed;
}
