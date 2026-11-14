import type { SupabaseClient } from "@supabase/supabase-js";

export interface LogActivityInput {
  // タスクに紐づく操作は taskId を渡す。ノートブック単位の操作(複数タスク作成など)は
  // 省略でき、その場合 task_id は null で記録される。
  taskId?: string;
  tool: string;
  summary: string;
  userId: string;
  metadata?: Record<string, unknown>;
}

export async function logActivity(
  supabase: SupabaseClient,
  input: LogActivityInput
): Promise<void> {
  const row = {
    id: crypto.randomUUID(),
    task_id: input.taskId ?? null,
    user_id: input.userId,
    tool: input.tool,
    summary: input.summary,
    metadata: input.metadata ?? null,
    created_at: Date.now(),
  };

  const { error } = await supabase
    .from("claude_activity_log")
    .insert(row);

  if (error) {
    console.error(`[donezo-mcp] activity log insert failed: ${error.message}`);
  }
}

export function truncate(str: string, max: number = 40): string {
  if (str.length <= max) return str;
  return str.slice(0, max - 1) + "…";
}
