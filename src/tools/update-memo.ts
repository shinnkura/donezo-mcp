import { z } from "zod";
import type { SharedDeps } from "./registry.js";
import { deriveMemoTitle, mapMemo } from "./create-memo.js";

export const updateMemoInput = z.object({
  memoId: z.string().describe("The memo id."),
  content: z
    .string()
    .optional()
    .describe("New Markdown body. Title is re-derived from the first non-empty line."),
  notebookId: z
    .string()
    .nullable()
    .optional()
    .describe("Notebook to link to. Omit to leave unchanged, null to unlink."),
});

export async function handleUpdateMemo(
  deps: SharedDeps,
  args: z.infer<typeof updateMemoInput>
) {
  const updateData: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (args.content !== undefined) {
    updateData.content = args.content;
    updateData.title = deriveMemoTitle(args.content);
  }
  if (args.notebookId !== undefined) {
    updateData.notebook_id = args.notebookId;
  }

  const { data, error } = await deps.supabase
    .from("memos")
    .update(updateData)
    .eq("id", args.memoId)
    .select("id, title, content, notebook_id, created_at, updated_at")
    .single();
  if (error) throw error;
  return mapMemo(data);
}
