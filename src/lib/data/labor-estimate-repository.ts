import type { SupabaseClient } from "@supabase/supabase-js";

import { listAllRows } from "@/lib/data/list-all-rows";
import { mapProjectLaborEstimate, projectLaborEstimateToRow } from "@/lib/data/mappers";
import { mergeLaborEstimateLines } from "@/lib/estimating/labor-estimate";
import type { ProjectLaborEstimate } from "@/types";

export async function listProjectLaborEstimates(
  supabase: SupabaseClient,
): Promise<ProjectLaborEstimate[]> {
  const data = await listAllRows(supabase, "project_labor_estimates", [
    { column: "project_id" },
    { column: "sort_order" },
    { column: "role" },
  ]);
  return data.map((row) =>
    mapProjectLaborEstimate(row as Parameters<typeof mapProjectLaborEstimate>[0]),
  );
}

export async function syncProjectLaborEstimates(
  supabase: SupabaseClient,
  projectId: string,
  lines: ProjectLaborEstimate[],
): Promise<void> {
  const { data: existing, error: listError } = await supabase
    .from("project_labor_estimates")
    .select("id")
    .eq("project_id", projectId);
  if (listError) throw listError;

  const unique = [...new Map(lines.map((line) => [line.id, line])).values()];
  const keepIds = new Set(unique.map((line) => line.id));
  const toDelete = (existing ?? []).map((row) => row.id).filter((id) => !keepIds.has(id));

  if (toDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from("project_labor_estimates")
      .delete()
      .in("id", toDelete);
    if (deleteError) throw deleteError;
  }

  if (unique.length === 0) return;
  const { error: upsertError } = await supabase
    .from("project_labor_estimates")
    .upsert(unique.map(projectLaborEstimateToRow), { onConflict: "id" });
  if (upsertError) throw upsertError;
}

export async function mergeProjectLaborEstimates(
  supabase: SupabaseClient,
  sourceId: string,
  targetId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("project_labor_estimates")
    .select("id, project_id, role, hours, cost_rate, markup_percent, sort_order")
    .in("project_id", [sourceId, targetId]);
  if (error) throw error;

  const current = (data ?? []).map((row) =>
    mapProjectLaborEstimate(row as Parameters<typeof mapProjectLaborEstimate>[0]),
  );
  const merged = mergeLaborEstimateLines(current, sourceId, targetId).filter(
    (line) => line.project_id === targetId,
  );

  const sourceIds = current.filter((line) => line.project_id === sourceId).map((line) => line.id);
  if (sourceIds.length > 0) {
    const { error: deleteError } = await supabase
      .from("project_labor_estimates")
      .delete()
      .in("id", sourceIds);
    if (deleteError) throw deleteError;
  }

  if (merged.length === 0) return;
  const { error: upsertError } = await supabase
    .from("project_labor_estimates")
    .upsert(merged.map(projectLaborEstimateToRow), { onConflict: "id" });
  if (upsertError) throw upsertError;
}
