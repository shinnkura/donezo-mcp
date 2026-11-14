import { describe, it, expect, vi } from 'vitest';
import { handleGetTask } from '../../src/tools/get-task';
import { chainMock, tableMock } from '../helpers/supabase-mock';

describe('handleGetTask', () => {
  it('returns task detail with subtasks and notebook', async () => {
    const taskLine = {
      id: 'task1', type: 'task', content: 'main task',
      status: 'in-progress', created_at: 100, parent_task_id: null,
      notebook_id: 'nb1', assignee: 'claude',
      scheduled_date: '2026-06-25', notes: 'memo', tags: null,
    };
    const subtaskRows = [
      {
        id: 'sub1', type: 'task-note', content: 'step 1',
        status: 'not-started', created_at: 200, parent_task_id: 'task1',
        notebook_id: 'nb1', assignee: 'claude',
        scheduled_date: null, notes: null, tags: null,
      },
    ];
    const notebookRow = { id: 'nb1', name: 'Inbox' };

    const supabase: any = tableMock({
      lines: (() => {
        let call = 0;
        return {
          select: vi.fn(() => {
            call++;
            return call === 1
              ? chainMock({ data: taskLine, error: null })
              : chainMock({ data: subtaskRows, error: null });
          }),
        };
      })(),
      notebooks: chainMock({ data: notebookRow, error: null }),
    });

    const result = await handleGetTask({ supabase }, { taskId: 'task1' });
    expect(result.id).toBe('task1');
    expect(result.content).toBe('main task');
    expect(result.status).toBe('in-progress');
    expect(result.scheduledDate).toBe('2026-06-25');
    expect(result.notes).toBe('memo');
    expect(result.tags).toEqual([]);
    expect(result.subtasks).toEqual([
      { id: 'sub1', content: 'step 1', status: 'not-started', assignee: 'claude', createdAt: 200 },
    ]);
    expect(result.comments).toEqual([]);
    expect(result.notebook).toEqual({ id: 'nb1', name: 'Inbox' });
  });

  it('returns task detail even when assignee is user', async () => {
    const taskLine = {
      id: 'task1', type: 'task', content: 'x',
      status: 'not-started', created_at: 0, parent_task_id: null,
      notebook_id: 'nb1', assignee: 'user',
      scheduled_date: null, notes: null, tags: null,
    };
    const notebookRow = { id: 'nb1', name: 'Inbox' };
    const supabase: any = tableMock({
      lines: (() => {
        let call = 0;
        return {
          select: vi.fn(() => {
            call++;
            return call === 1
              ? chainMock({ data: taskLine, error: null })
              : chainMock({ data: [], error: null });
          }),
        };
      })(),
      notebooks: chainMock({ data: notebookRow, error: null }),
    });
    const result = await handleGetTask({ supabase }, { taskId: 'task1' });
    expect(result.id).toBe('task1');
  });

  it('throws when notebook row is not found', async () => {
    const taskLine = {
      id: 'task1', type: 'task', content: 'main task',
      status: 'in-progress', created_at: 100, parent_task_id: null,
      notebook_id: 'nb1', assignee: 'claude',
      scheduled_date: null, notes: null, tags: null,
    };

    const supabase: any = tableMock({
      lines: (() => {
        let call = 0;
        return {
          select: vi.fn(() => {
            call++;
            return call === 1
              ? chainMock({ data: taskLine, error: null })
              : chainMock({ data: [], error: null });
          }),
        };
      })(),
      notebooks: chainMock({ data: null, error: null }),
    });

    await expect(handleGetTask({ supabase }, { taskId: 'task1' }))
      .rejects.toThrow(/Notebook not found for task/);
  });

  it('タグ名と子行の assignee/createdAt を返す', async () => {
    const taskRowWithTags = {
      id: 't1', type: 'task', content: 'main task',
      status: 'in-progress', created_at: 100, parent_task_id: null,
      notebook_id: 'nb1', assignee: 'claude',
      scheduled_date: null, notes: null, tags: ['tag-a'],
    };
    const noteRow = {
      id: 'n1', type: 'task-note', content: 'メモ',
      status: null, created_at: 200, parent_task_id: 't1',
      notebook_id: 'nb1', assignee: 'claude',
      scheduled_date: null, notes: null, tags: null,
    };

    const supabase: any = tableMock({
      lines: (() => {
        let call = 0;
        return {
          select: vi.fn(() => {
            call++;
            return call === 1
              ? chainMock({ data: taskRowWithTags, error: null }) // getTaskById 用
              : chainMock({ data: [noteRow], error: null });      // 子行用
          }),
        };
      })(),
      tags: chainMock({ data: [{ id: 'tag-a', name: 'urgent' }], error: null }),
      notebooks: chainMock({ data: { id: 'nb1', name: 'Inbox' }, error: null }),
    });
    const result = await handleGetTask({ supabase }, { taskId: 't1' });
    expect(result.tags).toEqual(['urgent']);
    // status を持たない子行はサブタスクではなくコメントとして返る
    expect(result.subtasks).toEqual([]);
    expect(result.comments[0]).toEqual({
      id: 'n1', body: 'メモ', author: 'claude', isQuestion: false, createdAt: 200,
    });
  });

  it('子行を status の有無でサブタスクとコメントに分け、質問を isQuestion で示す', async () => {
    const taskRow = {
      id: 't1', type: 'task', content: 'main task',
      status: 'in-progress', created_at: 100, parent_task_id: null,
      notebook_id: 'nb1', assignee: 'user',
      scheduled_date: null, notes: null, tags: null,
    };
    const childRows = [
      // サブタスク (status あり)
      {
        id: 'sub1', type: 'task-note', content: 'step 1',
        status: 'completed', created_at: 200, parent_task_id: 't1',
        notebook_id: 'nb1', assignee: 'user',
        scheduled_date: null, notes: null, tags: null,
      },
      // ask_question が入れた質問 (status なし / ❓ プレフィクス)
      {
        id: 'q1', type: 'task-note', content: '❓ 認証方式はどちらにしますか?',
        status: null, created_at: 300, parent_task_id: 't1',
        notebook_id: 'nb1', assignee: 'claude',
        scheduled_date: null, notes: null, tags: null,
      },
      // ユーザーの回答コメント
      {
        id: 'a1', type: 'task-note', content: 'OAuth でお願いします',
        status: null, created_at: 400, parent_task_id: 't1',
        notebook_id: 'nb1', assignee: 'user',
        scheduled_date: null, notes: null, tags: null,
      },
    ];

    const supabase: any = tableMock({
      lines: (() => {
        let call = 0;
        return {
          select: vi.fn(() => {
            call++;
            return call === 1
              ? chainMock({ data: taskRow, error: null })
              : chainMock({ data: childRows, error: null });
          }),
        };
      })(),
      notebooks: chainMock({ data: { id: 'nb1', name: 'Inbox' }, error: null }),
    });

    const result = await handleGetTask({ supabase }, { taskId: 't1' });

    expect(result.subtasks).toEqual([
      { id: 'sub1', content: 'step 1', status: 'completed', assignee: 'user', createdAt: 200 },
    ]);
    // コメントは時系列のまま (質問 → 回答)
    expect(result.comments).toEqual([
      { id: 'q1', body: '❓ 認証方式はどちらにしますか?', author: 'claude', isQuestion: true, createdAt: 300 },
      { id: 'a1', body: 'OAuth でお願いします', author: 'user', isQuestion: false, createdAt: 400 },
    ]);
  });

  it('ユーザーが ❓ で始まるコメントを書いても質問扱いにしない', async () => {
    const taskRow = {
      id: 't1', type: 'task', content: 'main task',
      status: 'in-progress', created_at: 100, parent_task_id: null,
      notebook_id: 'nb1', assignee: 'user',
      scheduled_date: null, notes: null, tags: null,
    };
    const childRows = [
      {
        id: 'c1', type: 'task-note', content: '❓ これどうなってる?',
        status: null, created_at: 200, parent_task_id: 't1',
        notebook_id: 'nb1', assignee: 'user',
        scheduled_date: null, notes: null, tags: null,
      },
    ];

    const supabase: any = tableMock({
      lines: (() => {
        let call = 0;
        return {
          select: vi.fn(() => {
            call++;
            return call === 1
              ? chainMock({ data: taskRow, error: null })
              : chainMock({ data: childRows, error: null });
          }),
        };
      })(),
      notebooks: chainMock({ data: { id: 'nb1', name: 'Inbox' }, error: null }),
    });

    const result = await handleGetTask({ supabase }, { taskId: 't1' });
    expect(result.comments[0].isQuestion).toBe(false);
  });
});
