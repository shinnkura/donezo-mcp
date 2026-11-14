import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export const listTasksInput = z.object({
  notebookId: z.string().optional(),
  status: z.enum(["not-started", "in-progress", "review", "completed"]).optional(),
  scheduledFrom: z.string().optional(), // YYYY-MM-DD
  scheduledTo: z.string().optional(),
  tag: z.string().optional(),           // タグ名
  query: z.string().optional(),         // content 部分一致
  limit: z.number().int().min(1).max(200).optional(),
});
export type ListTasksInput = z.infer<typeof listTasksInput>;

export interface ListTasksDeps {
  supabase: SupabaseClient;
}

interface RawLineRow {
  id: string;
  type: string;
  content: string;
  status: string | null;
  notebook_id: string | null;
  assignee: string | null;
  created_at: number;
  scheduled_date: string | null;
  line_order: number | null;
  sort_order: number | null;
  tags?: string[] | null;
}

export async function handleListTasks(deps: ListTasksDeps, input: ListTasksInput) {
  const { supabase } = deps;

  // タグ名 → id 解決 (見つからなければ空リスト確定)
  let tagIds: string[] | null = null;
  if (input.tag) {
    const { data: tagRows, error: tagErr } = await supabase
      .from("tags").select("id").eq("name", input.tag);
    if (tagErr) throw tagErr;
    tagIds = (tagRows ?? []).map((r: any) => r.id);
    if (tagIds.length === 0) return { tasks: [] };
  }

  let query = supabase.from("lines").select("*").eq("type", "task");
  if (input.status) {
    query = query.eq("status", input.status);
  } else {
    query = query.neq("status", "completed");
  }
  if (input.notebookId) query = query.eq("notebook_id", input.notebookId);
  if (input.scheduledFrom) query = query.gte("scheduled_date", input.scheduledFrom);
  if (input.scheduledTo) query = query.lte("scheduled_date", input.scheduledTo);
  if (input.query) query = query.ilike("content", `%${input.query}%`);
  // 単一ノートブック内は line_order 昇順 = アプリのノートブック画面の並び順。
  // (ノートブックを跨ぐと line_order は比較できないので従来どおり作成日時の新しい順)
  query = input.notebookId
    ? query.order("line_order", { ascending: true })
    : query.order("created_at", { ascending: false });
  query = query.limit(input.limit ?? 50);

  const { data: lineRows, error: lineErr } = await query;
  if (lineErr) throw lineErr;
  let lines = (lineRows ?? []) as RawLineRow[];

  // タグ絞り込みはカラム型 (jsonb/text[]) に依存しないよう JS 側で行う
  if (tagIds) {
    const idSet = new Set(tagIds);
    lines = lines.filter((l) =>
      Array.isArray((l as any).tags) && (l as any).tags.some((t: string) => idSet.has(t))
    );
  }

  if (lines.length === 0) return { tasks: [] };

  const notebookIds = Array.from(
    new Set(lines.map((l) => l.notebook_id).filter((v): v is string => !!v))
  );

  let notebookNames: Record<string, string> = {};
  if (notebookIds.length > 0) {
    const { data: nbRows, error: nbErr } = await supabase
      .from("notebooks")
      .select("id, name")
      .in("id", notebookIds);
    if (nbErr) throw nbErr;
    notebookNames = Object.fromEntries(
      (nbRows ?? []).map((nb: any) => [nb.id, nb.name])
    );
  }

  return {
    tasks: lines.map((l) => ({
      id: l.id,
      content: l.content,
      status: (l.status ?? "not-started") as "not-started" | "in-progress" | "review" | "completed",
      notebookId: l.notebook_id ?? "",
      notebookName: notebookNames[l.notebook_id ?? ""] ?? "",
      createdAt: l.created_at,
      scheduledDate: l.scheduled_date ?? undefined,
      // lineOrder = ノートブック画面での並び (D&D で変わる)
      // sortOrder = Today/Tomorrow/Week/Later の手動実行順 (未設定なら undefined)
      lineOrder: l.line_order ?? undefined,
      sortOrder: l.sort_order ?? undefined,
    })),
  };
}
