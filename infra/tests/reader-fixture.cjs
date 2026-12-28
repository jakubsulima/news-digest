const http = require("node:http");
function createFixture() {
  const state = { readerLocale: "pl", latestRun: null, delay: 0, briefDelay: 0, phase: "login", trace: [] };
  const user = { id: crypto.randomUUID(), email: "ci@example.com" };
  const run = crypto.randomUUID(),
    date = "2026-12-10",
    stamp = date + "T15:00:00Z";
  const rows = Array.from({ length: 501 }, (_, i) => ({
    id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0"),
    external_id: "sample" + i,
    story_cluster_id: crypto.randomUUID(),
    title: "Projekt " + (i + 1) + " wprowadza nowy sposób rozliczania dostępu do danych",
    summary:
      "Nowy cennik zacznie obowiązywać w marcu. Użytkownicy otrzymają dwa miesiące na zmianę planu i przeniesienie usług.",
    source: "Dziennik testowy",
    category: "Software / IT",
    source_url: "https://example.invalid/" + i,
    raw_payload: { digestRunId: i < 20 ? run : "older" },
    changed_fields: ["new"],
    first_selected_at: stamp,
    last_selected_at: i < 20 ? stamp : "2026-12-08T15:00:00Z",
    last_material_change_at: stamp,
    digest_date: date,
    source_count: 1,
    source_variants: [],
    topic_tags: [],
    entity_tags: [],
    editorial_score: 90 - (i % 50),
    selection_score: 90 - (i % 50),
    published_at: date + "T" + String(8 + (i % 7)).padStart(2, "0") + ":00:00Z",
  }));
  const highlights = rows.slice(0, 3).map((r, i) => ({
    newsItemId: r.id,
    source: r.source,
    title: r.title,
    supportsSummary: true,
    whatHappened: r.title,
    whyItMatters: "Firmy muszą uwzględnić nowe opłaty w budżetach na przyszły rok.",
  }));
  const summary = {
    digest_run_id: run,
    digest_date: date,
    created_at: stamp,
    summary:
      "Wydawcy zmieniają zasady korzystania z archiwów. Trzy największe serwisy wprowadzają rozliczenia zależne od liczby użytkowników. Pierwsze zmiany obejmą firmy z dużymi zespołami, a od marca także klientów indywidualnych. Podwyżki dotyczą głównie automatycznego dostępu do danych historycznych. Część usług pozostanie bezpłatna. Dostawcy opublikowali już warunki nowych planów i instrukcje migracji. Klienci mają dwa miesiące na przeniesienie danych oraz wybór nowej taryfy.",
    highlights,
    generation_kind: "ai",
    coverage_note: "Test",
    watchlist: [],
    sections: highlights.map((h) => ({
      category: "Biznes",
      title: h.title,
      paragraphs: [{ text: h.whyItMatters, references: [h] }],
    })),
  };

  const assert = require("node:assert/strict");
  const prior = crypto.randomUUID(),
    early = date + "T07:00:00Z";
  const publication = (row, i, at) => ({
    digest_run_id: at === early ? prior : run,
    report_date: date,
    story_cluster_id: row.story_cluster_id,
    news_item_id: row.id,
    category: row.category,
    score: row.editorial_score,
    article_date: row.published_at,
    published_at: at,
    title: row.title,
    summary: row.summary,
    source: row.source,
    source_url: row.source_url,
    language: "pl",
    limited: false,
    sources: [row.source],
    card: row,
    content_hash: at === stamp && i < 3 ? "v2" : "v1",
  });
  const ledger = [
    ...rows.slice(0, 18).map((r, i) => publication(r, i, early)),
    ...rows.slice(11, 25).map((r, i) => publication(r, i, stamp)),
  ];
  state.latestRun = run;
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1"),
      t = url.pathname.split("/").pop(),
      p = url.searchParams;
    res.setHeader("Content-Type", "application/json");
    const visit = t === "mark_today" || (t === "reader_profiles" && req.method === "POST");
    const event = { phase: state.phase, path: visit ? "visit" : t, start: performance.now() };
    state.trace.push(event);
    res.on("finish", () => {
      event.end = performance.now();
    });
    const delay = state.delay + (t === "digest_summaries" ? state.briefDelay : 0);
    if (t === "digest_summaries") await state.holdBrief;
    if (t === "reader_story_feedback" && p.get("story_cluster_id")?.split(",").length === 3) await state.holdActions;
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (t === "digest_summaries" && state.briefError) {
      res.writeHead(400);
      res.end("{}");
      return;
    }
    let data = [];
    if (t === "token")
      data = { access_token: "test-only", refresh_token: "fixture", expires_in: 3600, token_type: "bearer", user };
    else if (t === "user") data = state.otherReader ?? user;
    else if (t === "digest_publications") {
      data = ledger
        .filter((r) =>
          ["report_date", "digest_run_id", "news_item_id", "story_cluster_id"].every(
            (k) =>
              !p.has(k) ||
              (p.get(k).startsWith("eq.") && p.get(k).includes(r[k])) ||
              (p.get(k).startsWith("in.") && p.get(k).includes(r[k])),
          ),
        )
        .filter(
          (r) => !p.has("published_at") || Date.parse(r.published_at) <= Date.parse(p.get("published_at").slice(4)),
        )
        .reverse();
    } else if (t === "today_headings") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { p_date, p_until } = JSON.parse(body);
      data = ledger
        .filter((r) => r.report_date === p_date && Date.parse(r.published_at) <= Date.parse(p_until))
        .map(({ card, ...rest }) => rest);
    } else if (t === "news_items") {
      if (state.holdNews) await state.holdNews;
      data = rows.filter(
        (r) =>
          (!p.has("id") || p.get("id").includes(r.id)) &&
          (!p.has("raw_payload") ||
            JSON.parse(p.get("raw_payload").slice(3)).digestRunId === r.raw_payload.digestRunId),
      );
    } else if (t === "reader_story_feedback" && state.rich)
      data = rows
        .slice(0, 100)
        .filter((r) => !p.has("story_cluster_id") || p.get("story_cluster_id").includes(r.story_cluster_id))
        .map((r) => ({ story_cluster_id: r.story_cluster_id, sentiment: "more", reason: "topic", updated_at: stamp }));
    else if (t === "story_clusters")
      data = rows
        .filter((r) => p.get("id").includes(r.story_cluster_id))
        .map((r) => ({ ...r, id: r.story_cluster_id, canonical_title: r.title, latest_summary: r.summary }));
    else if (t === "digest_runs" && !p.has("status"))
      data = [
        {
          id: state.latestRun,
          status: state.failed ? "failed" : "succeeded",
          report_date: date,
          finished_at: stamp,
          metadata: { pipelineVersion: 2 },
        },
      ];
    else if (t === "digest_brief_jobs" && state.committedAt)
      data = [{ status: "generated", completed_at: state.committedAt }];
    else if (t === "digest_brief_jobs" && state.aiFailed) data = [{ status: "failed" }];
    else if (t === "pipeline_stage_runs" && !p.has("stage_name"))
      data = [
        { id: run, stage_name: "reader_publication", status: "succeeded" },
        ...(state.committedAt ? [{ id: "ai", stage_name: "ai_brief", status: "succeeded" }] : []),
      ];
    else if (t === "pipeline_stage_runs" && state.wholeDay && p.has("stage_name"))
      data = [{ metrics: { briefScope: "day" } }];
    else if (t === "digest_summaries")
      data = state.generated && (!p.has("digest_run_id") || p.get("digest_run_id") === "eq." + run) ? [summary] : [];
    else if (t === "source_run_observations") data = [{ source_name: "Nieczynny kanał" }];
    else if (t === "reader_item_states")
      data =
        p.has("news_item_id") && !p.get("news_item_id").includes(rows[500].id)
          ? []
          : [{ news_item_id: rows[500].id, saved_at: stamp }];
    else if (t === "reader_digest_settings") {
      if (req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          const update = JSON.parse(body);
          assert.equal(update.user_id, user.id);
          if ("reader_locale" in update) state.readerLocale = update.reader_locale;
          if ("stream_brief" in update) state.streamBrief = update.stream_brief;
          res.end("[]");
        });
        return;
      }
      data = [
        {
          stream_brief: state.otherReader ? null : state.streamBrief,
          reader_locale:
            state.otherReader && p.get("user_id") === "eq." + state.otherReader.id ? "en" : state.readerLocale,
          feed_targets: {},
          source_category_minimums: {},
          publish_top_n: 25,
          summary_max_chars: 700,
          minimum_importance_score: 55,
          source_budget: 30,
          source_probe_count: 2,
        },
      ];
    } else if (t === "reader_profiles")
      data = [
        {
          last_today_at: state.firstVisit ? null : early,
          last_feed_visited_at: state.firstVisit ? null : "2026-12-09T01:00:00Z",
        },
      ];
    if (Array.isArray(data)) {
      const start = Number(p.get("offset") || 0),
        select = p.get("select");
      data = data.slice(start, start + Number(p.get("limit") || 1000));
      if (select && select !== "*")
        data = data.map((row) =>
          Object.fromEntries(
            select.split(",").map((field) => {
              const [alias, path = alias] = field.trim().split(":");
              return [alias, path.split(/->>?/).reduce((v, k) => v?.[k], row)];
            }),
          ),
        );
      event.rows = data.length;
    }
    if (url.pathname.startsWith("/rest")) calls.push(t + "=" + data.length);
    res.end(JSON.stringify(data));
  });
  return { server, state, user, calls, rows, summary, highlights, ledger, date, stamp, publication, run, prior };
}
module.exports = { createFixture };
