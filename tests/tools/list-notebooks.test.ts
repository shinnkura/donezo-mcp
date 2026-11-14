import { describe, it, expect } from 'vitest';
import { handleListNotebooks } from '../../src/tools/list-notebooks';
import { chainMock, tableMock } from '../helpers/supabase-mock';

describe('handleListNotebooks', () => {
  it('ノートブック一覧と未完了タスク数を返す', async () => {
    const supabase: any = tableMock({
      notebooks: chainMock({
        data: [
          { id: 'nb1', name: 'Inbox', is_completed: false },
          { id: 'nb2', name: 'Done', is_completed: true },
        ],
        error: null,
      }),
      lines: chainMock({
        data: [{ notebook_id: 'nb1' }, { notebook_id: 'nb1' }],
        error: null,
      }),
    });
    const result = await handleListNotebooks({ supabase });
    expect(result.notebooks).toEqual([
      { id: 'nb1', name: 'Inbox', isCompleted: false, incompleteTaskCount: 2 },
      { id: 'nb2', name: 'Done', isCompleted: true, incompleteTaskCount: 0 },
    ]);
  });
});
