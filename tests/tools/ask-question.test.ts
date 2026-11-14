import { describe, it, expect, vi } from 'vitest';
import { handleAskQuestion } from '../../src/tools/ask-question';

describe('handleAskQuestion', () => {
  it('inserts question task-note + updates status to review + logs activity', async () => {
    // call sequence for from():
    //  1. lines select (task resolution via getTaskById)
    //  2. lines select max line_order
    //  3. lines insert (the question task-note)
    //  4. lines update (status=review)
    //  5. claude_activity_log insert (via logActivity)
    let callIndex = 0;
    const supabase: any = {
      from: vi.fn(() => {
        callIndex++;
        if (callIndex === 1) {
          // assignee guard
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 't1', type: 'task', content: 'x',
                    status: 'in-progress', created_at: 0,
                    parent_task_id: null, notebook_id: 'nb1',
                    assignee: 'claude', scheduled_date: null, notes: null,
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
                    data: [{ line_order: 7 }],
                    error: null,
                  }),
                })),
              })),
            })),
          };
        }
        if (callIndex === 3) {
          // insert question
          return {
            insert: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: { id: 'q1' },
                  error: null,
                }),
              })),
            })),
          };
        }
        if (callIndex === 4) {
          // update status
          return {
            update: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({ error: null }),
            })),
          };
        }
        if (callIndex === 5) {
          // activity_log insert
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        throw new Error(`unexpected from() call #${callIndex}`);
      }),
    };

    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleAskQuestion(
      { supabase, getUserId },
      { taskId: 't1', question: 'should I use TypeScript?' }
    );

    expect(result).toEqual({ ok: true, commentId: 'q1' });
    expect(callIndex).toBe(5);
  });

  it('throws when line is not a task', async () => {
    const supabase: any = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 't1', type: 'task-note', content: 'x',
                status: null, created_at: 0,
                parent_task_id: 'p1', notebook_id: 'nb1',
                assignee: 'user', scheduled_date: null, notes: null,
              },
              error: null,
            }),
          })),
        })),
      })),
    };

    const getUserId = vi.fn().mockResolvedValue('u1');
    await expect(
      handleAskQuestion({ supabase, getUserId }, { taskId: 't1', question: 'x' })
    ).rejects.toThrow(/not a task/i);
  });
});
