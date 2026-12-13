import "server-only";
import { timed } from "../../reader-timing";

import {getOrCreateSourcePortfolio} from "../../source-portfolio";
import {getDigestSettingsForRun} from "../../digest-settings";
import { createSupabaseAdminClient } from "../../supabase";
import { fetchSourceItemsForRun } from "../source-item-intake";
import type { StageRunner } from "../types";

export const runSourceFetchStage: StageRunner = async ({ digestRunId }) => {
  // Never reuse another run's portfolio after an error or an intentional empty selection.
  const [portfolio,settings]=await Promise.all([getOrCreateSourcePortfolio(digestRunId), getDigestSettingsForRun(digestRunId)]);
  const {sources,mode:portfolioMode}=portfolio;
  const proposedChangeCount=portfolio.decisions.filter(d=>d.proposedSelected!==d.legacyEnabled).length;
  const {metrics,sourceItems,sourceObservations}=await timed("digest.sources", fetchSourceItemsForRun({digestRunId,sources,freshnessWindowHours:settings.freshnessWindowHours}));
  const publishableSourceIds = new Set(
    sources.filter((source) => source.portfolioRole !== "probe").map((source) => source.id),
  );
  const publishableSourceItems = sourceItems.filter(
    (item) => !item.reader_source_id || publishableSourceIds.has(item.reader_source_id),
  );
  const supabase = createSupabaseAdminClient();
  const [{ error: deleteError }, { error: observationDeleteError }] = await Promise.all([
    supabase.from("source_items").delete().eq("digest_run_id", digestRunId),
    supabase.from("source_run_observations").delete().eq("digest_run_id", digestRunId),
  ]);

  if (deleteError) {
    throw deleteError;
  }
  if (observationDeleteError) {
    throw observationDeleteError;
  }

  if (publishableSourceItems.length) {
    const { error: insertError } = await supabase.from("source_items").insert(publishableSourceItems);

    if (insertError) {
      throw insertError;
    }
  }

  if (sourceObservations.length) {
    const { error: observationError } = await supabase.from("source_run_observations").insert(sourceObservations);

    if (observationError) {
      throw observationError;
    }
  }

  return {
    metrics: {
      ...metrics,
      portfolioFallback:false,
      portfolioMode,
      probeItemCount: sourceItems.length - publishableSourceItems.length,
      proposedChangeCount,
    },
  };
};
