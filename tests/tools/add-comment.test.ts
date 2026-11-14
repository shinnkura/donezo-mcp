import { describe, it, expect, vi } from 'vitest';
import { handleAddComment } from '../../src/tools/add-comment';

describe('handleAddComment', () => {
  function makeSupabase(opts: {
    assignee?: 'user' | 'claude' | null;
    initialStatus?: 'not-started' | 'in-progress' | 'review' | 'completed';
    maxLineOrder?: number | null;
    insertedId?: string;
    activityShouldFail?: boolean;
  } = {}) {
    const assignee = opts.assignee ?? 'claude';
    const initialStatus = opts.initialStatus ?? 'in-progress';
    const maxLineOrder = opts.maxLineOrder ?? 5;
    const insertedId = opts.insertedId ?? 'new-comment-id';

    let callIndex = 0;
    const updateMock = vi.fn(() => ({
      eq: vi.fn().mockResolvedValue({ error: null }),
    }));

    return {
      from: vi.fn((table?: string) => {
        callIndex++;
        if (callIndex === 1) {
          // task resolution
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'task1', type: 'task', content: 'x',
                    status: initialStatus, created_at: 0,
                    parent_task_id: null, notebook_id: 'nb1',
                    assignee, scheduled_date: null, notes: null,
                  },
                  error: null,
                }),
              })),
            })),
          };
        }
        if (callIndex === 2) {
          // max line_order
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({
                    data: maxLineOrder == null ? [] : [{ line_order: maxLineOrder }],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (callIndex === 3) {
          // task-note insert
          return {
            insert: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: { id: insertedId },
                  error: null,
                }),
              })),
            })),
          };
        }
        if (callIndex === 4) {
          // activity_log insert for the comment itself
          return {
            insert: vi.fn().mockResolvedValue({
              error: opts.activityShouldFail ? { message: 'log boom' } : null,
            }),
          };
        }
        throw new Error(`unexpected from() call #${callIndex} (table=${table ?? '?'})`);
      }),
      _getCallIndex: () => callIndex,
      _updateMock: updateMock,
    };
  }

  const getUserId = vi.fn().mockResolvedValue('u1');

  it('コメントを追加してもタスクの status は変更しない', async () => {
    const supabase: any = makeSupabase({ initialStatus: 'in-progress' });
    const result = await handleAddComment(
      { supabase, getUserId },
      { taskId: 'task1', body: 'progress update' }
    );
    expect(result.ok).toBe(true);
    expect(result.commentId).toBe('new-comment-id');
    // 1: guard, 2: max, 3: insert, 4: activity_log (comment) — status 更新系の呼び出しは発生しない
    expect(supabase._getCallIndex()).toBe(4);
    expect(supabase._updateMock).not.toHaveBeenCalled();
  });

  it('not-started のタスクにコメントしても status は変更しない', async () => {
    const supabase: any = makeSupabase({ initialStatus: 'not-started' });
    await handleAddComment({ supabase, getUserId }, { taskId: 'task1', body: 'starting' });
    expect(supabase._updateMock).not.toHaveBeenCalled();
  });

  it('review のタスクにコメントしても status は変更しない', async () => {
    const supabase: any = makeSupabase({ initialStatus: 'review' });
    const result = await handleAddComment(
      { supabase, getUserId },
      { taskId: 'task1', body: 'follow-up while waiting' }
    );
    expect(result.commentId).toBe('new-comment-id');
    expect(supabase._getCallIndex()).toBe(4);
    expect(supabase._updateMock).not.toHaveBeenCalled();
  });

  it('completed のタスクにコメントしても status は変更しない', async () => {
    const supabase: any = makeSupabase({ initialStatus: 'completed' });
    await handleAddComment({ supabase, getUserId }, { taskId: 'task1', body: 'postmortem' });
    expect(supabase._updateMock).not.toHaveBeenCalled();
  });

  it('uses line_order=1 when no siblings', async () => {
    const supabase: any = makeSupabase({ maxLineOrder: null });
    const result = await handleAddComment(
      { supabase, getUserId },
      { taskId: 'task1', body: 'first comment' }
    );
    expect(result.commentId).toBe('new-comment-id');
  });

  it('does not throw when activity_log insert fails (best-effort)', async () => {
    const supabase: any = makeSupabase({ activityShouldFail: true });
    await expect(
      handleAddComment({ supabase, getUserId }, { taskId: 'task1', body: 'x' })
    ).resolves.toEqual({ ok: true, commentId: 'new-comment-id' });
  });

  it('inserts comment even when task is assigned to user', async () => {
    const supabase: any = makeSupabase({ assignee: 'user' });
    const result = await handleAddComment(
      { supabase, getUserId },
      { taskId: 'task1', body: 'x' }
    );
    expect(result).toEqual({ ok: true, commentId: 'new-comment-id' });
  });
});
