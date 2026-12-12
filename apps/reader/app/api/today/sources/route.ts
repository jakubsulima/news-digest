import { z } from "zod";
import { getCurrentOperator } from "@/lib/operator";
import { todaySources } from "@/lib/today-sources";
import { confirmReaderSourceDiscovery, discoverReaderSource } from "@/lib/source-discovery";
import { createSupabaseAdminClient } from "@/lib/supabase";
import { dismissSourcePortfolioSuggestion } from "@/lib/source-portfolio";

export async function GET() {
  if (!(await getCurrentOperator())) return new Response(null, { status: 403 });
  return Response.json(await todaySources());
}
const state = z.object({
  enabled: z.boolean(),
  selectionMode: z.enum(["always_on", "blocked", "auto"]),
  muted: z.boolean(),
});
const patch = z.object({ id: z.uuid(), before: state, after: state });
export async function POST(req: Request) {
  if (!(await getCurrentOperator())) return new Response(null, { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json")) return new Response(null, { status: 415 });
  try {
    const body = await req.json();
    if (body.action === "discover") return Response.json(await discoverReaderSource(z.url().max(2000).parse(body.url)));
    if (body.action === "confirm") return Response.json(await confirmReaderSourceDiscovery(body.input));
    if (body.action === "dismiss") await dismissSourcePortfolioSuggestion(z.uuid().parse(body.id));
    else {
      const { id, before, after } = patch.parse(body);
      if (after.selectionMode !== "auto" && after.enabled !== (after.selectionMode === "always_on")) throw Error();
      const { error } = await createSupabaseAdminClient()
        .from("reader_sources")
        .update({ enabled: after.enabled, selection_mode: after.selectionMode, suggestions_muted: after.muted })
        .eq("id", id)
        .eq("enabled", before.enabled)
        .eq("selection_mode", before.selectionMode)
        .eq("suggestions_muted", before.muted)
        .select("id")
        .single();
      if (error) return new Response(null, { status: 409 });
    }
    return Response.json({ ok: true });
  } catch {
    return new Response(null, { status: 400 });
  }
}
