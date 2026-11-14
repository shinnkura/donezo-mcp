import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { handleListNotebooks } from "./list-notebooks.js";
import { listTasksInput, handleListTasks } from "./list-tasks.js";
import { getTaskInput, handleGetTask } from "./get-task.js";
import { createNotebookInput, handleCreateNotebook } from "./create-notebook.js";
import { createTaskInput, handleCreateTask } from "./create-task.js";
import { updateTaskInput, handleUpdateTask } from "./update-task.js";
import { updateTaskStatusInput, handleUpdateTaskStatus } from "./update-task-status.js";
import { addCommentInput, handleAddComment } from "./add-comment.js";
import { askQuestionInput, handleAskQuestion } from "./ask-question.js";
import { listMemosInput, handleListMemos } from "./list-memos.js";
import { getMemoInput, handleGetMemo } from "./get-memo.js";
import { createMemoInput, handleCreateMemo } from "./create-memo.js";
import { updateMemoInput, handleUpdateMemo } from "./update-memo.js";

export interface SharedDeps {
  supabase: SupabaseClient;
  getUserId: () => Promise<string>;
  /**
   * 接続してきた AI クライアントの名前 (stdio: initialize の clientInfo.name /
   * リモート: OAuth の client_name)。add_comment / ask_question がコメントの名義として
   * 操作ログに控える (ai-author.ts 参照)。分からなければ undefined。
   */
  getClientName?: () => string | undefined;
}

export interface ToolDef {
  name: string;
  description: string;
  schema: z.ZodRawShape; // server.tool() が受け取る shape (xxxInput.shape)
  handler: (deps: SharedDeps, args: any) => Promise<unknown>;
}

export const toolRegistry: ToolDef[] = [
  {
    name: "list_notebooks",
    description: "List all notebooks with incomplete task counts.",
    schema: {},
    handler: (deps) => handleListNotebooks(deps),
  },
  {
    name: "list_tasks",
    description:
      "List Donezo tasks with optional filters (notebook, status, scheduled date range, tag name, text query). " +
      "Excludes completed unless status is specified. When notebookId is given, results are returned in " +
      "lineOrder (the order the user arranged them in that notebook); otherwise newest first.",
    schema: listTasksInput.shape,
    handler: (deps, args) => handleListTasks(deps, args),
  },
  {
    name: "get_task",
    description:
      "Get a Donezo task detail: notes (the spec), subtasks, and the comment " +
      "thread (previous progress notes and ask_question questions/answers). " +
      "Read comments before resuming a task you worked on earlier. " +
      "Any images embedded in the notes are returned as image content blocks " +
      "so you can see screenshots/diagrams and work from them.",
    schema: getTaskInput.shape,
    handler: (deps, args) => handleGetTask(deps, args),
  },
  {
    name: "create_notebook",
    description: "Create a new notebook in the user's personal workspace.",
    schema: createNotebookInput.shape,
    handler: (deps, args) => handleCreateNotebook(deps, args),
  },
  {
    name: "create_task",
    description:
      "Create a new task in a notebook (with optional notes, scheduled date, tag names, subtasks).",
    schema: createTaskInput.shape,
    handler: (deps, args) => handleCreateTask(deps, args),
  },
  {
    name: "update_task",
    description:
      "Update a task's title, notes, scheduled date (null to clear), or tags (full replace). Cannot delete tasks. Note: if the user is actively editing this task in the Donezo app, external updates may be overwritten by the app's next sync.",
    schema: updateTaskInput.shape,
    handler: (deps, args) => handleUpdateTask(deps, args),
  },
  {
    name: "update_task_status",
    description: "Update a Donezo task's status.",
    schema: updateTaskStatusInput.shape,
    handler: (deps, args) => handleUpdateTaskStatus(deps, args),
  },
  {
    name: "add_comment",
    description:
      "Append a comment (task-note) to a Donezo task. Does not change task status.",
    schema: addCommentInput.shape,
    handler: (deps, args) => handleAddComment(deps, args),
  },
  {
    name: "ask_question",
    description:
      "Pause and ask the user a question about a Donezo task instead of guessing. " +
      "Adds the question as an AI-authored task-note, sets task status to 'review', " +
      "and ends the session. The user can respond in Donezo and resume by " +
      "setting the task back to 'in-progress'.",
    schema: askQuestionInput.shape,
    handler: (deps, args) => handleAskQuestion(deps, args),
  },
  {
    name: "list_memos",
    description:
      "List the user's memos (Memos page): id, title, linked notebookId, updatedAt. " +
      "Filters: notebookId ('none' for unlinked memos), query (title+content substring), limit (default 50).",
    schema: listMemosInput.shape,
    handler: (deps, args) => handleListMemos(deps, args),
  },
  {
    name: "get_memo",
    description: "Get a memo's full Markdown content and metadata by id.",
    schema: getMemoInput.shape,
    handler: (deps, args) => handleGetMemo(deps, args),
  },
  {
    name: "create_memo",
    description:
      "Create a memo (Memos page). The first non-empty line of content becomes the title. " +
      "Optionally link it to a notebook via notebookId.",
    schema: createMemoInput.shape,
    handler: (deps, args) => handleCreateMemo(deps, args),
  },
  {
    name: "update_memo",
    description:
      "Update a memo's content (title is re-derived from the first line) and/or its notebook link " +
      "(notebookId: null to unlink). Memos are saved immediately and are not affected by the app's sync, " +
      "so external edits are safe.",
    schema: updateMemoInput.shape,
    handler: (deps, args) => handleUpdateMemo(deps, args),
  },
];

export function errorToString(err: unknown): string {
  if (err instanceof Error) return `${err.message}\n${err.stack ?? ""}`;
  if (err && typeof err === "object") {
    try {
      return JSON.stringify(err, Object.getOwnPropertyNames(err as object), 2);
    } catch {
      return String(err);
    }
  }
  return String(err);
}

/** 画像ブロック (base64)。get_task が Notes の画像を同梱するのに使う。 */
interface McpImageBlock {
  data: string;
  mimeType: string;
}

/**
 * ハンドラ結果に __mcpImages__ (画像ブロック配列) があれば取り出し、
 * 残りを JSON テキスト化する。画像は MCP の image コンテンツとして別途返す。
 * これ以外のツールは __mcpImages__ を持たないのでテキスト 1 ブロックのまま。
 */
function toContentBlocks(result: unknown): Array<
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
> {
  let images: McpImageBlock[] = [];
  let payload = result;
  if (result && typeof result === "object" && "__mcpImages__" in result) {
    const { __mcpImages__, ...rest } = result as Record<string, unknown>;
    if (Array.isArray(__mcpImages__)) images = __mcpImages__ as McpImageBlock[];
    payload = rest;
  }
  const blocks: Array<
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
  > = [{ type: "text", text: JSON.stringify(payload, null, 2) }];
  for (const img of images) {
    if (img && typeof img.data === "string" && typeof img.mimeType === "string") {
      blocks.push({ type: "image", data: img.data, mimeType: img.mimeType });
    }
  }
  return blocks;
}

export function registerRegistryTools(
  server: McpServer,
  deps: SharedDeps
): string[] {
  for (const tool of toolRegistry) {
    server.tool(tool.name, tool.description, tool.schema, async (args: unknown) => {
      try {
        const result = await tool.handler(deps, args);
        return {
          content: toContentBlocks(result),
        };
      } catch (err) {
        const msg = errorToString(err);
        console.error(`[donezo-mcp][${tool.name}] error: ${msg}`);
        return {
          isError: true,
          content: [{ type: "text" as const, text: `${tool.name} failed: ${msg}` }],
        };
      }
    });
  }
  return toolRegistry.map((t) => t.name);
}
