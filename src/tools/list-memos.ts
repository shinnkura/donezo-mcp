import { z } from "zod";
import type { SharedDeps } from "./registry.js";

export const listMemosInput = z.object({
  notebookId: z
    .string()
    .optional()
    .describe("Filter by notebook id, or 'none' for memos with no notebook."),
  query: z.string().optional().describe("Substring match against title and content."),
  limit: z.number().optional().describe("Max results (default 50)."),
});

const DEFAULT_LIMIT = 50;

// PostgREST の or() 構文で特別な意味を持つ文字("," で条件区切り、"%"/"_" は ilike のワイルドカード)を
// バックスラッシュエスケープする。ユーザーの検索語をそのまま埋め込むと or 構文を壊せてしまうため。
function escapeOrPattern(value: string): string {
  return value.replace(/[%_,]/g, (c) => `\\${c}`);
}

export async function handleListMemos(
  deps: SharedDeps,
  args: z.infer<typeof listMemosInput>
) {
  const userId = await deps.getUserId();
  let q = deps.supabase
    .from("memos")
    .select("id, title, notebook_id, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (args.notebookId === "none") {
    q = q.is("notebook_id", null);
  } else if (args.notebookId) {
    q = q.eq("notebook_id", args.notebookId);
  }

  if (args.query) {
    const escaped = escapeOrPattern(args.query);
    q = q.or(`title.ilike.%${escaped}%,content.ilike.%${escaped}%`);
  }

  q = q.limit(args.limit ?? DEFAULT_LIMIT);

  const { data, error } = await q;
  if (error) throw error;

  return {
    memos: (data ?? []).map((row: any) => ({
      id: row.id,
      title: row.title,
      notebookId: row.notebook_id ?? null,
      updatedAt: row.updated_at,
    })),
  };
}
