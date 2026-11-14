import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getTaskById } from "../task-resolver.js";
import { logActivity, truncate } from "../activity-logger.js";
import { buildAuthorMetadata } from "../ai-author.js";

export const addCommentInput = z.object({
  taskId: z.string().min(1),
  body: z.string().min(1),
});

export interface AddCommentDeps {
  supabase: SupabaseClient;
  getUserId: () => Promise<string>;
  /** 接続してきた AI クライアントの名前 (コメントの名義用。ai-author.ts 参照) */
  getClientName?: () => string | undefined;
}

export async function handleAddComment(
  deps: AddCommentDeps,
  args: { taskId: string; body: string }
) {
  const { supabase } = deps;
  const taskLine = await getTaskById(supabase, args.taskId);

  // 同一 parent_task_id 配下の max line_order を取得して +1
  const { data: maxRows, error: maxErr } = await supabase
    .from("lines")
    .select("line_order")
    .eq("parent_task_id", args.taskId)
    .order("line_order", { ascending: false })
    .limit(1);
  if (maxErr) throw maxErr;
  const nextOrder = ((maxRows?.[0]?.line_order ?? 0) as number) + 1;

  const now = Date.now();
  const commentId = crypto.randomUUID();
  const row = {
    id: commentId,
    notebook_id: taskLine.notebookId,
    type: "task-note",
    content: args.body,
    parent_task_id: args.taskId,
    // "claude" は「AI が書いた」目印 (DB の CHECK 制約で 'user' | 'claude' のみ)。
    // どの AI かは下の操作ログの metadata.author に控える
    assignee: "claude",
    created_at: now,
    line_order: nextOrder,
  };

  const { data, error } = await supabase
    .from("lines")
    .insert(row)
    .select()
    .single();
  if (error) throw error;

  try {
    const userId = await deps.getUserId();
    await logActivity(supabase, {
      taskId: args.taskId,
      tool: "add_comment",
      summary: `Added comment: 「${truncate(args.body)}」`,
      userId,
      metadata: {
        comment_id: data.id,
        preview: truncate(args.body, 80),
        ...buildAuthorMetadata(deps.getClientName?.()),
      },
    });
  } catch (err) {
    console.error(`[donezo-mcp][add_comment] activity log failed: ${err}`);
  }

  return { ok: true as const, commentId: data.id as string };
}
