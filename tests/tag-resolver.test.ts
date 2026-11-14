import { describe, it, expect } from 'vitest';
import { resolveTagIds } from '../src/tag-resolver';
import { chainMock, tableMock } from './helpers/supabase-mock';

describe('resolveTagIds', () => {
  it('既存タグは id を返し、無いタグは workspace_id 付きで作成する', async () => {
    let call = 0;
    const selectQ = chainMock({ data: { id: 'tag-a' }, error: null });   // "urgent" は既存
    const missQ = chainMock({ data: null, error: null });                 // "new" は無い
    const insertQ = chainMock({ data: { id: 'tag-new' }, error: null });
    const supabase: any = tableMock({
      tags: {
        select: (...args: any[]) => {
          call++;
          return call === 1 ? selectQ.select(...args) : missQ.select(...args);
        },
        insert: insertQ.insert,
      },
    });
    const ids = await resolveTagIds(supabase, 'personal-u1', 'u1', ['urgent', 'new']);
    expect(ids).toEqual(['tag-a', 'tag-new']);
    const inserted = insertQ.insert.mock.calls[0][0];
    expect(inserted).toMatchObject({ name: 'new', user_id: 'u1', workspace_id: 'personal-u1' });
    expect(typeof inserted.color).toBe('string');
  });

  it('空配列なら何もしない', async () => {
    const supabase: any = tableMock({});
    expect(await resolveTagIds(supabase, 'ws', 'u1', [])).toEqual([]);
  });

  it('workspaceId が無いと /workspace/i エラーで拒否する', async () => {
    const supabase: any = tableMock({});
    await expect(resolveTagIds(supabase, '', 'u1', ['test'])).rejects.toThrow(/workspace/i);
  });
});
