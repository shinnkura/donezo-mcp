import { describe, it, expect, vi } from 'vitest';
import { handleUpdateTaskStatus } from '../../src/tools/update-task-status';

describe('handleUpdateTaskStatus', () => {
  function makeSupabase(opts: { assignee?: 'user' | 'claude' | null } = {}) {
    const assignee = opts.assignee ?? 'claude';
    let callIndex = 0;
    const updateMock = vi.fn(() => ({
      eq: vi.fn().mockResolvedValue({ error: null }),
    }));
    const historyInsertMock = vi.fn().mockResolvedValue({ error: null });
    const activityInsertMock = vi.fn().mockResolvedValue({ error: null });

    return {
      from: vi.fn((table: string) => {
        callIndex++;
        // 1: lines select for task resolution
        // 2: lines update (status)
        // 3: task_status_history insert
        // 4: claude_activity_log insert
        if (table === 'lines' && callIndex === 1) {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'task1', type: 'task', content: 'x',
                    status: 'in-progress', created_at: 0,
                    parent_task_id: null, notebook_id: 'n',
                    assignee, scheduled_date: null, notes: null,
                  },
                  error: null,
                }),
              })),
            })),
          };
        }
        if (table === 'lines' && callIndex === 2) {
          return { update: updateMock };
        }
        if (table === 'task_status_history') {
          return { insert: historyInsertMock };
        }
        if (table === 'claude_activity_log') {
          return { insert: activityInsertMock };
        }
        throw new Error(`unexpected from(${table}) call #${callIndex}`);
      }),
      _updateMock: updateMock,
      _historyInsertMock: historyInsertMock,
      _activityInsertMock: activityInsertMock,
    };
  }

  it('updates lines.status, inserts task_status_history, and records activity_log', async () => {
    const supabase: any = makeSupabase();
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleUpdateTaskStatus(
      { supabase, getUserId },
      { taskId: 'task1', status: 'review' }
    );
    expect(result).toEqual({ ok: true });
    expect(supabase._updateMock).toHaveBeenCalledWith({ status: 'review' });
    expect(supabase._historyInsertMock).toHaveBeenCalledTimes(1);
    expect(supabase._activityInsertMock).toHaveBeenCalledTimes(1);
    const activityRow = supabase._activityInsertMock.mock.calls[0][0];
    expect(activityRow.tool).toBe('update_task_status');
    expect(activityRow.summary).toBe('Status changed: in-progress → review');
    expect(activityRow.metadata).toEqual({ from: 'in-progress', to: 'review' });
  });

  it('updates status even when task is assigned to user', async () => {
    const supabase: any = makeSupabase({ assignee: 'user' });
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleUpdateTaskStatus(
      { supabase, getUserId },
      { taskId: 'task1', status: 'completed' }
    );
    expect(result).toEqual({ ok: true });
  });
});
