import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export const createNotebookInput = z.object({ name: z.string().min(1) });
export type CreateNotebookInput = z.infer<typeof createNotebookInput>;

export interface CreateNotebookDeps {
  supabase: SupabaseClient;
  getUserId: () => Promise<string>;
}

export async function handleCreateNotebook(
  deps: CreateNotebookDeps,
  args: CreateNotebookInput
) {
  const { supabase } = deps;
  const userId = await deps.getUserId();

  const notebookId = crypto.randomUUID();
  const { error } = await supabase.from("notebooks").insert({
    id: notebookId,
    user_id: userId,
    name: args.name,
    is_completed: false,
    created_at: Date.now(),
    workspace_id: `personal-${userId}`,
  });
  if (error) throw error;
  return { ok: true as const, notebookId };
}
