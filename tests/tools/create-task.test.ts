import { describe, it, expect, vi } from 'vitest';
import { handleCreateTask } from '../../src/tools/create-task';
import { chainMock, tableMock } from '../helpers/supabase-mock';

function makeSupabase(overrides: Record<string, any> = {}) {
  const linesInsertQ = chainMock({ data: null, error: null });
  const base: any = tableMock({
    notebooks: chainMock({ data: { id: 'nb1', workspace_id: 'personal-u1' }, error: null }),
    lines: {
      select: (...a: any[]) => chainMock({ data: [{ line_order: 3 }], error: null }).select(...a),
      insert: linesInsertQ.insert,
    },
    claude_activity_log: chainMock({ data: null, error: null }),
    ...overrides,
  });
  const getUserId = vi.fn().mockResolvedValue('u1');
  return { supabase: base, linesInsertQ, getUserId };
}

describe('handleCreateTask', () => {
  it('タスク行を先頭 (min line_order - 1) に挿入する', async () => {
    const { supabase, linesInsertQ, getUserId } = makeSupabase();
    const result = await handleCreateTask({ supabase, getUserId }, {
      notebookId: 'nb1', content: '新タスク', notes: '仕様', scheduledDate: '2026-08-20',
    });
    expect(typeof result.taskId).toBe('string');
    const row = linesInsertQ.insert.mock.calls[0][0];
    expect(row).toMatchObject({
      notebook_id: 'nb1', type: 'task', content: '新タスク',
      status: 'not-started', notes: '仕様', scheduled_date: '2026-08-20',
      line_order: 2, // min(3) - 1
    });
  });

  it('subtasks は task-note として line_order 1..n で挿入される', async () => {
    const { supabase, linesInsertQ, getUserId } = makeSupabase();
    await handleCreateTask({ supabase, getUserId }, {
      notebookId: 'nb1', content: 'T', subtasks: ['sub1', 'sub2'],
    });
    // 1回目: task 本体, 2-3回目: subtask
    expect(linesInsertQ.insert).toHaveBeenCalledTimes(3);
    expect(linesInsertQ.insert.mock.calls[1][0]).toMatchObject({
      type: 'task-note', content: 'sub1', line_order: 1, status: 'not-started',
    });
    expect(linesInsertQ.insert.mock.calls[2][0]).toMatchObject({
      type: 'task-note', content: 'sub2', line_order: 2,
    });
  });

  it('存在しない notebookId はエラー', async () => {
    const { supabase, getUserId } = makeSupabase({ notebooks: chainMock({ data: null, error: null }) });
    await expect(
      handleCreateTask({ supabase, getUserId }, { notebookId: 'nope', content: 'T' })
    ).rejects.toThrow(/Notebook not found/);
  });

  it('subtask 挿入が失敗すると taskId と何番目かを含むエラーになる', async () => {
    const okQ = chainMock({ data: null, error: null });
    const failQ = chainMock({ data: null, error: { message: 'insert boom' } });
    let insertCall = 0;
    const insert = vi.fn((...args: any[]) => {
      insertCall++;
      // 1回目: task本体, 2回目: subtask 1件目 (失敗させる)
      return insertCall === 2 ? failQ.insert(...args) : okQ.insert(...args);
    });
    const supabase: any = tableMock({
      notebooks: chainMock({ data: { id: 'nb1', workspace_id: 'personal-u1' }, error: null }),
      lines: {
        select: (...a: any[]) => chainMock({ data: [{ line_order: 3 }], error: null }).select(...a),
        insert,
      },
      claude_activity_log: chainMock({ data: null, error: null }),
    });
    const getUserId = vi.fn().mockResolvedValue('u1');

    await expect(
      handleCreateTask({ supabase, getUserId }, { notebookId: 'nb1', content: 'T', subtasks: ['sub1', 'sub2'] })
    ).rejects.toThrow(
      /create_task: task [0-9a-f-]+ was created but subtask 1\/2 failed: insert boom/
    );
  });
});
