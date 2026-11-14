import { z } from "zod";
import type { SharedDeps } from "./registry.js";

export const createMemoInput = z.object({
  content: z.string().describe("Markdown body. The first non-empty line becomes the title."),
  notebookId: z.string().optional().describe("Optional notebook to link the memo to."),
});

const MEMO_TITLE_MAX = 120;
const MD_LINE_PREFIX = /^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s*)?|>\s*|\d+\.\s+)/;
// アプリ側 lib/memo-utils.ts の deriveMemoTitle と同じ規則(パッケージは app lib を import できないため複製。変えるときは両方)
export function deriveMemoTitle(content: string): string {
  for (const raw of content.split("\n")) {
    const line = raw.replace(MD_LINE_PREFIX, "").trim();
    if (line) return line.slice(0, MEMO_TITLE_MAX);
  }
  return "無題";
}

// メモの表示先ワークスペースを解決する。
// notebookId があればそのノートブックの WS、なければ所有者の個人 WS。
// どちらも引けなければ null(アプリ側は NULL を個人 WS 表示として扱う)
async function resolveWorkspaceId(
  deps: SharedDeps,
  userId: string,
  notebookId?: string
): Promise<string | null> {
  if (notebookId) {
    const { data } = await deps.supabase
      .from("notebooks")
      .select("workspace_id")
      .eq("id", notebookId)
      .maybeSingle();
    if (data?.workspace_id) return data.workspace_id;
  }
  const { data } = await deps.supabase
    .from("workspaces")
    .select("id")
    .eq("owner_id", userId)
    .eq("type", "personal")
    .limit(1);
  return data?.[0]?.id ?? null;
}

export async function handleCreateMemo(
  deps: SharedDeps,
  args: z.infer<typeof createMemoInput>
) {
  const userId = await deps.getUserId();
  const insertData: Record<string, unknown> = {
    user_id: userId,
    content: args.content,
    title: deriveMemoTitle(args.content),
  };
  if (args.notebookId) insertData.notebook_id = args.notebookId;
  const workspaceId = await resolveWorkspaceId(deps, userId, args.notebookId);
  if (workspaceId) insertData.workspace_id = workspaceId;
  const { data, error } = await deps.supabase
    .from("memos")
    .insert(insertData)
    .select("id, title, content, notebook_id, created_at, updated_at")
    .single();
  if (error) throw error;
  return mapMemo(data);
}

export function mapMemo(row: any) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    notebookId: row.notebook_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
