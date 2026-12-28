import { z } from "zod";
import { getCurrentReader } from "@/lib/auth";
import { pushConfig, pushEndpoint, pushKeys } from "@/lib/edition-push";
import { createSupabaseAdminClient } from "@/lib/supabase";
import { getReaderLocale } from "@/lib/reader-locale-server";

const input = z.object({
  action: z.enum(["enable", "disable", "status"]),
  endpoint: pushEndpoint,
  keys: pushKeys.optional(),
});

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("content-type") !== "application/json") return new Response(null, { status: 403 });
  const reader = await getCurrentReader();
  if (!reader) return new Response(null, { status: 401 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { action, endpoint, keys } = parsed.data;
  if (action === "enable" && (!keys || !pushConfig())) return new Response(null, { status: 400 });
  const { data, error } = await createSupabaseAdminClient().rpc("edition_device", {
    p_owner: reader.id, p_action: action, p_endpoint: endpoint, p_keys: keys ?? null, p_locale: await getReaderLocale(),
  });
  if (error) return new Response(null, { status: 503 });
  return Response.json({ ok: data });
}
