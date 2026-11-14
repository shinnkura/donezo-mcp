import { describe, it, expect, vi } from 'vitest';
import { handleUpdateTask } from '../../src/tools/update-task';
import { chainMock, tableMock } from '../helpers/supabase-mock';

const taskRow = {
  id: 't1', type: 'task', content: '旧', status: 'not-started',
  created_at: 1, parent_task_id: null, notebook_id: 'nb1',
  assignee: 'user', scheduled_date: '2026-08-01', notes: '旧notes', tags: [],
};

function makeSupabase() {
  const updateQ = chainMock({ data: null, error: null });
  const supabase: any = tableMock({
    lines: {
      select: (...a: any[]) => chainMock({ data: taskRow, error: null }).select(...a),
      update: updateQ.update,
    },
    notebooks: chainMock({ data: { id: 'nb1', workspace_id: 'personal-u1' }, error: null }),
    tags: chainMock({ data: { id: 'tag-x' }, error: null }),
    claude_activity_log: chainMock({ data: null, error: null }),
  });
  const getUserId = vi.fn().mockResolvedValue('u1');
  return { supabase, updateQ, getUserId };
}

describe('handleUpdateTask', () => {
  it('渡したフィールドだけ update する', async () => {
    const { supabase, updateQ, getUserId } = makeSupabase();
    const result = await handleUpdateTask({ supabase, getUserId }, { taskId: 't1', content: '新' });
    expect(result.updatedFields).toEqual(['content']);
    expect(updateQ.update.mock.calls[0][0]).toEqual({ content: '新' });
  });

  it('scheduledDate: null で予定日を解除する', async () => {
    const { supabase, updateQ, getUserId } = makeSupabase();
    await handleUpdateTask({ supabase, getUserId }, { taskId: 't1', scheduledDate: null });
    expect(updateQ.update.mock.calls[0][0]).toEqual({ scheduled_date: null });
  });

  it('tags はタグ名を id に解決して全置換する', async () => {
    const { supabase, updateQ, getUserId } = makeSupabase();
    await handleUpdateTask({ supabase, getUserId }, { taskId: 't1', tags: ['x'] });
    expect(updateQ.update.mock.calls[0][0]).toEqual({ tags: ['tag-x'] });
  });

  it('更新フィールドが 1 つも無ければエラー', async () => {
    const { supabase, getUserId } = makeSupabase();
    await expect(handleUpdateTask({ supabase, getUserId }, { taskId: 't1' })).rejects.toThrow(/no fields/i);
  });
});
