const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { server, state, user, calls, rows, summary, highlights, ledger, date, stamp, publication, run } =
  require("./reader-fixture.cjs").createFixture();
server.listen(54321, "127.0.0.1", async () => {
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    page.setDefaultTimeout(12000);
    const url = "http://127.0.0.1:3000/";
    const streaming = process.env.READER_STREAM_BRIEF === "1";
    let reads = 0;
    page.on("request", (r) => {
      if (r.url().includes("brief=1")) reads++;
    });
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    await page.goto(url);
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill("local-fixture");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(url, { timeout: 5000 }).catch(() => {});
    const percentile = (list, p) => list[Math.ceil(list.length * p) - 1];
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
    for (let i = 0; i < Number(process.env.TODAY_TRIALS || 30); i++) {
      const resp = await page.goto(url, { waitUntil: "commit" });
      await page.getByText(rows[2].title, { exact: true }).first().waitFor({ state: "visible", timeout: 3500 });
      await page.waitForFunction(() => performance.getEntriesByName("three-stories").length > 0);
      times.push(await page.evaluate(() => performance.getEntriesByName("three-stories")[0].startTime));
      sizes.push((await resp.body()).length);
    }
    times.sort((a, b) => a - b);
    console.log(
      { median: percentile(times, 0.5), p95: percentile(times, 0.95), size: sizes[0], requests: calls.length / times.length },
      calls.slice(0, 20),
    );

    if (!process.env.LEGACY) {
      assert(!calls.some((c) => c.startsWith("news_items=")), "First render must not read news history");
      const button = (name) => page.getByRole("button", { name, exact: true });
      await page.screenshot({ path: "/tmp/dnd-today.png" });
      const cards = page.locator("article[id^=story-]");
      const note = cards.first().getByRole("button", { name: "Dodaj notatkę", exact: true });
      assert.equal(await cards.count(), 15);
      const third = await page.getByText(rows[2].title, { exact: true }).first().boundingBox();
      assert.ok(third.y + third.height < 844);
      const fact = "Nowy cennik zacznie obowiązywać w marcu.";
      const summaries = cards.getByText(fact);
      const thirdCard = cards.nth(2);
      const toggle = thirdCard.getByRole("button").first();
      const source = thirdCard.getByRole("link", { name: "Czytaj w " + rows[2].source });
      assert.equal(await summaries.count(), 0);
      assert.equal(await source.count(), 1);
      await toggle.click();
      await thirdCard.getByText(rows[2].summary, { exact: true }).waitFor();
      assert.equal(await summaries.count(), 1);
      assert.equal(await source.getAttribute("href"), rows[2].source_url);
      assert.equal(await source.getAttribute("target"), "_blank");
      await toggle.click();
      await summaries.waitFor({ state: "hidden" });
      assert.equal(await source.count(), 1);
      await button("Nowe 7").click();
      await page.getByText("Pokazano 7 / 7").waitFor();
      assert.equal(await cards.count(), 7);
      await button("Cały dzień 25").click();
      await button("Aktualizacje 3").click();
      await page.getByText("Pokazano 3 / 3").waitFor();
      const duplicate = { ...ledger[0], story_cluster_id: crypto.randomUUID(), news_item_id: crypto.randomUUID(),
        title: "Kopia pierwszej wiadomości", score: 1, source_url: rows[0].source_url + "?utm_source=feed" };
      ledger.unshift(duplicate);
      await button("Cały dzień 25").click();
      await page.getByText("Pokazano 15 / 25").waitFor();
      await button("Pokaż więcej").click();
      await page.getByText("Pokazano 25 / 25").waitFor();
      assert.equal(await cards.count(), 25);
      assert.equal(await cards.getByText(duplicate.title).count(), 0);
      assert.equal(await cards.getByText(rows[0].title, { exact: true }).count(), 1);
      ledger.shift();
      assert.equal(await summaries.count(), 0);
      assert.equal(new Set(await cards.evaluateAll((nodes) => nodes.map((n) => n.id))).size, 25);
      await cards.first().getByRole("button").first().press("Enter");
      await note.click();
      await page.locator("textarea").first().fill("Szkic");
      if (streaming) assert.equal(reads, 0);
      const excerpt = "Wydawcy zmieniają zasady korzystania z archiwów.";
      const mobileLead = page.locator("main").getByText(excerpt, { exact: true });
      const desktopLead = page.getByText(summary.summary, { exact: true });
      const before = reads;
      const generationStart = performance.now();
      let completed = null,
        terminal = false;
      await page.route("**/api/digest-runs", (route) =>
        route.fulfill({
          json: {
            ok: true,
            run: {
              id: run,
              report_date: date,
              pipelineVersion: 2,
              status: terminal ? "succeeded" : "running",
              stages: [
                { stage_name: "reader_publication", id: run, status: "succeeded" },
                { stage_name: "ai_brief", id: "ai", status: completed ? "succeeded" : "running" },
              ],
              briefJob: { status: "generated", completed_at: completed },
            },
          },
        }),
      );
      const poll = async (
        action = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
      ) => {
        const response = page.waitForResponse(
          (r) => r.url().endsWith("/api/digest-runs") && r.request().method() === "GET",
        );
        await action();
        await (await response).finished();
        await page.evaluate(
          () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
      };
      await poll(() => page.getByRole("button", { name: "Odśwież", includeHidden: true }).dispatchEvent("click"));
      assert.equal(reads, before);
      state.generated = true;
      completed = stamp;
      await poll();
      if (streaming) {
        await mobileLead.waitFor();
        console.log({ simulatedGenerationToText: performance.now() - generationStart });
        await poll();
        await poll();
        assert.equal(reads, before + 1);
        await page.evaluate(() => {
          Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        completed = date + "T15:05:00Z";
        assert.equal(reads, before + 1);
        await page.evaluate(() => {
          delete document.visibilityState;
        });
        const updated = page.waitForResponse((r) => r.url().includes("brief=1"));
        await poll();
        await (await updated).finished();
      }
      terminal = true;
      await poll();
      await page.getByRole("button", { name: "Odśwież", includeHidden: true }).waitFor();
      await page.unroute("**/api/digest-runs");
      assert.equal(reads, before + (streaming ? 2 : 1));
      await page.locator("h2").filter({ hasText: "Podsumowanie wydania" }).waitFor({ state: "attached" });
      assert.equal(await page.locator("textarea").first().inputValue(), "Szkic");
      await page.keyboard.press("Escape");
      await button("Zapisz").first().click();
      await button("Usuń zakładkę").first().waitFor();
      await mobileLead.waitFor();
      await page.getByRole("button", { name: /^Czytaj analizę/ }).click();
      const analysis = page.getByRole("dialog", { name: "Podsumowanie wydania" });
      await analysis.getByText(summary.summary.slice(excerpt.length).trim(), { exact: true }).waitFor();
      await analysis.getByText("Skrót wydania", { exact: true }).click();
      await analysis.getByText(excerpt, { exact: true }).waitFor();
      await button("Wróć do wydania").click();
      await analysis.waitFor({ state: "hidden" });
      assert.equal(await cards.count(), 25);
      await button("Filtry").click();
      await button("Oprogramowanie 25").click();
      await page.getByText("Pokazano 12 / 25").waitFor();
      assert.equal(await cards.first().getAttribute("id"), "story-" + rows[0].id);
      await button("Najnowsze").click();
      await page.getByRole("button", { name: "Najnowsze", pressed: true }).waitFor();
      await page.getByText("Pokazano 12 / 25").waitFor();
      assert.equal(await mobileLead.count(), 0);
      await button("Polska 0").click();
      await page.getByText("Brak wyników.").waitFor();
      await button("Cały dzień 25").click();
      await mobileLead.waitFor();
      await button("Usuń zakładkę").first().waitFor();
      await page.screenshot({ path: "/tmp/quick-today.png" });
      state.wholeDay = true;
      summary.sections[1].paragraphs[0].text = "Koszty wzrosną.";
      highlights[0].whatHappened = "Klienci otrzymają dwa miesiące na przeniesienie usług.";
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        for (const locale of ["en", "pl"]) {
          state.readerLocale = locale;
          await page.goto(url);
          if (locale === "en") {
            await page.getByText("This edition has no English summary.").waitFor();
            assert.equal(await desktopLead.count(), 0);
            await cards.first().getByText(/Translation unavailable/).waitFor();
            await cards.first().getByText(rows[0].title, { exact: true }).waitFor();
            assert.equal(await cards.getByText(fact, { exact: true }).count(), 0);
          } else {
            await page.getByText(rows[2].title, { exact: true }).first().waitFor();
            await page.getByRole("heading", { name: "Podsumowanie dnia" }).waitFor();
            if (width < 768) {
              const { whatHappened, whyItMatters } = highlights[0];
              await page.getByText(whatHappened + " " + whyItMatters, { exact: true }).waitFor();
              assert.equal(await cards.getByText(whatHappened, { exact: true }).count(), 0);
            } else {
              await desktopLead.waitFor();
            }
          }
          const impact = cards.first().getByText(highlights[0].whyItMatters, { exact: true });
          assert.equal(await cards.getByText(highlights[0].whatHappened).count(), 0);
          assert.equal(await summaries.count(), 0);
          assert.equal(await impact.count(), 0);
          if (locale === "pl" && width === 390) {
            assert.equal(await cards.getByText(highlights[0].whyItMatters, { exact: true }).count(), 0);
            const thirdCard = await cards.nth(2).boundingBox();
            assert.ok(thirdCard.y + thirdCard.height < 844);
            await page.screenshot({ path: "/tmp/dnd-merged.png" });
            await cards.first().getByRole("button").first().click();
            await note.waitFor();
            await impact.waitFor();
            const first = cards.first();
            assert.equal(await first.getByRole("link").count(), 1);
            assert.equal(await first.getByRole("link").getAttribute("href"), rows[0].source_url);
            const shortSummary = first.getByText(rows[0].summary, { exact: true });
            await shortSummary.waitFor({ state: "hidden" });
            await first.getByRole("button", { name: "Szczegóły" }).click();
            await shortSummary.waitFor();
            await first.getByRole("button", { name: "Szczegóły" }).click();
            await first.getByRole("button", { name: "Dostosuj rekomendacje" }).click();
            await page.getByRole("dialog", { name: "Dostosuj rekomendacje" }).waitFor();
            await page.keyboard.press("Escape");
          }
          if (locale === "pl") {
            const selected = cards.nth(1);
            await selected.getByRole("button").first().click();
            assert.equal(await selected.getByText("Analiza wiadomości").count(), 0);
            if (width === 390) await impact.waitFor();
            await selected.getByText(summary.sections[1].paragraphs[0].text, { exact: true }).waitFor();
            assert.equal(await selected.getByText(summary.sections[0].paragraphs[0].text, { exact: true }).count(), 0);
            await selected.getByRole("button").first().click();
            assert.equal(await selected.getByText(summary.sections[1].paragraphs[0].text, { exact: true }).count(), 0);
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
      assert.equal(state.readerLocale, "en");
      const originalSummary = { ...summary };
      const originalStory = { ...ledger[0] };
      Object.assign(ledger[0], {
        language: "en",
        title: "Publishers change their plans",
        summary: "The new rates start in March.",
      });
      ledger[0].card = { ...ledger[0].card, title: ledger[0].title, summary: ledger[0].summary, language: "en" };
      Object.assign(summary, {
        prompt_version: "digest-brief-luna-v4-en",
        summary: "Publishers have announced new rates.",
        highlights: [
          {
            ...highlights[0],
            title: ledger[0].title,
            whatHappened: ledger[0].summary,
            whyItMatters: "The change affects business accounts.",
          },
        ],
        sections: [],
      });
      await page.goto(url);
      await page.getByRole("heading", { name: "Daily summary" }).waitFor();
      await page.getByText(summary.summary, { exact: true }).waitFor();
      await cards.first().getByText(ledger[0].title, { exact: true }).waitFor();
      const englishSummary = cards.first().getByText(ledger[0].summary, { exact: true });
      assert.equal(await englishSummary.count(), 0);
      await cards.first().getByRole("button").first().click();
      await cards.first().getByRole("button", { name: "Details" }).click();
      await englishSummary.waitFor();
      await cards.first().getByRole("link", { name: "Read at " + ledger[0].source }).waitFor();
      await page.goto(url + "settings?settingsTab=general");
      await page.getByRole("button", { name: /Polski PL/ }).click();
      await page.getByText("Wygląd i język").waitFor();
      assert.equal(state.readerLocale, "pl");
      delete summary.prompt_version;
      Object.assign(summary, originalSummary);
      Object.assign(ledger[0], originalStory);
      await page.goto(url);
      await desktopLead.waitFor();
      for (const mode of ["off", "on", "default"]) {
        await page.goto(url + "settings?settingsTab=general");
        await page.getByRole("link", { name: "Konfiguracja" }).click();
        const select = page.locator('select[name="streamBrief"]');
        await select.selectOption(mode);
        await button("Zapisz konfigurację").click();
        await page.getByText("Zapisano konfigurację.").waitFor();
        await page.reload();
        assert.equal(await select.inputValue(), mode);
        const previousReads = reads;
        await page.goto(url);
        await desktopLead.waitFor();
        assert.equal(reads - previousReads, Number(mode === "default" ? !streaming : mode === "off"));
      }
      state.otherReader = { ...user, id: crypto.randomUUID() };
      await page.goto(url);
      await page.getByText("This edition has no English summary.").waitFor();
      assert.equal(await desktopLead.count(), 0);
      state.otherReader = null;
      await page.goto(url);
      await desktopLead.waitFor();
      if (streaming) {
        let releaseBrief, releaseActions;
        state.holdBrief = new Promise((resolve) => (releaseBrief = resolve));
        state.holdActions = new Promise((resolve) => (releaseActions = resolve));
        const count = reads;
        await page.goto(url, { waitUntil: "commit" });
        await cards.first().getByRole("button").first().click();
        await note.waitFor();
        assert.equal(await desktopLead.count(), 0);
        releaseBrief();
        await desktopLead.waitFor();
        await page.locator('[aria-label="Źródła podsumowania"] a').first().waitFor({ state: "attached" });
        releaseActions();
        await page.waitForLoadState("load");
        await page.locator('[aria-label="Źródła podsumowania"] [aria-label="Akcje źródła"]').first().waitFor();
        assert.equal(reads, count);
        state.briefError = true;
        await page.goto(url);
        await button("Ponów").waitFor();
        state.briefError = false;
        await button("Ponów").click();
        await desktopLead.waitFor();
        state.committedAt = stamp;
        const deliveredReads = reads;
        await page.goto(url);
        await desktopLead.waitFor();
        assert.equal(reads, deliveredReads);
        state.generated = false;
        await page.goto(url);
        await button("Ponów").waitFor();
        assert.equal(reads, deliveredReads + 1);
        state.generated = true;
        await button("Ponów").click();
        await desktopLead.waitFor();
        state.committedAt = null;
        await page.goto(url);
        await desktopLead.waitFor();
      }
      // Mock only the operator API. A real server render and cursor read follow publication.
      const publicationTimes = [];
      const beforePublication = reads;
      let pageReloads = 0;
      page.on("request", (request) => {
        const target = new URL(request.url());
        if (target.pathname === "/api/today" && target.searchParams.has("since")) pageReloads++;
      });
      let added, release;
      const waitForDraft = new Promise((resolve) => {
        release = resolve;
      });
      await page.route("**/api/digest-runs", async (route) => {
        const starting = route.request().method() === "POST";
        if (starting) {
          state.latestRun = crypto.randomUUID();
          const index = 25 + publicationTimes.length;
          added = {
            ...publication(rows[index], index, new Date(Date.parse(stamp) + 60000 * index).toISOString()),
            score: 110 + index,
            digest_run_id: state.latestRun,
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
              id: state.latestRun,
              status,
              pipelineVersion: 2,
              report_date: date,
              stages: [{ stage_name: "reader_publication", id: state.latestRun, status }],
            },
          },
        });
      });
      for (let i = 0; i < Number(process.env.TODAY_TRIALS || 30); i++) {
        const start = performance.now();
        await button("Odśwież").click();
        const showNew = page.getByRole("button", { name: /Pokaż nowe/ });
        if (!i) {
          await cards.first().getByRole("button").first().press("Enter");
          await note.click();
          await page.locator("textarea").fill("Moja notatka");
          release();
          await page.getByText(/Pokaż nowe/).waitFor({ state: "attached" });
          assert.equal(await page.locator("textarea").inputValue(), "Moja notatka");
          await page.keyboard.press("Escape");
          await showNew.click();
          await button("Wróć do lektury").click();
          await note.waitFor();
        }
        await showNew.click();
        await page
          .getByText(rows[i + 25].title, { exact: true })
          .first()
          .waitFor();
        publicationTimes.push(performance.now() - start);
      }
      if (streaming) {
        assert.equal(pageReloads, 0);
        assert.equal(reads, beforePublication);
      }
      publicationTimes.sort((a, b) => a - b);
      console.log({ clickMedian: percentile(publicationTimes, 0.5), clickP95: percentile(publicationTimes, 0.95) });
      await page.goto(url + "news?view=saved");
      await page.getByText(rows[500].title, { exact: true }).first().waitFor();
      assert.equal(
        await page.evaluate(
          () => sessionStorage.getItem("reader-news-list-state-v1")?.includes("Dziennik testowy") ?? false,
        ),
        false,
      );
      state.generated = false;
      state.firstVisit = true;
      for (const n of [3, 1, 0]) {
        ledger.length = n;
        await page.goto(url + "?day=" + date);
        await page.getByRole("heading", { name: n ? "10 grudnia" : date }).waitFor();
        assert.equal(await cards.count(), n);
        assert.equal(await page.getByText("Pozostałe wydarzenia").count(), 0);
        assert.equal(await page.getByRole("button", { name: /^Nowe / }).count(), 0);
      }
      await page.getByText("Brak wydarzeń.").waitFor();
      state.failed = true;
      await page.goto(url);
      await button("Ponów etap").waitFor();
      state.failed = false;
      state.aiFailed = true;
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
