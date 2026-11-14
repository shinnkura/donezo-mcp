import type { SupabaseClient } from "@supabase/supabase-js";
import type { Line, TaskStatus } from "./types.js";

export type LineRow = {
  id: string;
  type: Line["type"];
  content: string;
  status: TaskStatus | null;
  created_at: number;
  parent_task_id: string | null;
  notebook_id: string | null;
  assignee: Line["assignee"] | null;
  scheduled_date: string | null;
  notes: string | null;
  tags?: string[] | null;
};

export function lineFromRow(row: LineRow): Line {
  return {
    id: row.id,
    type: row.type,
    content: row.content,
    status: row.status ?? undefined,
    createdAt: row.created_at,
    parentTaskId: row.parent_task_id ?? undefined,
    notebookId: row.notebook_id ?? undefined,
    assignee: row.assignee ?? undefined,
    scheduledDate: row.scheduled_date ?? undefined,
    notes: row.notes ?? undefined,
    tags: row.tags ?? undefined,
  };
}

export async function getTaskById(
  supabase: SupabaseClient,
  taskId: string
): Promise<Line> {
  const { data, error } = await supabase
    .from("lines")
    .select("*")
    .eq("id", taskId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(`Task not found: ${taskId}`);

  const line = lineFromRow(data as LineRow);
  if (line.type !== "task") {
    throw new Error(`Line ${taskId} is not a task (type=${line.type})`);
  }
  return line;
}
