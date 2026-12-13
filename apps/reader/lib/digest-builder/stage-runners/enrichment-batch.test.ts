import { afterEach, expect, it, vi } from "vitest";
import type { PipelineStageRun } from "../types";
import { runEnrichmentStage } from "./enrichment";

const { rpc, update, upsert } = vi.hoisted(() => ({
  rpc: vi.fn(),
  update: vi.fn(() => ({ eq: async () => ({ error: null }) })),
  upsert: vi.fn(async () => ({ error: null })),
}));
vi.mock("../../supabase", () => ({ createSupabaseAdminClient: () => ({ rpc, from: () => ({ update, upsert }) }) }));
vi.mock("../run-articles", () => ({
  loadRunArticlesByIds: async (ids: string[]) =>
    ids.map((id) => ({ id, canonical_url: "https://example.test/" + id, raw_summary: "" })),
}));
vi.mock("../../source-discovery/bounded-fetch", () => ({ fetchBoundedText: async () => ({ body: "" }) }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("saves four records in one leased write, retries failures and keeps legacy writes", async () => {
  vi.stubEnv("DIGEST_BATCH_WRITE", "1");
  const ids = ["a", "b", "c", "d"];
  const stage = {
    id: "stage",
    lease_token: "lease",
    metrics: { candidateArticleIds: ids },
  } as unknown as PipelineStageRun;
  const run = () => runEnrichmentStage({ stage, digestRunId: "run", deadlineMs: Date.now() + 10000 });
  rpc.mockResolvedValueOnce({ error: new Error("lease_lost") }).mockResolvedValue({ error: null });
  await expect(run()).rejects.toThrow("lease_lost");
  expect(stage.metrics).toEqual({ candidateArticleIds: ids });
  expect((await run()).metrics).toMatchObject({ writes: 1, processedArticleIds: ids });
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(rpc.mock.calls[1][1].p_batch).toHaveLength(4);
  expect(update).not.toHaveBeenCalled();
  expect(upsert).not.toHaveBeenCalled();
  stage.lease_token = null;
  expect((await run()).metrics).toMatchObject({ writes: 5 });
  expect(update).toHaveBeenCalledTimes(4);
  expect(upsert).toHaveBeenCalledOnce();
});
