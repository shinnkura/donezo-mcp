import type { SupabaseClient } from "@supabase/supabase-js";

export interface ListNotebooksDeps {
  supabase: SupabaseClient;
}

export async function handleListNotebooks(deps: ListNotebooksDeps) {
  const { supabase } = deps;
  const { data: nbRows, error: nbErr } = await supabase
    .from("notebooks")
    .select("id, name, is_completed")
    .order("created_at", { ascending: true });
  if (nbErr) throw nbErr;

  const { data: lineRows, error: lineErr } = await supabase
    .from("lines")
    .select("notebook_id")
    .eq("type", "task")
    .neq("status", "completed");
  if (lineErr) throw lineErr;

  const counts = new Map<string, number>();
  for (const row of (lineRows ?? []) as Array<{ notebook_id: string | null }>) {
    if (!row.notebook_id) continue;
    counts.set(row.notebook_id, (counts.get(row.notebook_id) ?? 0) + 1);
  }

  return {
    notebooks: ((nbRows ?? []) as any[]).map((nb) => ({
      id: nb.id,
      name: nb.name,
      isCompleted: !!nb.is_completed,
      incompleteTaskCount: counts.get(nb.id) ?? 0,
    })),
  };
}
