import type { SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_TAG_COLOR = "#6b7280";

export async function resolveTagIds(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  names: string[]
): Promise<string[]> {
  if (!workspaceId) {
    throw new Error(
      "resolveTagIds: notebook has no workspace_id — tags require a workspace-scoped notebook"
    );
  }
  const ids: string[] = [];
  for (const rawName of names) {
    const name = rawName.trim();
    if (!name) continue;
    const { data: existing, error: selErr } = await supabase
      .from("tags").select("id")
      .eq("workspace_id", workspaceId).eq("name", name)
      .maybeSingle();
    if (selErr) throw selErr;
    if (existing) {
      ids.push((existing as any).id);
      continue;
    }
    const { data: created, error: insErr } = await supabase
      .from("tags")
      .insert({ user_id: userId, name, color: DEFAULT_TAG_COLOR, workspace_id: workspaceId })
      .select("id")
      .single();
    if (insErr) throw insErr;
    ids.push((created as any).id);
  }
  return ids;
}
