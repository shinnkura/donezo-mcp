export type TaskStatus = "not-started" | "in-progress" | "review" | "completed";

export interface Line {
  id: string;
  type: "text" | "task" | "task-note" | "memo";
  content: string;
  status?: TaskStatus;
  createdAt: number;
  parentTaskId?: string;
  notebookId?: string;
  assignee?: "user" | "claude";
  scheduledDate?: string;
  notes?: string;
  tags?: string[];
}

export interface Notebook {
  id: string;
  name: string;
}

export interface ClaudeActivityLog {
  id: string;
  taskId: string;
  userId: string;
  tool: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: number;
}
