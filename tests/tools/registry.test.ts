import { describe, it, expect } from "vitest";
import { toolRegistry } from "../../src/tools/registry";

describe("toolRegistry", () => {
  it("9 ツールが揃っている", () => {
    expect(toolRegistry.map((t) => t.name).sort()).toEqual([
      "add_comment", "ask_question", "create_notebook",
      "create_task", "get_task", "list_notebooks", "list_tasks",
      "update_task", "update_task_status",
    ]);
  });
  it("全エントリが description / schema / handler を持つ", () => {
    for (const t of toolRegistry) {
      expect(t.description.length).toBeGreaterThan(10);
      expect(typeof t.schema).toBe("object");
      expect(typeof t.handler).toBe("function");
    }
  });
});
