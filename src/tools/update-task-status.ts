import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getTaskById } from "../task-resolver.js";
import { logActivity } from "../activity-logger.js";

export const updateTaskStatusInput = z.object({
  taskId: z.string().min(1),
  status: z.enum(["not-started", "in-progress", "review", "completed"]),
});

export interface UpdateTaskStatusDeps {
  supabase: SupabaseClient;
  getUserId: () => Promise<string>;
}

export async function handleUpdateTaskStatus(
  deps: UpdateTaskStatusDeps,
  args: { taskId: string; status: "not-started" | "in-progress" | "review" | "completed" }
) {
  const { supabase } = deps;
  const line = await getTaskById(supabase, args.taskId);
  const fromStatus = line.status ?? "not-started";

  const { error } = await supabase
    .from("lines")
    .update({ status: args.status })
    .eq("id", args.taskId);
  if (error) throw error;

  // Best-effort history record (don't fail tool if this fails)
  try {
    await supabase.from("task_status_history").insert({
      id: crypto.randomUUID(),
      line_id: args.taskId,
      notebook_id: line.notebookId,
      task_content: line.content,
      from_status: fromStatus,
      to_status: args.status,
      changed_at: Date.now(),
    });
  } catch (err) {
    console.error(`[donezo-mcp][update_task_status] history insert failed: ${err}`);
  }

  try {
    const userId = await deps.getUserId();
    await logActivity(supabase, {
      taskId: args.taskId,
      tool: "update_task_status",
      summary: `Status changed: ${fromStatus} → ${args.status}`,
      userId,
      metadata: { from: fromStatus, to: args.status },
    });
  } catch (err) {
    console.error(`[donezo-mcp][update_task_status] activity log failed: ${err}`);
  }

  return { ok: true as const };
}
