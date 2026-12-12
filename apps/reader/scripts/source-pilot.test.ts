import { it } from "vitest";
import { discoverSource } from "../lib/source-discovery/discovery";
import { fetchBoundedText } from "../lib/source-discovery/bounded-fetch";
import { parseSourceFeed } from "../lib/digest-builder/source-item-intake";
import { fetchArticleEnrichment } from "../lib/digest-builder/stage-runners/enrichment";
import type { RunArticle } from "../lib/digest-builder/run-articles";
import { briefSourceMaterials } from "../lib/brief-source-material";

// Network access only with an explicitly chosen channel. No writes or AI calls.
it.skipIf(!process.env.PILOT_URL)(
  "inspects public, dated RSS articles",
  async () => {
    const proposal = await discoverSource(process.env.PILOT_URL!);
    console.log(proposal);
    const { feedUrl: url, name, category } = proposal;
    const feed = await fetchBoundedText(url);
    const items = parseSourceFeed(feed.body, { name, category, url }, crypto.randomUUID());
    const seen = new Set<string>();
    for (const item of items) {
      if (!item.normalized_url || seen.has(item.normalized_url)) continue;
      if (seen.size >= 20) break;
      seen.add(item.normalized_url);
      const { title, summary } = item.raw_payload as { title: string; summary: string };
      console.log(item.published_at, item.normalized_url, title);
      if (!item.published_at || process.env.PILOT_ARTICLES !== "yes") continue;
      const article = {
        id: crypto.randomUUID(),
        source: name,
        title,
        canonical_url: item.normalized_url,
        raw_summary: summary,
      } as RunArticle;
      const start = Date.now();
      const result = await fetchArticleEnrichment(article);
      const materials = briefSourceMaterials(
        { canonicalArticleId: article.id },
        new Map([
          [
            article.id,
            {
              ...article,
              content_mode: result.analysis?.mode ?? "unknown",
              enriched_text: result.text || null,
            },
          ],
        ]),
      );
      console.log(
        JSON.stringify({
          ms: Date.now() - start,
          mode: result.analysis?.mode ?? result.status,
          reason: result.analysis?.reason ?? result.error,
          sample: materials[0]?.text.slice(0, 240),
        }),
      );
    }
  },
  360000,
);
