const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { server, state, user, ledger, rows } = require("./reader-fixture.cjs").createFixture();
const base = "http://127.0.0.1:3000/";
const trials = Number(process.env.TRIALS || 30);
const samples = {};
const build = require("node:fs").readFileSync(
  require("node:path").join(__dirname, "../../apps/reader/.next/BUILD_ID"),
  "utf8",
);
function instrument() {
  const marks = (window.measurements = { cls: 0 });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (!entry.hadRecentInput) marks.cls += entry.value;
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) marks.lcp = entry.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  function frame() {
    const cards = document.querySelectorAll("article[id^=story-]");
    const summary = document.querySelector("main section:has(> div > h2):has(> p)");
    const titles = document.querySelectorAll('[data-slot="card-title"] a');
    if (cards[2]?.getBoundingClientRect().height > 0) marks.threeStories ??= performance.now();
    for (const [key, element] of Object.entries({
      third: cards[2]?.querySelector("button span"),
      first: titles[0],
      twentieth: titles[19],
      heading: summary?.querySelector("h2"),
      paragraph: summary?.querySelector(":scope > p"),
    })) {
      if (!element?.textContent || marks[key + "Visible"]) continue;
      marks[key + "Dom"] ??= performance.now();
      const rect = element.getBoundingClientRect();
      if (rect.height && element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
        marks[key] ??= performance.now();
        if (rect.top >= 0 && rect.bottom <= innerHeight) marks[key + "Visible"] = performance.now();
      }
    }
    if (performance.now() < 6000) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
async function run(browser, storageState, iteration, scenario) {
  let page = await browser.newPage({ storageState, viewport: { width: 390, height: 844 }, isMobile: true });
  page.setDefaultTimeout(9000);
  await page.addInitScript(instrument);
  let api = 0,
    brief = 0;
  function listen() {
    page.on("request", (r) => {
      if (r.url().includes("/api/")) api++;
      if (r.url().includes("brief=1")) brief++;
    });
  }
  listen();
  async function phase(name, action) {
    state.phase = name;
    state.trace.length = 0;
    api = brief = 0;
    const start = performance.now();
    const metrics = await action();
    const counts = {};
    for (const call of state.trace) counts[call.path] = (counts[call.path] || 0) + 1;
    const key = state.delay + "-" + name;
    if (iteration >= 0) {
      const sample = (samples[key] ??= {
        values: {},
        timeline: state.trace.map(({ path, start: t, end, rows }) => [
          path,
          Math.round(t - start),
          Math.round((end || performance.now()) - start),
          rows,
        ]),
      });
      for (const [k, v] of Object.entries({ ...metrics, api, brief, ...counts })) (sample.values[k] ??= []).push(v);
    }
    if (process.env.CHECK_READER) assert.equal(brief, 0);
  }
  async function nav(name, path) {
    await phase(name, async () => {
      await page.goto(base + path, { waitUntil: "commit" });
      await page.waitForFunction(
        (key) => window.measurements?.[key],
        path ? "first" : state.generated && !state.briefError ? "paragraph" : "third",
      );
      await page.waitForLoadState("load");
      if (state.briefError || !state.generated)
        await page
          .getByText(/Brak podsumowania|Nie udało się (pobrać|wczytać) podsumowania/)
          .first()
          .waitFor();
      return page.evaluate(() => {
        const n = performance.getEntriesByType("navigation")[0];
        const js = performance.getEntriesByType("resource").filter((r) => r.name.split("?")[0].endsWith(".js"));
        return {
          ...window.measurements,
          ttfb: n.responseStart,
          end: n.responseEnd,
          html: n.decodedBodySize,
          compressed: n.encodedBodySize,
          js: js.reduce((s, r) => s + r.decodedBodySize, 0),
          jsTransfer: js.reduce((s, r) => s + r.transferSize, 0),
        };
      });
    });
  }
  async function interaction(name, button, ready) {
    await phase(name, async () => {
      const start = performance.now();
      await page.getByRole("button", { name: button, exact: true }).click();
      await ready.waitFor();
      return { duration: performance.now() - start };
    });
  }
  if (scenario) {
    await nav(scenario, scenario === "rich" ? "news" : "");
    await page.close();
    return;
  }
  await nav("home", "");
  await interaction("filter", "Nowe 7", page.getByText("Pokazano 7 / 7"));
  await nav("return", "");
  await page.close();
  page = await browser.newPage({ storageState, viewport: { width: 390, height: 844 }, isMobile: true });
  listen();
  page.setDefaultTimeout(9000);
  await page.addInitScript(instrument);
  await nav("news", "news");
  await nav("history", "news?period=history&sort=latest");
  const titles = page.locator('[data-slot="card-title"] a');
  await phase("scroll20", async () => {
    const start = performance.now();
    await titles.nth(9).scrollIntoViewIfNeeded();
    await titles.nth(19).scrollIntoViewIfNeeded();
    await titles.nth(19).waitFor();
    return { duration: performance.now() - start, ...(await page.evaluate(() => window.measurements)) };
  });
  for (let i = 2; i <= 5; i++) await interaction("page" + i, "Wczytaj więcej", titles.nth(i * 20 - 1));
  const expected = [...rows].sort(
    (a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.id.localeCompare(b.id),
  );
  const actual = await titles.allTextContents();
  assert.equal(actual.length, 100);
  assert(
    actual.every((title, index) => title === expected[index].title),
    "history order changed",
  );
  if (process.env.CHECK_READER) {
    const card = page.locator("[data-news-id]").nth(90);
    const id = await card.getAttribute("data-news-id");
    const link = card.locator('a[href^="/news/"]').first();
    await link.scrollIntoViewIfNeeded();
    // Capture the same navigation state even though the fixture has no article archive.
    await link.evaluate((node) => {
      node.addEventListener("click", (event) => event.preventDefault(), { once: true });
      node.click();
    });
    let requests = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/news-feed?")) requests++;
    });
    await page.reload();
    await page.locator('[data-news-id="' + id + '"]').waitFor();
    assert.equal(requests, 1);
    await page.getByRole("button", { name: "Wczytaj poprzednie" }).click();
    await page.getByText(expected[60].title, { exact: true }).first().waitFor();
  }
  await page.close();
}
async function checkRecentPage(browser, storageState) {
  const page = await browser.newPage({ storageState, viewport: { width: 390, height: 844 }, isMobile: true });
  page.setDefaultTimeout(6000);
  const original = rows[0].title;
  let resume;
  const paused = new Promise((resolve) => { resume = resolve; });
  try {
    const hydrated = page.waitForRequest("**/api/reader/visit");
    await page.goto(base + "news");
    await hydrated;
    await page.getByText(original, { exact: true }).first().waitFor();
    await page.locator('.mobile-bottom-nav a[href="/notebook"]').click();
    await page.locator('form[action="/notebook"]').waitFor();

    rows[0].title = "Nowy tytuł po odświeżeniu";
    // Keep Next's loading boundary available while the new data is pending.
    state.holdNews = paused;
    await page.locator('.mobile-bottom-nav a[href="/news"]').click();
    const preview = page.locator("[data-reader-preview][inert]");
    await preview.getByText(original, { exact: true }).first().waitFor();
    assert.equal(await preview.locator("script, input[type=hidden], input[type=password]").count(), 0);
    resume();
    await page.getByText(rows[0].title, { exact: true }).first().waitFor();
    assert.equal(await preview.count(), 0);
  } finally {
    resume();
    delete state.holdNews;
    rows[0].title = original;
    await page.close();
  }
}
function report() {
  for (const sample of Object.values(samples))
    for (const [k, list] of Object.entries(sample.values)) {
      list.sort((a, b) => a - b);
      sample.values[k] = [0.5, 0.95].map((p) => Math.round(list[Math.ceil(p * list.length) - 1] * 1000) / 1000);
    }
  console.log(
    JSON.stringify({
      build,
      node: process.version,
      trials,
      publications: ledger.length,
      topics: new Set(ledger.map((r) => r.story_cluster_id)).size,
      news: rows.length,
      samples,
    }),
  );
}
server.listen(54321, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const login = await browser.newPage();
    await login.goto(base);
    await login.fill("#email", user.email);
    await login.fill("#password", "local-fixture");
    await login.getByRole("button", { name: "Sign in" }).click();
    await login.waitForURL(base);
    await login.waitForLoadState("networkidle");
    const storage = await login.context().storageState();
    state.generated = state.wholeDay = true;
    if (process.env.CHECK_READER) {
      await checkRecentPage(browser, storage);
      const initial = await (await login.request.get(base + "api/today")).json();
      assert(initial.cursor);
      const continuation = base + "api/today?cursor=" + initial.cursor;
      state.trace.length = 0;
      const compact = await (await login.request.get(continuation + "&continuation=1")).json();
      assert.deepEqual(Object.keys(compact).sort(), ["cursor", "items", "version"]);
      assert.equal(compact.version, initial.version);
      assert.equal(state.trace.filter((event) => event.path === "digest_publications").length, 1);
      assert(!state.trace.some((event) => event.path === "source_run_observations"));
      const legacy = await (await login.request.get(continuation)).json();
      assert.deepEqual(legacy.items, compact.items);
      assert(Array.isArray(legacy.failures));
      assert.equal((await login.request.get(base + "api/news-feed?cursor=v2.broken")).status(), 409);
      // Isolate server renders from link prefetches, visit writes and exposure events.
      for (const path of ["", "news", "news?period=history&sort=latest", "settings", "settings?settingsTab=configuration"]) {
        state.trace.length = 0;
        const response = await login.request.get(base + path);
        assert.equal(response.status(), 200);
        const calls = (name) => state.trace.filter((event) => event.path === name);
        assert.equal(calls("reader_digest_settings").length, 1);
        if (!path) {
          assert.equal(calls("digest_summaries").length, 1);
          assert.equal(calls("today_headings").length, 1);
          assert.equal(calls("news_items").length, 0);
          assert.equal(calls("digest_publications").length, 3);
        } else if (path.startsWith("settings")) {
          assert.equal(calls("reader_sources").length, 0);
          assert.equal(calls("digest_recommendation_decisions").length, 0);
          assert.equal(calls("reader_feed_events").length, path === "settings" ? 1 : 0);
        } else {
          const counts = calls("news_items").map((c) => c.rows);
          if (path === "news") {
            // The edition and saved items can arrive in either order.
            assert.equal(counts[0], 1);
            assert.deepEqual(counts.slice(1, -1).sort((a, b) => a - b), [1, 20]);
            assert.equal(counts.at(-1), 20);
          } else {
            assert.deepEqual(counts, [500, 1, 20]);
          }
        }
      }
      state.trace.length = 0;
      const page = await login.request.get(base + "api/news-feed?since=&period=since-visit&sort=latest");
      const data = await page.json();
      assert.equal(data.previousVisitAt, null);
      assert.equal(data.totalCount, 0);
      assert(!state.trace.some((event) => event.path === "reader_profiles"));
      for (const locale of ["en", "pl"]) {
        state.readerLocale = locale;
        const check = await browser.newPage({ storageState: storage, viewport: { width: 1280, height: 850 } });
        check.setDefaultTimeout(9000);
        await check.goto(base + "news?period=history&sort=latest");
        const firstCard = check.locator("[data-news-id]").first();
        await firstCard
          .getByRole("button", { name: locale === "en" ? "More stories like this" : "Więcej takich newsów" })
          .waitFor();
        await check.setViewportSize({ width: 390, height: 844 });
        await firstCard.getByRole("button", { name: locale === "en" ? "Save" : "Zapisz", exact: true }).waitFor();
        await check.close();
      }
    }
    await login.close();
    for (const delay of [0, 50]) {
      state.delay = delay;
      for (let i = -1; i < trials; i++) {
        await run(browser, storage, i);
        console.error(delay, i);
      }
      for (const scenario of ["rich", "missing", "delayed", "error"]) {
        Object.assign(state, {
          rich: scenario === "rich",
          generated: scenario !== "missing",
          briefDelay: scenario === "delayed" ? 2000 : 0,
          briefError: scenario === "error",
        });
        await run(browser, storage, 0, scenario);
      }
      Object.assign(state, { rich: false, generated: true, briefDelay: 0, briefError: false });
    }
    report();
  } catch (e) {
    console.error(e.stack);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
  }
});
