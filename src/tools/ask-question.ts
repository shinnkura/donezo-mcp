import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getTaskById } from "../task-resolver.js";
import { logActivity, truncate } from "../activity-logger.js";
import { buildAuthorMetadata } from "../ai-author.js";

export const askQuestionInput = z.object({
  taskId: z.string().min(1),
  question: z.string().min(1),
});

export interface AskQuestionDeps {
  supabase: SupabaseClient;
  getUserId: () => Promise<string>;
  /** 接続してきた AI クライアントの名前 (コメントの名義用。ai-author.ts 参照) */
  getClientName?: () => string | undefined;
}

export async function handleAskQuestion(
  deps: AskQuestionDeps,
  args: { taskId: string; question: string }
) {
  const { supabase } = deps;

  // 1. taskId の解決 (type=task であること)
  const taskLine = await getTaskById(supabase, args.taskId);

  // 2. compute line_order for the question task-note
  const { data: maxRows, error: maxErr } = await supabase
    .from("lines")
    .select("line_order")
    .eq("parent_task_id", args.taskId)
    .order("line_order", { ascending: false })
    .limit(1);
  if (maxErr) throw maxErr;
  const nextOrder = ((maxRows?.[0]?.line_order ?? 0) as number) + 1;

  // 3. insert the question as a claude-authored task-note (with ❓ prefix)
  const now = Date.now();
  const commentId = crypto.randomUUID();
  const row = {
    id: commentId,
    notebook_id: taskLine.notebookId,
    type: "task-note",
    content: `❓ ${args.question}`,
    parent_task_id: args.taskId,
    assignee: "claude",
    created_at: now,
    line_order: nextOrder,
  };

  const { data: inserted, error: insErr } = await supabase
    .from("lines")
    .insert(row)
    .select()
    .single();
  if (insErr) throw insErr;

  // 4. set task status to review
  const { error: updErr } = await supabase
    .from("lines")
    .update({ status: "review" })
    .eq("id", args.taskId);
  if (updErr) throw updErr;

  // 5. activity log (best-effort; failure must not fail the tool)
  try {
    const userId = await deps.getUserId();
    await logActivity(supabase, {
      taskId: args.taskId,
      tool: "ask_question",
      summary: `Posted question: 「${truncate(args.question)}」`,
      userId,
      metadata: {
        question_comment_id: inserted.id,
        preview: truncate(args.question, 80),
        ...buildAuthorMetadata(deps.getClientName?.()),
      },
    });
  } catch (err) {
    console.error(`[donezo-mcp][ask_question] activity log failed: ${err}`);
  }

  return { ok: true as const, commentId: inserted.id as string };
}
