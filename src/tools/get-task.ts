import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getTaskById, lineFromRow, type LineRow } from "../task-resolver.js";
import { collectTaskImages } from "../task-images.js";

export const getTaskInput = z.object({
  taskId: z.string().min(1),
});

export interface GetTaskDeps {
  supabase: SupabaseClient;
}

export async function handleGetTask(
  deps: GetTaskDeps,
  args: { taskId: string }
) {
  const { supabase } = deps;
  const line = await getTaskById(supabase, args.taskId);

  // 子行 (task-note) 取得。status を持つ行はサブタスク、持たない行はコメント。
  // アプリ側の表示も同じ規則で分けている (task-detail-sidebar.tsx 参照)。
  const { data: childRows, error: subErr } = await supabase
    .from("lines")
    .select("*")
    .eq("parent_task_id", line.id)
    .eq("type", "task-note")
    .order("created_at", { ascending: true });
  if (subErr) throw subErr;

  const children = ((childRows ?? []) as LineRow[]).map(lineFromRow);

  const subtasks = children
    .filter((c) => !!c.status)
    .map((sub) => ({
      id: sub.id,
      content: sub.content,
      status: sub.status,
      assignee: sub.assignee,
      createdAt: sub.createdAt,
    }));

  // コメントは中断したセッションの引き継ぎ材料になるため、サブタスクと混ぜず
  // 時系列のまま返す。ask_question が入れた質問は「❓」プレフィクスで見分ける。
  const comments = children
    .filter((c) => !c.status)
    .map((c) => ({
      id: c.id,
      body: c.content,
      author: c.assignee === "claude" ? ("claude" as const) : ("user" as const),
      isQuestion: c.assignee === "claude" && c.content.startsWith("❓"),
      createdAt: c.createdAt,
    }));

  // Notes (メモ欄) に貼られた画像を集めて image ブロックとして同梱する。
  // AI がスクショや図の中身を見て作業を進められるようにするため。
  // registry 側がこの __mcpImages__ を取り出して MCP の image コンテンツに展開し、
  // JSON テキストからは除外する。画像が無い / 取得に失敗した分は空配列になる。
  const imageBlocks = await collectTaskImages(supabase, line.notes);

  // notebook 取得 (notebookId は必須)
  if (!line.notebookId) {
    throw new Error(`Notebook not found for task: ${line.id}`);
  }
  const { data: nbRow, error: nbErr } = await supabase
    .from("notebooks")
    .select("id, name")
    .eq("id", line.notebookId)
    .maybeSingle();
  if (nbErr) throw nbErr;
  if (!nbRow) {
    throw new Error(`Notebook not found for task: ${line.id}`);
  }
  const notebook: { id: string; name: string } = { id: nbRow.id, name: nbRow.name };

  // タグ名解決
  let tagNames: string[] = [];
  if (line.tags && line.tags.length > 0) {
    const { data: tagRows, error: tagErr } = await supabase
      .from("tags")
      .select("id, name")
      .in("id", line.tags);
    if (tagErr) throw tagErr;
    tagNames = (tagRows ?? []).map((t: { name: string }) => t.name);
  }

  return {
    id: line.id,
    content: line.content,
    status: line.status ?? "not-started",
    notes: line.notes,
    scheduledDate: line.scheduledDate,
    tags: tagNames,
    subtasks,
    comments,
    notebook,
    // registry が content へ展開してから JSON から取り除く (下記 __mcpImages__)。
    // 画像が無い場合は空配列。
    __mcpImages__: imageBlocks,
  };
}
