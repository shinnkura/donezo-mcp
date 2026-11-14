import { describe, it, expect, vi } from 'vitest';
import { getTaskById, lineFromRow } from '../src/task-resolver';

function supabaseReturning(data: unknown, error: unknown = null) {
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data, error }),
        })),
      })),
    })),
  } as any;
}

describe('lineFromRow', () => {
  it('maps snake_case row to Line', () => {
    const row = {
      id: 'l1',
      type: 'task',
      content: 'do it',
      status: 'in-progress',
      created_at: 1700000000000,
      parent_task_id: null,
      notebook_id: 'n1',
      assignee: 'claude',
      scheduled_date: '2026-06-25',
      notes: 'memo',
    };
    expect(lineFromRow(row)).toEqual({
      id: 'l1',
      type: 'task',
      content: 'do it',
      status: 'in-progress',
      createdAt: 1700000000000,
      parentTaskId: undefined,
      notebookId: 'n1',
      assignee: 'claude',
      scheduledDate: '2026-06-25',
      notes: 'memo',
    });
  });
});

describe('getTaskById', () => {
  it('returns Line when assignee is claude', async () => {
    const supabase = supabaseReturning({
      id: 'l1', type: 'task', content: 'ok', status: 'in-progress',
      created_at: 0, parent_task_id: null, notebook_id: 'n1',
      assignee: 'claude', scheduled_date: null, notes: null,
    });
    const line = await getTaskById(supabase, 'l1');
    expect(line.id).toBe('l1');
    expect(line.assignee).toBe('claude');
  });

  it('assignee が user のタスクも取得できる', async () => {
    const supabase = supabaseReturning({
      id: 't1', type: 'task', content: 'A', status: 'not-started',
      created_at: 1, parent_task_id: null, notebook_id: 'nb1',
      assignee: 'user', scheduled_date: null, notes: null,
    });
    const line = await getTaskById(supabase, 't1');
    expect(line.id).toBe('t1');
  });

  it('throws when task not found', async () => {
    const supabase = supabaseReturning(null, null);
    await expect(getTaskById(supabase, 'missing')).rejects.toThrow(
      /Task not found: missing/
    );
  });

  it('type が task でない行はエラー', async () => {
    const supabase = supabaseReturning({
      id: 'n1', type: 'task-note', content: 'note', status: null,
      created_at: 1, parent_task_id: 't1', notebook_id: 'nb1',
      assignee: 'claude', scheduled_date: null, notes: null,
    });
    await expect(getTaskById(supabase, 'n1')).rejects.toThrow(/not a task/i);
  });
});
