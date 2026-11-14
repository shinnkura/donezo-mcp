import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logActivity, truncate } from '../src/activity-logger';

describe('truncate', () => {
  it('returns string as-is if shorter than max', () => {
    expect(truncate('hello', 40)).toBe('hello');
  });

  it('truncates with ellipsis when longer than max', () => {
    const result = truncate('a'.repeat(50), 10);
    expect(result.length).toBe(10);
    expect(result.endsWith('…')).toBe(true);
  });

  it('defaults max to 40', () => {
    const result = truncate('a'.repeat(50));
    expect(result.length).toBe(40);
  });
});

describe('logActivity', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('inserts a row with the given userId', async () => {
    const insertMock = vi.fn(() => Promise.resolve({ error: null }));
    const supabase: any = {
      from: vi.fn(() => ({ insert: insertMock })),
    };

    await logActivity(supabase, {
      taskId: 't1',
      tool: 'add_comment',
      summary: 'Added comment: hello',
      userId: 'u1',
      metadata: { foo: 'bar' },
    });

    expect(supabase.from).toHaveBeenCalledWith('claude_activity_log');
    expect(insertMock).toHaveBeenCalledTimes(1);
    const row = insertMock.mock.calls[0][0];
    expect(row.task_id).toBe('t1');
    expect(row.user_id).toBe('u1');
    expect(row.tool).toBe('add_comment');
    expect(row.summary).toBe('Added comment: hello');
    expect(row.metadata).toEqual({ foo: 'bar' });
    expect(typeof row.created_at).toBe('number');
    expect(typeof row.id).toBe('string');
  });

  it('does not throw if insert fails (best-effort)', async () => {
    const supabase: any = {
      from: vi.fn(() => ({
        insert: vi.fn().mockResolvedValue({ error: { message: 'boom' } }),
      })),
    };

    await expect(
      logActivity(supabase, { taskId: 't1', tool: 'x', summary: 'y', userId: 'u1' })
    ).resolves.toBeUndefined();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('activity log insert failed: boom')
    );
  });
});
