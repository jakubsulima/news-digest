import { NextResponse } from "next/server";

import { FeedExpired } from "@/lib/reader-feed-sql";
import { getCurrentReader } from "@/lib/auth";
import { normalizeReaderFeedId } from "@/lib/feed-categories";
import { decodeFeedCursor, getReaderFeedPage, listPage } from "@/lib/reader-feed";
import { normalizeFeedPeriod, normalizeFeedSort } from "@/lib/reader-feed-ranking";
import { normalizeReaderViewId } from "@/lib/reader-feed-filters";

export async function GET(request: Request) {
  const user = await getCurrentReader();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const parsedLimit = Number(params.get("limit") || NaN);
  const since = params.get("since");
  const previousVisitAt = since === "" ? null : since && !Number.isNaN(Date.parse(since)) ? new Date(since).toISOString() : undefined;
  const cursor = params.get("cursor");
  const rankedAt = params.get("rankedAt");
  const rankingContextId = params.get("rankingContextId");

  if (cursor && (cursor.length > 1024 || (!cursor.startsWith("v2.") && !decodeFeedCursor(cursor)))) {
    return NextResponse.json({ error: "Invalid feed cursor." }, { status: 400 });
  }

  try {
    const page = await getReaderFeedPage(user.id, {
      cursor,
      feed: normalizeReaderFeedId(params.get("feed") || undefined),
      limit: Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      period: normalizeFeedPeriod(params.get("period")),
      previousVisitAt,
      rankedAt,
      rankingContextId,
      sort: normalizeFeedSort(params.get("sort")),
      view: normalizeReaderViewId(params.get("view") || undefined),
    });
    return NextResponse.json(listPage(page), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof FeedExpired) return NextResponse.json({ error: "Feed context expired" }, { status: 409 });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not load the news feed." },
      { status: 500 },
    );
  }
}
