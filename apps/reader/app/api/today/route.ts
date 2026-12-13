import { getLatestDigestBrief } from "@/lib/digest-brief";
import { getCurrentReader } from "@/lib/auth";
import { getToday, todayDetails } from "@/lib/today";
import { createSupabaseAdminClient } from "@/lib/supabase";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getCurrentReader();
  if (!user) return new Response(null, { status: 401, headers });
  const p = new URL(request.url).searchParams;
  try {
    if (p.has("brief") && p.get("version"))
      return Response.json(await getLatestDigestBrief(user.id, p.get("version")!), { headers });
    const data = p.has("id")
      ? await todayDetails(p.get("version")!, p.get("id")!)
      : await getToday(user.id, {
          ...Object.fromEntries(p),
          continuation: p.get('continuation') === '1',
          since: p.has("since") ? p.get("since") || null : undefined,
        });
    if (data && "items" in data && p.has("cursor") && p.get("continuation") === "1") {
      const { items, cursor, version } = data;
      return Response.json({ items, cursor, version }, { headers });
    }
    return Response.json(data, { status: data ? 200 : 404, headers });
  } catch {
    return new Response(null, { status: 400, headers });
  }
}

export async function POST(request: Request) {
  const user = await getCurrentReader();
  if (!user) return new Response(null, { status: 401 });
  const { version } = await request.json();
  const { error } = await createSupabaseAdminClient().rpc("mark_today", { p_user: user.id, p_run: version });
  return new Response(null, { status: error ? 400 : 204 });
}
