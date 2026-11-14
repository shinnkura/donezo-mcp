import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { resolveTagIds } from "../tag-resolver.js";
import { logActivity, truncate } from "../activity-logger.js";

export const createTaskInput = z.object({
  notebookId: z.string().min(1),
  content: z.string().min(1),
  notes: z.string().optional(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tags: z.array(z.string()).optional(),
  subtasks: z.array(z.string()).optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskInput>;

export interface CreateTaskDeps {
  supabase: SupabaseClient;
  getUserId: () => Promise<string>;
}

export async function handleCreateTask(
  deps: CreateTaskDeps,
  args: CreateTaskInput
) {
  const { supabase } = deps;
  const userId = await deps.getUserId();

  const { data: nb, error: nbErr } = await supabase
    .from("notebooks").select("id, workspace_id")
    .eq("id", args.notebookId).maybeSingle();
  if (nbErr) throw nbErr;
  if (!nb) throw new Error(`Notebook not found: ${args.notebookId}`);

  const tagIds = args.tags?.length
    ? await resolveTagIds(supabase, (nb as any).workspace_id, userId, args.tags)
    : [];

  // アプリの insertTaskLine("start") と同じ「先頭挿入」: 最小 line_order - 1
  const { data: minRows, error: minErr } = await supabase
    .from("lines").select("line_order")
    .eq("notebook_id", args.notebookId).is("parent_task_id", null)
    .order("line_order", { ascending: true }).limit(1);
  if (minErr) throw minErr;
  const headOrder = ((minRows?.[0]?.line_order as number | undefined) ?? 1) - 1;

  const now = Date.now();
  const taskId = crypto.randomUUID();
  const { error: insErr } = await supabase.from("lines").insert({
    id: taskId,
    notebook_id: args.notebookId,
    type: "task",
    content: args.content,
    status: "not-started",
    created_at: now,
    line_order: headOrder,
    notes: args.notes ?? null,
    scheduled_date: args.scheduledDate ?? null,
    tags: tagIds,
  });
  if (insErr) throw insErr;

  for (let i = 0; i < (args.subtasks?.length ?? 0); i++) {
    const { error: subErr } = await supabase.from("lines").insert({
      id: crypto.randomUUID(),
      notebook_id: args.notebookId,
      type: "task-note",
      content: args.subtasks![i],
      status: "not-started",
      parent_task_id: taskId,
      created_at: now + i + 1,
      line_order: i + 1,
    });
    if (subErr) {
      throw new Error(
        `create_task: task ${taskId} was created but subtask ${i + 1}/${args.subtasks!.length} failed: ${subErr.message}`
      );
    }
  }

  try {
    await logActivity(supabase, {
      taskId,
      tool: "create_task",
      summary: `Created task: 「${truncate(args.content)}」`,
      userId,
      metadata: { notebook_id: args.notebookId },
    });
  } catch (err) {
    console.error(`[donezo-mcp][create_task] activity log failed: ${err}`);
  }

  return { ok: true as const, taskId };
}
