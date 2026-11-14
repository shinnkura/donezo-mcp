import { describe, it, expect } from 'vitest';
import { handleListTasks } from '../../src/tools/list-tasks';
import { chainMock, tableMock } from '../helpers/supabase-mock';

const taskRow = (over: Partial<any> = {}) => ({
  id: 't1', type: 'task', content: 'A', status: 'not-started',
  notebook_id: 'nb1', assignee: 'user', created_at: 100,
  scheduled_date: null, parent_task_id: null, notes: null, tags: [],
  line_order: 1, sort_order: null, ...over,
});

describe('handleListTasks', () => {
  it('フィルタなし: 未完了タスクを返す (assignee 条件を付けない)', async () => {
    const linesQ = chainMock({ data: [taskRow()], error: null });
    const supabase: any = tableMock({
      lines: linesQ,
      notebooks: chainMock({ data: [{ id: 'nb1', name: 'Inbox' }], error: null }),
    });
    const result = await handleListTasks({ supabase }, {});
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].notebookName).toBe('Inbox');
    expect(linesQ.calls).toContainEqual(['eq', ['type', 'task']]);
    expect(linesQ.calls).toContainEqual(['neq', ['status', 'completed']]);
    expect(linesQ.calls.some(([m, a]: any) => m === 'eq' && a[0] === 'assignee')).toBe(false);
  });

  it('notebookId / status / 予定日範囲 / query が SQL フィルタに乗る', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ lines: linesQ });
    await handleListTasks({ supabase }, {
      notebookId: 'nb1', status: 'completed',
      scheduledFrom: '2026-08-01', scheduledTo: '2026-08-31', query: 'foo',
    });
    expect(linesQ.calls).toContainEqual(['eq', ['notebook_id', 'nb1']]);
    expect(linesQ.calls).toContainEqual(['eq', ['status', 'completed']]);
    // status 明示時は neq を付けない
    expect(linesQ.calls.some(([m]: any) => m === 'neq')).toBe(false);
    expect(linesQ.calls).toContainEqual(['gte', ['scheduled_date', '2026-08-01']]);
    expect(linesQ.calls).toContainEqual(['lte', ['scheduled_date', '2026-08-31']]);
    expect(linesQ.calls).toContainEqual(['ilike', ['content', '%foo%']]);
  });

  it('tag フィルタ: タグ名を id に解決し、JS 側で絞り込む', async () => {
    const supabase: any = tableMock({
      lines: chainMock({
        data: [taskRow({ id: 't1', tags: ['tag-a'] }), taskRow({ id: 't2', tags: [] })],
        error: null,
      }),
      tags: chainMock({ data: [{ id: 'tag-a' }], error: null }),
      notebooks: chainMock({ data: [{ id: 'nb1', name: 'Inbox' }], error: null }),
    });
    const result = await handleListTasks({ supabase }, { tag: 'urgent' });
    expect(result.tasks.map((t: any) => t.id)).toEqual(['t1']);
  });

  it('存在しないタグ名なら空を返す', async () => {
    const supabase: any = tableMock({ tags: chainMock({ data: [], error: null }) });
    const result = await handleListTasks({ supabase }, { tag: 'nope' });
    expect(result.tasks).toEqual([]);
  });

  it('notebookId 指定時は line_order 昇順 (ノートブック画面の並び順) で取得する', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ lines: linesQ });
    await handleListTasks({ supabase }, { notebookId: 'nb1' });
    expect(linesQ.calls).toContainEqual(['order', ['line_order', { ascending: true }]]);
    expect(linesQ.calls.some(([m, a]: any) => m === 'order' && a[0] === 'created_at')).toBe(false);
  });

  it('notebookId 未指定なら従来どおり created_at の新しい順', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ lines: linesQ });
    await handleListTasks({ supabase }, {});
    expect(linesQ.calls).toContainEqual(['order', ['created_at', { ascending: false }]]);
    expect(linesQ.calls.some(([m, a]: any) => m === 'order' && a[0] === 'line_order')).toBe(false);
  });

  it('lineOrder / sortOrder を返す (未設定は undefined)', async () => {
    const supabase: any = tableMock({
      lines: chainMock({
        data: [
          taskRow({ id: 't1', line_order: 3, sort_order: 2 }),
          taskRow({ id: 't2', line_order: 5, sort_order: null }),
        ],
        error: null,
      }),
      notebooks: chainMock({ data: [{ id: 'nb1', name: 'Inbox' }], error: null }),
    });
    const result = await handleListTasks({ supabase }, { notebookId: 'nb1' });
    expect(result.tasks[0].lineOrder).toBe(3);
    expect(result.tasks[0].sortOrder).toBe(2);
    expect(result.tasks[1].lineOrder).toBe(5);
    expect(result.tasks[1].sortOrder).toBeUndefined();
  });
});
