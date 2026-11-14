import { z } from "zod";
import type { SharedDeps } from "./registry.js";
import { mapMemo } from "./create-memo.js";

export const getMemoInput = z.object({
  memoId: z.string().describe("The memo id."),
});

export async function handleGetMemo(
  deps: SharedDeps,
  args: z.infer<typeof getMemoInput>
) {
  const { data, error } = await deps.supabase
    .from("memos")
    .select("id, title, content, notebook_id, created_at, updated_at")
    .eq("id", args.memoId)
    .single();
  if (error) throw error;
  return mapMemo(data);
}
