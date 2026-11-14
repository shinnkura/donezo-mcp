import { describe, it, expect, vi } from 'vitest';
import { handleCreateNotebook } from '../../src/tools/create-notebook';
import { chainMock, tableMock } from '../helpers/supabase-mock';

describe('handleCreateNotebook', () => {
  it('パーソナルワークスペースにノートブックを作成する', async () => {
    const notebooksQ = chainMock({ data: { id: 'ignored' }, error: null });
    const supabase: any = tableMock({ notebooks: notebooksQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleCreateNotebook({ supabase, getUserId }, { name: 'New NB' });
    expect(typeof result.notebookId).toBe('string');
    const inserted = notebooksQ.insert.mock.calls[0][0];
    expect(inserted.name).toBe('New NB');
    expect(inserted.user_id).toBe('u1');
    expect(inserted.workspace_id).toBe('personal-u1');
    expect(inserted.is_completed).toBe(false);
    expect(typeof inserted.created_at).toBe('number');
  });

  it('userId 取得に失敗したらエラー', async () => {
    const supabase: any = {};
    const getUserId = vi.fn().mockRejectedValue(new Error('cannot determine user id from token'));
    await expect(
      handleCreateNotebook({ supabase, getUserId }, { name: 'x' })
    ).rejects.toThrow(/cannot determine user id/i);
  });
});
