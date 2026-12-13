const http = require("node:http");
const { chromium } = require("playwright");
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
let readerLocale = "pl";
let wholeDay = false,
  firstVisit = false,
  failed = false,
  aiFailed = false;
let generated = false,
  latestRun = run;
const calls = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1"),
    t = url.pathname.split("/").pop(),
    p = url.searchParams;
  res.setHeader("Content-Type", "application/json");
  let data = [];
  if (t === "token")
    data = { access_token: "test-only", refresh_token: "fixture", expires_in: 3600, token_type: "bearer", user };
  else if (t === "user") data = user;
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
      .reverse()
      .slice(0, Number(p.get("limit") || 100));
  } else if (t === "today_headings") data = ledger.map(({ card, ...rest }) => rest);
  else if (t === "news_items") {
    const start = Number(p.get("offset") ?? 0);
    data = (p.has("id") ? rows.filter((r) => p.get("id").includes(r.id)) : rows)
      .slice(start, start + Number(p.get("limit") || 501))
      .map((r) => ({ ...r, run: r.raw_payload.digestRunId }));
  } else if (t === "digest_runs" && !p.has("status"))
    data = [
      { id: latestRun, status: failed ? "failed" : "succeeded", report_date: date, finished_at: stamp, metadata: {} },
    ];
  else if (t === "digest_brief_jobs" && aiFailed) data = [{ status: "failed" }];
  else if (t === "pipeline_stage_runs" && wholeDay && p.has("stage_name")) data = [{ metrics: { briefScope: "day" } }];
  else if (t === "digest_summaries") data = generated ? [summary] : [];
  else if (t === "source_run_observations") data = [{ source_name: "Nieczynny kanał" }];
  else if (t === "reader_item_states") data = [{ news_item_id: rows[500].id, saved_at: stamp }];
  else if (t === "reader_digest_settings") {
    if (req.method === "POST") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        const update = JSON.parse(body);
        assert.equal(update.user_id, user.id);
        readerLocale = update.reader_locale;
        res.end("[]");
      });
      return;
    }
    data = [{ reader_locale: readerLocale, feed_targets: {}, source_category_minimums: {},
      publish_top_n: 25, summary_max_chars: 700, minimum_importance_score: 55, source_budget: 30, source_probe_count: 2 }];
  }
  else if (t === "reader_profiles")
    data = [{ last_today_at: firstVisit ? null : early, last_feed_visited_at: "2026-12-09T01:00:00Z" }];
  if (url.pathname.startsWith("/rest")) calls.push(t + "=" + data.length);
  res.end(JSON.stringify(data));
});
server.listen(54321, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    page.setDefaultTimeout(12000);
    const url = "http://127.0.0.1:3000/";
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.goto(url);
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill("local-fixture");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(url, { timeout: 5000 }).catch(() => {});
    const times = [],
      sizes = [];
    // Measure in the browser so Playwright locator polling does not inflate the timing.
    await page.addInitScript(() => {
      if (location.pathname !== "/") return;
      function checkTitles() {
        const cards = document.querySelectorAll("article[id^=story-]");
        if (cards.length >= 3 && cards[2].getBoundingClientRect().height > 0) {
          performance.mark("three-stories");
        } else if (performance.now() < 5000) requestAnimationFrame(checkTitles);
      }
      requestAnimationFrame(checkTitles);
    });
    calls.length = 0;
    for (let i = 0; i < 30; i++) {
      const resp = await page.goto(url, { waitUntil: "commit" });
      await page.getByText(rows[2].title, { exact: true }).first().waitFor({ state: "visible", timeout: 3500 });
      await page.waitForFunction(() => performance.getEntriesByName("three-stories").length > 0);
      times.push(await page.evaluate(() => performance.getEntriesByName("three-stories")[0].startTime));
      sizes.push((await resp.body()).length);
    }
    times.sort((a, b) => a - b);
    console.log({ median: times[14], p95: times[28], size: sizes[0], requests: calls.length / 30 }, calls.slice(0, 20));

    if (!process.env.LEGACY) {
      assert(!calls.some((c) => c.startsWith("news_items=")), "First render must not read news history");
      const button = (name) => page.getByRole("button", { name, exact: true });
      await page.screenshot({ path: "/tmp/dnd-today.png" });
      const cards = page.locator("article[id^=story-]");
      assert.equal(await cards.count(), 15);
      const third = await page.getByText(rows[2].title, { exact: true }).first().boundingBox();
      assert.ok(third.y + third.height < 844);
      const fact = "Nowy cennik zacznie obowiązywać w marcu.";
      const thirdFact = await cards.nth(2).getByText(fact, { exact: true }).boundingBox();
      assert.ok(thirdFact.y + thirdFact.height < 844);
      assert.equal(await cards.getByText(fact, { exact: true }).count(), 15);
      await button("Nowe 7").click();
      await page.getByText("Pokazano 7 / 7").waitFor();
      assert.equal(await cards.count(), 7);
      await button("Cały dzień 25").click();
      await button("Aktualizacje 3").click();
      await page.getByText("Pokazano 3 / 3").waitFor();
      await button("Cały dzień 25").click();
      await page.getByText("Pokazano 15 / 25").waitFor();
      await button("Pokaż więcej").click();
      await page.getByText("Pokazano 25 / 25").waitFor();
      assert.equal(await cards.count(), 25);
      assert.equal(await cards.getByText(fact, { exact: true }).count(), 25);
      assert.equal(new Set(await cards.evaluateAll((nodes) => nodes.map((n) => n.id))).size, 25);
      await cards.first().getByRole("button").first().press("Enter");
      await button("Dodaj notatkę").first().click();
      await page.locator("textarea").first().fill("Szkic");
      generated = true;
      await page.evaluate(() => window.dispatchEvent(new Event("reader-brief-ready")));
      await page.locator("h2").filter({ hasText: "Podsumowanie ostatniego pobrania" }).waitFor({ state: "attached" });
      assert.equal(await page.locator("textarea").first().inputValue(), "Szkic");
      await page.keyboard.press("Escape");
      await button("Zapisz").first().click();
      await button("Usuń zakładkę").first().waitFor();
      const lead = page.getByText(summary.summary, { exact: true });
      await lead.waitFor();
      await page.locator("summary").filter({ hasText: "Pełna analiza" }).click();
      assert.equal(await lead.count(), 1);
      assert.equal(await cards.count(), 25);
      await button("Filtry").click();
      await button("Oprogramowanie 25").click();
      await page.getByText("Pokazano 12 / 25").waitFor();
      assert.equal(await cards.first().getAttribute("id"), "story-" + rows[0].id);
      await button("Najnowsze").click();
      await page.getByRole("button", { name: "Najnowsze", pressed: true }).waitFor();
      await page.getByText("Pokazano 12 / 25").waitFor();
      assert.equal(await lead.count(), 0);
      await button("Polska 0").click();
      await page.getByText("Brak wyników.").waitFor();
      await button("Cały dzień 25").click();
      await lead.waitFor();
      await button("Usuń zakładkę").first().waitFor();
      await page.screenshot({ path: "/tmp/quick-today.png" });
      wholeDay = true;
      highlights[0].whatHappened = "Klienci otrzymają dwa miesiące na przeniesienie usług.";
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        for (const locale of ["en", "pl"]) {
          readerLocale = locale;
          await page.goto(url);
          if (locale === "en") {
            await page.getByText("This edition has no English summary.").waitFor();
            assert.equal(await lead.count(), 0);
            await cards.first().getByText(/Show original/).waitFor();
            assert.equal(await cards.getByText(fact, { exact: true }).count(), 0);
          } else {
            await page.getByText(rows[2].title, { exact: true }).first().waitFor();
            await lead.waitFor();
            await page.getByRole("heading", { name: "Podsumowanie dnia" }).waitFor();
            await cards.first().getByText(highlights[0].whatHappened, { exact: true }).waitFor();
          }
          const impact = cards.first().getByText(highlights[0].whyItMatters, { exact: true });
          assert.equal(await impact.count(), locale === "pl" ? 1 : 0);
          if (locale === "pl" && width === 390) {
            assert.equal(await cards.getByText(highlights[0].whyItMatters, { exact: true }).count(), 1);
            const thirdCard = await cards.nth(2).boundingBox();
            assert.ok(thirdCard.y + thirdCard.height < 844);
            await page.screenshot({ path: "/tmp/dnd-merged.png" });
            await cards.first().getByRole("button").first().click();
            await button("Dodaj notatkę").first().waitFor();
            assert.equal(await impact.count(), 1);
          }
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
          await page.evaluate(() => {
            document.documentElement.style.fontSize = "125%";
            document.documentElement.classList.add("dark");
          });
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
            String(width),
          );
        }
      }
      await page.goto(url + "settings?settingsTab=general");
      await page.getByRole("button", { name: /English EN/ }).click();
      await page.getByText("Appearance and language").waitFor();
      assert.equal(readerLocale, "en");
      const originalSummary = { ...summary };
      const originalStory = { ...ledger[0] };
      Object.assign(ledger[0], { language: "en", title: "Publishers change their plans", summary: "The new rates start in March." });
      Object.assign(summary, { prompt_version: "digest-brief-luna-v4-en", summary: "Publishers have announced new rates.",
        highlights: [{ ...highlights[0], title: ledger[0].title, whatHappened: ledger[0].summary, whyItMatters: "The change affects business accounts." }],
        sections: [] });
      await page.goto(url);
      await page.getByRole("heading", { name: "Daily summary" }).waitFor();
      await page.getByText(summary.summary, { exact: true }).waitFor();
      await cards.first().getByText(ledger[0].title, { exact: true }).waitFor();
      await cards.first().getByText(ledger[0].summary, { exact: true }).waitFor();
      await page.goto(url + "settings?settingsTab=general");
      await page.getByRole("button", { name: /Polski PL/ }).click();
      await page.getByText("Wygląd i język").waitFor();
      assert.equal(readerLocale, "pl");
      delete summary.prompt_version;
      Object.assign(summary, originalSummary);
      Object.assign(ledger[0], originalStory);
      await page.goto(url);
      await lead.waitFor();
      // Mock only the operator API. A real server render and cursor read follow publication.
      const publicationTimes = [];
      let added, release;
      const waitForDraft = new Promise((resolve) => {
        release = resolve;
      });
      await page.route("**/api/digest-runs", async (route) => {
        const starting = route.request().method() === "POST";
        if (starting) {
          latestRun = crypto.randomUUID();
          const index = 25 + publicationTimes.length;
          added = {
            ...publication(rows[index], index, new Date(Date.parse(stamp) + 60000 * index).toISOString()),
            score: 110 + index,
            digest_run_id: latestRun,
          };
        } else if (ledger.at(-1) !== added) {
          await waitForDraft;
          ledger.push(added);
        }
        const status = starting ? "running" : "succeeded";
        await route.fulfill({
          json: {
            ok: true,
            run: {
              id: latestRun,
              status,
              pipelineVersion: 2,
              report_date: date,
              stages: [{ stage_name: "reader_publication", id: latestRun, status }],
            },
          },
        });
      });
      for (let i = 0; i < 30; i++) {
        const start = performance.now();
        await button("Odśwież").click();
        const showNew = page.getByRole("button", { name: /Pokaż nowe/ });
        if (!i) {
          await cards.first().getByRole("button").first().press("Enter");
          await cards.first().getByRole("button", { name: "Dodaj notatkę" }).click();
          await page.locator("textarea").fill("Moja notatka");
          release();
          await page.getByText(/Pokaż nowe/).waitFor({ state: "attached" });
          assert.equal(await page.locator("textarea").inputValue(), "Moja notatka");
          await page.keyboard.press("Escape");
          await showNew.click();
          await button("Wróć do lektury").click();
          await cards.first().getByRole("button", { name: "Dodaj notatkę" }).waitFor();
        }
        await showNew.click();
        await page
          .getByText(rows[i + 25].title, { exact: true })
          .first()
          .waitFor();
        publicationTimes.push(performance.now() - start);
      }
      publicationTimes.sort((a, b) => a - b);
      console.log({ clickMedian: publicationTimes[14], clickP95: publicationTimes[28] });
      await page.goto(url + "news?view=saved");
      await page.getByText(rows[500].title, { exact: true }).first().waitFor();
      assert.equal(
        await page.evaluate(
          () => sessionStorage.getItem("reader-news-list-state-v1")?.includes("Dziennik testowy") ?? false,
        ),
        false,
      );
      generated = false;
      firstVisit = true;
      for (const n of [3, 1, 0]) {
        ledger.length = n;
        await page.goto(url + "?day=" + date);
        await page.getByRole("heading", { name: n ? "10 grudnia" : date }).waitFor();
        assert.equal(await cards.count(), n);
        assert.equal(await page.getByText("Pozostałe wydarzenia").count(), 0);
        assert.equal(await page.getByRole("button", { name: /^Nowe / }).count(), 0);
      }
      await page.getByText("Brak wydarzeń.").waitFor();
      failed = true;
      await page.goto(url);
      await button("Ponów etap").waitFor();
      failed = false;
      aiFailed = true;
      ledger.push(publication(rows[0], 0, stamp));
      await page.goto(url);
      await button("Ponów AI").waitFor();
      assert.equal(await cards.count(), 1);
      assert.deepEqual(pageErrors, []);
      console.log("Today interactions OK");
    }
  } catch (e) {
    console.log(e.stack);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
  }
});
