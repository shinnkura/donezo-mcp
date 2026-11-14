import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getTaskById } from "../task-resolver.js";
import { resolveTagIds } from "../tag-resolver.js";
import { logActivity, truncate } from "../activity-logger.js";

export const updateTaskInput = z.object({
  taskId: z.string().min(1),
  content: z.string().min(1).optional(),
  notes: z.string().optional(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  tags: z.array(z.string()).optional(),
});
export interface UpdateTaskDeps {
  supabase: SupabaseClient;
  getUserId: () => Promise<string>;
}

export async function handleUpdateTask(
  deps: UpdateTaskDeps,
  args: z.infer<typeof updateTaskInput>
) {
  const { supabase } = deps;
  const task = await getTaskById(supabase, args.taskId);

  const update: Record<string, unknown> = {};
  if (args.content !== undefined) update.content = args.content;
  if (args.notes !== undefined) update.notes = args.notes;
  if (args.scheduledDate !== undefined) update.scheduled_date = args.scheduledDate;

  if (args.tags !== undefined) {
    const userId = await deps.getUserId();
    const { data: nb, error: nbErr } = await supabase
      .from("notebooks").select("workspace_id")
      .eq("id", task.notebookId!).maybeSingle();
    if (nbErr) throw nbErr;
    if (!nb) throw new Error(`Notebook not found for task: ${args.taskId}`);
    update.tags = await resolveTagIds(
      supabase, (nb as any).workspace_id, userId, args.tags
    );
  }

  const updatedFields = Object.keys(update).map((k) =>
    k === "scheduled_date" ? "scheduledDate" : k
  );
  if (updatedFields.length === 0) {
    throw new Error("update_task: no fields to update");
  }

  const { error } = await supabase.from("lines").update(update).eq("id", args.taskId);
  if (error) throw error;

  try {
    const userId = await deps.getUserId();
    await logActivity(supabase, {
      taskId: args.taskId,
      tool: "update_task",
      summary: `Updated task 「${truncate(task.content)}」: ${updatedFields.join(", ")}`,
      userId,
      metadata: { fields: updatedFields },
    });
  } catch (err) {
    console.error(`[donezo-mcp][update_task] activity log failed: ${err}`);
  }

  return { ok: true as const, updatedFields };
}
