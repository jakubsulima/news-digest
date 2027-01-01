import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { buildBriefInputV2 } from "./digest-brief-job";
import { generateDigestBriefWithLuna, parseLunaBrief } from "./openai-brief";

const sentence = "Acme ogłosiła nową inwestycję w Warszawie i podała jej dokładny harmonogram oraz planowane etapy realizacji.";
const prose = Array.from({ length: 9 }, () => sentence).join(" ");
const rawBrief = (count: number) => ({
  summary: Array.from({ length: 7 }, () => sentence).join(" "),
  summaryArticleIndexes: [0],
  highlights: [{ articleIndex: 0, whatHappened: sentence, whyItMatters: sentence }],
  sections: Array.from({ length: count }, (_, articleIndex) => ({
    articleIndex, category: "business", kind: articleIndex < 8 ? "full" : "short",
    title: "Inwestycja Acme", text: articleIndex < 8 ? prose : Array.from({ length: 4 }, () => sentence).join(" "),
  })),
  watchlist: [], coverageNote: "Część historii oparto na ograniczonej liczbie źródeł.",
});

const input = buildBriefInputV2({
  articles: Array.from({ length: 20 }, (_, index) => ({
    category: "business", evidence: { status: "full_text" }, importanceScore: 90, index,
    newsItemId: `news-${index}`, publishedAt: null, source: `Source ${index}`,
    sourceCount: 1, storyClusterId: `cluster-${index}`, summary: sentence,
    title: `Title ${index}`, whyInteresting: null,
    sourceMaterials: [{ contentMode: "readable", source: `Source ${index}`, text: prose,
      title: `Title ${index}`, url: `https://example.com/${index}` }],
  })),
  interestProfile: { feedTargets: {}, preferredKeywords: [] },
  omitted: { insufficientEvidence: 0, overLimit: 0 },
}).payload;

beforeEach(() => vi.stubEnv("OPENAI_API_KEY", "test-secret"));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("rejects an omitted story and accepts full coverage of 20", () => {
  expect(parseLunaBrief(rawBrief(19), 20).report.valid).toBe(false);
  const parsed = parseLunaBrief(rawBrief(20), 20);
  expect(parsed.report.valid).toBe(true);
  expect(parsed.brief?.sections).toHaveLength(20);
  expect(parsed.brief?.readingTimeMinutes).toBeGreaterThan(5);
});

it("keeps a complete briefing when lead links and full-section count miss editorial targets", () => {
  const response = rawBrief(20);
  response.summaryArticleIndexes = [1];
  response.sections.slice(4, 8).forEach((section) => { section.kind = "short"; });
  const parsed = parseLunaBrief(response, 20);
  expect(parsed.report.valid).toBe(true);
  expect(parsed.report.warnings).toContain("Some lead references are not repeated in highlights.");
  expect(parsed.report.warnings).toContain("Aim for at least 8 full sections.");
});

it("keeps complete coverage even when too few sections meet the editorial target", () => {
  const response = rawBrief(20);
  response.sections.slice(3, 8).forEach((section) => { section.kind = "short"; });
  expect(parseLunaBrief(response, 20).report.valid).toBe(true);
  expect(parseLunaBrief(response, 20).report.warnings).toContain("Aim for at least 8 full sections.");
});

it("uses Responses structured output, preserves source text and records token usage", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", usage: { input_tokens: 10_000, output_tokens: 4_000, output_tokens_details: { reasoning_tokens: 500 } },
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(rawBrief(20))) }] }],
  }) });
  vi.stubGlobal("fetch", fetchMock);
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5_000 });
  const request = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(fetchMock.mock.calls[0][0]).toBe("https://api.openai.com/v1/responses");
  expect(request.model).toBe("gpt-6-luna");
  expect(request.text.format.type).toBe("json_schema");
  expect(request.temperature).toBeUndefined();
  expect(request.input).toContain("Source 19");
  expect(result.status).toBe("generated");
  expect(result.metrics).toMatchObject({ inputTokens: 10_000, outputTokens: 4_000, reasoningTokens: 500, estimatedCostUsd: 0.003 });
});

it("uses the frozen model and avoids Luna cost estimates for another model", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", usage: { input_tokens: 10_000, output_tokens: 4_000 },
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(rawBrief(20))) }] }],
  }) });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("DIGEST_BRIEF_OPENAI_MODEL", "gpt-6-luna");
  const result = await generateDigestBriefWithLuna({ input: { ...input, model: "gpt-future" }, timeoutMs: 5_000 });
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).model).toBe("gpt-future");
  expect(result).toMatchObject({ model: "gpt-future", status: "generated", metrics: { estimatedCostUsd: null } });
});

it("rejects a generated section that assigns Haiku's price to Opus", async () => {
  const pricedInput = structuredClone(input);
  pricedInput.articles[0].sourceMaterials[0].text = "Opus 5.5 costs $4/$20. Haiku 4.5 costs $1/$5.";
  const response = rawBrief(20);
  response.sections[0].text += " Claude Opus 5.5 kosztuje 1 USD/5 USD za milion tokenów.";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(response)) }] }],
  }) }));
  const result = await generateDigestBriefWithLuna({ input: pricedInput, timeoutMs: 5_000 });
  expect(result.status).toBe("retryable_failure");
  expect(result.validationReport?.hardErrors).toContainEqual(expect.stringContaining("attributes price 1/5 to opus 5.5"));
});

it("rejects an unsupported quantity before saving the candidate", async () => {
  const response = rawBrief(20);
  response.sections[0].text += " Acme podpisała 13 nowych umów.";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(response)) }] }],
  }) }));
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5_000 });
  expect(result.status).toBe("retryable_failure");
  expect(result.validationReport?.hardErrors).toContainEqual(expect.stringContaining("numbers absent from its cited sources: 13"));
});

it("accepts complete production-style output with translated hyphenated amounts and model sizes", async () => {
  const productionInput = structuredClone(input);
  productionInput.articles[5].sourceMaterials[0].text = "In May, he put on hold a $14-billion arms deal. The deal remains under review.";
  productionInput.articles[6].sourceMaterials[0].text = "A 70B parameter model loads in 37 seconds and an 8B model in 15 seconds.";
  const response = rawBrief(20);
  response.sections[5].text = "Wstrzymano umowę zbrojeniową wartą 14 mld dolarów. Umowa pozostaje w trakcie przeglądu.";
  response.sections[6].text = "Model o 70 mld parametrów ładuje się w 37 sekund, a model o 8 mld w 15 sekund.";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(response)) }] }],
  }) }));
  const result = await generateDigestBriefWithLuna({ input: productionInput, timeoutMs: 5000 });
  expect(result.status).toBe("generated");
  expect(result.validationReport?.hardErrors).toEqual([]);
  expect(result.brief.sections).toHaveLength(20);
});

it("accepts production publisher attribution, clock notation and shared ranges before saving the briefing", async () => {
  const productionInput = structuredClone(input);
  productionInput.articles[18].source = "France 24 English";
  productionInput.articles[18].sourceMaterials[0] = {
    ...productionInput.articles[18].sourceMaterials[0], source: "France 24 English",
    text: "Jensen Huang has resigned as Nvidia's President, CEO and board member.",
  };
  productionInput.articles[3].sourceMaterials[0].text = "The FAA extended a ban on flights over Cuba until 1900 GMT.";
  productionInput.articles[6].sourceMaterials[0].text = "River-1-Base operates with a native 1M-token context.";
  productionInput.articles[12].sourceMaterials[0].text = "As of 3.30am GMT on Friday, Microsoft said its Exchange services were being most affected.";
  productionInput.articles[17].sourceMaterials[0].text = "FAA przywróciła ruch tuż po godz. 20.16 czasu wschodnioamerykańskiego, po ponad 4,5 godzinach.";
  productionInput.articles[19].sourceMaterials[0].text = "In the days before he rescinded the rule, Trump bought between $1m and $5m worth of Nvidia stock.";
  const response = rawBrief(20);
  response.sections[3].text = "FAA przedłużyła zakaz lotów nad Kubą do 19:00 GMT.";
  response.sections[6].text = "River-1-Base obsługuje kontekst o długości 1 mln tokenów.";
  response.sections[17].text = "FAA wznowiła ruch po godz. 20:16, po ponad 4,5 godzinach.";
  response.sections[19].text = "Trump kupił akcje Nvidii za między 1 a 5 mln dolarów.";
  response.sections[18].text = "France 24 informuje o rezygnacji Jensena Huanga ze stanowisk w Nvidii.";
  response.sections[12].text = "Microsoft o 03:30 GMT potwierdził problemy z usługami Exchange.";
  response.summary = response.sections[18].text;
  response.summaryArticleIndexes = [18];
  response.highlights = [{ articleIndex: 18, whatHappened: response.summary, whyItMatters: "France 24 opisuje zmianę kierownictwa Nvidii." }];
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(response)) }] }],
  }) });
  vi.stubGlobal("fetch", fetchMock);
  const result = await generateDigestBriefWithLuna({ input: productionInput, timeoutMs: 5_000 });
  expect(result.status).toBe("generated");
  expect(result.validationReport?.hardErrors).toEqual([]);
  expect(result.brief.sections).toHaveLength(20);
  expect(result.brief.summary).toBe(response.summary);
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("fails without a key without sending article text", async () => {
  vi.stubEnv("OPENAI_API_KEY", "");
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  expect((await generateDigestBriefWithLuna({ input, timeoutMs: 5_000 })).status).toBe("configuration_error");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("treats billing errors as configuration failures", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 402 }));
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5_000 });
  expect(result).toMatchObject({ status: "configuration_error", errorCode: "openai_http_402" });
});

it("stops retrying after a model refusal", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "Cannot comply" }] }],
  }) }));
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5_000 });
  expect(result).toMatchObject({ status: "terminal_failure", errorCode: "openai_refusal" });
});


it("accepts concise source-backed coverage without padding every story to a word quota", () => {
  const response = rawBrief(20);
  response.sections.forEach(section => { section.text = sentence; });
  response.highlights = [];
  const parsed = parseLunaBrief(response, 20);
  expect(parsed.report.valid).toBe(true);
  expect(parsed.report.warnings).toContain("Target length is 1100–1600 words.");
  expect(parsed.report.warnings).toContain("Section 0 is shorter than intended.");
});

it("still rejects empty sections, duplicate stories and invalid references", () => {
  const empty = rawBrief(20);
  empty.sections[0].text = " ";
  expect(parseLunaBrief(empty, 20).report.valid).toBe(false);
  const duplicate = rawBrief(20);
  duplicate.sections[19].articleIndex = 0;
  expect(parseLunaBrief(duplicate, 20).report.valid).toBe(false);
  const wrongReference = rawBrief(20);
  wrongReference.highlights[0].articleIndex = 20;
  expect(parseLunaBrief(wrongReference, 20).report.valid).toBe(false);
});

it("rejects a watchlist item without a source even when it contains no numbers", () => {
  const articleIndexes: number[] = [];
  const response = { ...rawBrief(20), watchlist: [{ articleIndexes, signal: "Oczekiwane przejęcie Acme", why: "Może zmienić rynek." }] };
  expect(parseLunaBrief(response, 20).report.valid).toBe(false);
  response.watchlist[0].articleIndexes = [0];
  expect(parseLunaBrief(response, 20).report.valid).toBe(true);
});

it("rejects an unsupported number appearing only in the generated section title", async () => {
  const response = rawBrief(20);
  response.sections[0].title = "Acme podpisała 999 nowych umów";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(response)) }] }],
  }) }));
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5000 });
  expect(result.status).toBe("retryable_failure");
  expect(result.validationReport?.hardErrors).toContainEqual(expect.stringContaining("title contains numbers absent from its cited sources: 999"));
});


it("sends the same evidence used by validation instead of conflicting feed summaries", async () => {
  const conflicting = structuredClone(input);
  conflicting.articles[0].summary = "UNTRUSTED_SUMMARY with 999 contracts.";
  conflicting.articles[0].publishedAt = "2026-09-26T00:00:00Z";
  conflicting.articles[0].sourceMaterials.push({ ...conflicting.articles[0].sourceMaterials[0], contentMode: "feed_only", text: "UNTRUSTED_FEED with 998 contracts." });
  const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
  vi.stubGlobal("fetch", fetchMock);
  await generateDigestBriefWithLuna({ input: conflicting, timeoutMs: 5000 });
  const prompt = JSON.parse(fetchMock.mock.calls[0][1].body).input;
  expect(prompt).not.toContain("UNTRUSTED_SUMMARY");
  expect(prompt).not.toContain("UNTRUSTED_FEED");
  expect(prompt).not.toContain("2026-09-26T00:00:00Z");
  expect(prompt).toContain(prose);
});

it("identifies output truncation so retries can request more space without shortening the brief", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "incomplete", incomplete_details: { reason: "max_output_tokens" },
    output: [{ type: "message", content: [{ type: "output_text", text: '{"summary":' }] }],
  }) });
  vi.stubGlobal("fetch", fetchMock);
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5000 });
  expect(result).toMatchObject({ status: "retryable_failure", errorCode: "openai_output_limit" });
});

it("respects the provider's retry interval on rate limiting", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429,
    headers: new Headers({ "retry-after": "180" }), json: async () => ({ error: { code: "rate_limit_exceeded" } }) }));
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5000 });
  expect(result).toMatchObject({ status: "retryable_failure", retryAfterMs: 180000 });
});

it("increases the output budget only after confirmed truncation and still validates the whole response", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(rawBrief(20))) }] }],
  }) });
  vi.stubGlobal("fetch", fetchMock);
  const result = await generateDigestBriefWithLuna({ input, timeoutMs: 5000, attempt: 2, previousErrorCode: "openai_output_limit" });
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).max_output_tokens).toBe(10500);
  expect(result.status).toBe("generated");
  await generateDigestBriefWithLuna({ input, timeoutMs: 5000, attempt: 3, previousErrorCode: "openai_output_limit" });
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).max_output_tokens).toBe(14000);
  await generateDigestBriefWithLuna({ input, timeoutMs: 5000, attempt: 2, previousErrorCode: "openai_timeout" });
  expect(JSON.parse(fetchMock.mock.calls[2][1].body).max_output_tokens).toBe(7000);
});

it("never publishes filtered output or a partial response even when its JSON is valid", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "incomplete", incomplete_details: { reason: "content_filter" },
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(rawBrief(20))) }] }],
  }) }));
  expect(await generateDigestBriefWithLuna({ input, timeoutMs: 5000 })).toMatchObject({ status: "terminal_failure", errorCode: "openai_content_filter" });
});

it("uses the frozen language for both prompt parts and repairs", async () => {
  const request = vi.fn().mockResolvedValue({ ok: false, status: 500 });
  vi.stubGlobal("fetch", request);
  for (const locale of ["en", "pl"] as const) {
    await generateDigestBriefWithLuna({ input: { ...input, locale }, timeoutMs: 5000, repairInstructions: "test-error" });
    const body = JSON.parse(request.mock.calls.at(-1)![1].body);
    expect(body.instructions).toContain(locale === "en" ? "clear English" : "po polsku");
    expect(body.input).toContain(locale === "en" ? "Prepare a full briefing" : "Przygotuj pełny briefing");
    expect(body.input).toContain("test-error");
  }
});

it("accepts the December emissions figures only in the section citing them", async () => {
  const frozen = structuredClone(input);
  frozen.articles[11].sourceMaterials[0].text = "An extra 116m tonnes of pollution. Existing datacentres emit 17m tonnes. Emissions could reach 130m tonnes.";
  const response = rawBrief(20);
  response.sections[11].text += " Emisje wynoszą 17 mln ton i mogą sięgnąć 130 mln ton. Wzrost to 116 mln ton.";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(response)) }] }],
  }) }));
  const generate = () => generateDigestBriefWithLuna({ input: frozen, timeoutMs: 5000 });
  expect((await generate()).status).toBe("generated");
  response.sections[3].text = response.sections[11].text;
  expect((await generate()).validationReport?.hardErrors).toContainEqual(
    expect.stringContaining("Section 3 contains numbers absent from its cited sources: 17000000, 130000000, 116000000."),
  );
});

function wireBrief(response: ReturnType<typeof rawBrief>) {
  const { sections, ...rest } = response;
  return { ...rest, ...Object.fromEntries(sections.map(({ articleIndex, ...section }) => [`section_${articleIndex}`, section])) };
}

it("binds sections to frozen sources and repairs only missing or ungrounded stories across workers", async () => {
  const frozen = structuredClone(input);
  frozen.articles[15].sourceMaterials[0].text += " Shipment of 512 Dell servers.";
  const response = rawBrief(20);
  response.sections[3].text += " Wysłano 512 serwerów.";
  response.sections.pop();
  let output: unknown = wireBrief(response);
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(output) }] }],
  }) });
  vi.stubGlobal("fetch", request);
  const generate = (checkpoint?: unknown, repairInstructions?: string) =>
    generateDigestBriefWithLuna({ input: frozen, timeoutMs: 5000, checkpoint, repairInstructions });
  const first = await generate();
  expect(first.status).toBe("retryable_failure");
  const body = (n: number) => JSON.parse(request.mock.calls[n][1].body);
  expect(body(0).text.format.schema.required).toContain("section_19");
  expect(JSON.stringify(first.checkpoint)).not.toContain("512");
  const { articleIndex: _, ...fixed } = rawBrief(20).sections[3];
  output = { section_3: fixed, section_19: { ...fixed, title: "Błąd 999" }, section_0: { ...fixed, title: "Nadpisany" } };
  const errors = first.validationReport!.hardErrors.join("\n");
  const second = await generate(first.checkpoint, errors);
  expect(body(1).input).toContain(errors);
  expect(body(1).text.format.schema.required).toEqual(["section_3", "section_19"]);
  expect(body(1).input).not.toContain("Shipment of 512");
  expect(second.status).toBe("retryable_failure");
  output = { section_19: fixed };
  const last = await generate(second.checkpoint);
  expect(body(2).text.format.schema.required).toEqual(["section_19"]);
  expect(body(2).input).not.toContain("Title 3");
  expect(last.status).toBe("generated");
  expect(last.brief.sections[0].title).toBe("Inwestycja Acme");
  expect(last.brief.sections.map(section => section.paragraphs[0].articleIndexes[0])).toEqual(input.articles.map(a => a.index));
});

it("repairs an unsupported lead without rewriting the articles", async () => {
  const response = rawBrief(20);
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({
    status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(wireBrief(response)) }] }],
  }) });
  vi.stubGlobal("fetch", request);
  response.summary += " Sprzedano 777 sztuk.";
  const first = await generateDigestBriefWithLuna({ input, timeoutMs: 5000 });
  response.summary = sentence;
  const last = await generateDigestBriefWithLuna({ input, timeoutMs: 5000, checkpoint: first.checkpoint });
  expect(JSON.parse(request.mock.calls[1][1].body).text.format.schema.required).toEqual(["summary", "summaryArticleIndexes"]);
  expect(last.status).toBe("generated");
});
