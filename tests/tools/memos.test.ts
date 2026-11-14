import { describe, it, expect, vi } from 'vitest';
import { deriveMemoTitle, handleCreateMemo } from '../../src/tools/create-memo';
import { handleListMemos } from '../../src/tools/list-memos';
import { handleGetMemo } from '../../src/tools/get-memo';
import { handleUpdateMemo } from '../../src/tools/update-memo';
import { chainMock, tableMock } from '../helpers/supabase-mock';

const memoRow = (over: Partial<any> = {}) => ({
  id: 'm1',
  title: 'タイトル',
  content: 'タイトル\n本文',
  notebook_id: 'nb1',
  created_at: '2026-09-01T00:00:00.000Z',
  updated_at: '2026-09-01T00:00:00.000Z',
  ...over,
});

describe('deriveMemoTitle', () => {
  it('本文1行目からタイトルを導出する', () => {
    expect(deriveMemoTitle('タイトル\n本文')).toBe('タイトル');
  });

  it('Markdown の行頭記号を落とす', () => {
    expect(deriveMemoTitle('## 見出し')).toBe('見出し');
    expect(deriveMemoTitle('- [ ] チェックボックス')).toBe('チェックボックス');
    expect(deriveMemoTitle('1. 番号リスト')).toBe('番号リスト');
    expect(deriveMemoTitle('> 引用')).toBe('引用');
  });

  it('空行はスキップし、最初の非空行を使う', () => {
    expect(deriveMemoTitle('\n\n本文行')).toBe('本文行');
  });

  it('全行が空なら「無題」', () => {
    expect(deriveMemoTitle('')).toBe('無題');
    expect(deriveMemoTitle('   \n  ')).toBe('無題');
  });

  it('120文字を超える場合は切り詰める', () => {
    const long = 'あ'.repeat(150);
    expect(deriveMemoTitle(long)).toHaveLength(120);
  });
});

describe('handleListMemos', () => {
  it('notebookId="none" は notebook_id IS NULL でフィルタする', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, { notebookId: 'none' });
    expect(linesQ.calls).toContainEqual(['is', ['notebook_id', null]]);
    expect(linesQ.calls.some(([m, a]: any) => m === 'eq' && a[0] === 'notebook_id')).toBe(false);
  });

  it('notebookId が具体的な文字列なら eq でフィルタする', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, { notebookId: 'nb1' });
    expect(linesQ.calls).toContainEqual(['eq', ['notebook_id', 'nb1']]);
    expect(linesQ.calls.some(([m, a]: any) => m === 'is')).toBe(false);
  });

  it('notebookId 未指定なら notebook_id フィルタを付けない', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, {});
    expect(linesQ.calls.some(([m, a]: any) => m === 'eq' && a[0] === 'notebook_id')).toBe(false);
    expect(linesQ.calls.some(([m, a]: any) => m === 'is')).toBe(false);
  });

  it('user_id で絞り込み、updated_at 降順で取得する', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, {});
    expect(linesQ.calls).toContainEqual(['eq', ['user_id', 'u1']]);
    expect(linesQ.calls).toContainEqual(['order', ['updated_at', { ascending: false }]]);
  });

  it('query は title/content の ilike or 条件になる', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, { query: 'foo' });
    expect(linesQ.calls).toContainEqual(['or', ['title.ilike.%foo%,content.ilike.%foo%']]);
  });

  it('query 内の %, _, , をエスケープする', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, { query: '50%,_x' });
    expect(linesQ.calls).toContainEqual([
      'or',
      ['title.ilike.%50\\%\\,\\_x%,content.ilike.%50\\%\\,\\_x%'],
    ]);
  });

  it('limit の既定値は50', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, {});
    expect(linesQ.calls).toContainEqual(['limit', [50]]);
  });

  it('limit を指定すればその値を使う', async () => {
    const linesQ = chainMock({ data: [], error: null });
    const supabase: any = tableMock({ memos: linesQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleListMemos({ supabase, getUserId }, { limit: 5 });
    expect(linesQ.calls).toContainEqual(['limit', [5]]);
  });

  it('memos を id/title/notebookId/updatedAt にマップして返す', async () => {
    const supabase: any = tableMock({
      memos: chainMock({ data: [memoRow()], error: null }),
    });
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleListMemos({ supabase, getUserId }, {});
    expect(result.memos).toEqual([
      { id: 'm1', title: 'タイトル', notebookId: 'nb1', updatedAt: '2026-09-01T00:00:00.000Z' },
    ]);
  });

  it('notebook_id が null の行は notebookId: null で返す', async () => {
    const supabase: any = tableMock({
      memos: chainMock({ data: [memoRow({ notebook_id: null })], error: null }),
    });
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleListMemos({ supabase, getUserId }, {});
    expect(result.memos[0].notebookId).toBeNull();
  });
});

describe('handleGetMemo', () => {
  it('id で1件取得し、mapMemo と同じ形で返す', async () => {
    const memosQ = chainMock({ data: memoRow(), error: null });
    const supabase: any = tableMock({ memos: memosQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleGetMemo({ supabase, getUserId }, { memoId: 'm1' });
    expect(memosQ.calls).toContainEqual(['eq', ['id', 'm1']]);
    expect(result).toEqual({
      id: 'm1',
      title: 'タイトル',
      content: 'タイトル\n本文',
      notebookId: 'nb1',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    });
  });
});

describe('handleCreateMemo', () => {
  // Memos は WS 単位で表示が絞られるため、create_memo は workspace_id を解決して insert する:
  // notebookId があればそのノートブックの WS、なければ所有者の個人 WS
  const personalWsQ = () => chainMock({ data: [{ id: 'ws-p' }], error: null });

  it('content 1行目を title として insert する(WS は個人 WS に解決)', async () => {
    const insertQ = chainMock({ data: memoRow({ title: '新規メモ', content: '新規メモ\n本文' }), error: null });
    const supabase: any = tableMock({ memos: insertQ, workspaces: personalWsQ() });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleCreateMemo({ supabase, getUserId }, { content: '新規メモ\n本文' });
    expect(insertQ.insert.mock.calls[0][0]).toEqual({
      user_id: 'u1',
      workspace_id: 'ws-p',
      content: '新規メモ\n本文',
      title: '新規メモ',
    });
  });

  it('notebookId を指定すれば notebook_id とそのノートブックの workspace_id を insert に含める', async () => {
    const insertQ = chainMock({ data: memoRow(), error: null });
    const notebooksQ = chainMock({ data: { workspace_id: 'ws-team' }, error: null });
    const supabase: any = tableMock({ memos: insertQ, notebooks: notebooksQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleCreateMemo({ supabase, getUserId }, { content: '本文', notebookId: 'nb1' });
    expect(notebooksQ.calls).toContainEqual(['eq', ['id', 'nb1']]);
    expect(insertQ.insert.mock.calls[0][0]).toMatchObject({
      notebook_id: 'nb1',
      workspace_id: 'ws-team',
    });
  });

  it('notebookId の WS が引けなければ個人 WS にフォールバックする', async () => {
    const insertQ = chainMock({ data: memoRow(), error: null });
    const notebooksQ = chainMock({ data: null, error: null });
    const supabase: any = tableMock({ memos: insertQ, notebooks: notebooksQ, workspaces: personalWsQ() });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleCreateMemo({ supabase, getUserId }, { content: '本文', notebookId: 'nb-gone' });
    expect(insertQ.insert.mock.calls[0][0]).toMatchObject({ workspace_id: 'ws-p' });
  });

  it('個人 WS も無ければ workspace_id を insert に含めない(NULL は個人 WS 表示扱い)', async () => {
    const insertQ = chainMock({ data: memoRow({ notebook_id: null }), error: null });
    const supabase: any = tableMock({ memos: insertQ, workspaces: chainMock({ data: [], error: null }) });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleCreateMemo({ supabase, getUserId }, { content: '本文' });
    expect(insertQ.insert.mock.calls[0][0]).not.toHaveProperty('notebook_id');
    expect(insertQ.insert.mock.calls[0][0]).not.toHaveProperty('workspace_id');
  });

  it('作成したメモを返す', async () => {
    const insertQ = chainMock({ data: memoRow(), error: null });
    const supabase: any = tableMock({ memos: insertQ, workspaces: personalWsQ() });
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleCreateMemo({ supabase, getUserId }, { content: 'タイトル\n本文' });
    expect(result).toEqual({
      id: 'm1',
      title: 'タイトル',
      content: 'タイトル\n本文',
      notebookId: 'nb1',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    });
  });
});

describe('handleUpdateMemo', () => {
  it('content 指定時は title を再導出し update に含める', async () => {
    const updateQ = chainMock({ data: memoRow({ title: '新タイトル', content: '新タイトル\n本文' }), error: null });
    const supabase: any = tableMock({ memos: updateQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleUpdateMemo({ supabase, getUserId }, { memoId: 'm1', content: '新タイトル\n本文' });
    const payload = updateQ.update.mock.calls[0][0];
    expect(payload.content).toBe('新タイトル\n本文');
    expect(payload.title).toBe('新タイトル');
    expect(typeof payload.updated_at).toBe('string');
  });

  it('notebookId 未指定(undefined)なら notebook_id を変更しない', async () => {
    const updateQ = chainMock({ data: memoRow(), error: null });
    const supabase: any = tableMock({ memos: updateQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleUpdateMemo({ supabase, getUserId }, { memoId: 'm1', content: '本文' });
    expect(updateQ.update.mock.calls[0][0]).not.toHaveProperty('notebook_id');
  });

  it('notebookId: null で notebook_id を解除する', async () => {
    const updateQ = chainMock({ data: memoRow({ notebook_id: null }), error: null });
    const supabase: any = tableMock({ memos: updateQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleUpdateMemo({ supabase, getUserId }, { memoId: 'm1', notebookId: null });
    expect(updateQ.update.mock.calls[0][0]).toMatchObject({ notebook_id: null });
  });

  it('notebookId: 文字列で notebook_id を付け替える', async () => {
    const updateQ = chainMock({ data: memoRow({ notebook_id: 'nb2' }), error: null });
    const supabase: any = tableMock({ memos: updateQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleUpdateMemo({ supabase, getUserId }, { memoId: 'm1', notebookId: 'nb2' });
    expect(updateQ.update.mock.calls[0][0]).toMatchObject({ notebook_id: 'nb2' });
  });

  it('updated_at は常にセットする', async () => {
    const updateQ = chainMock({ data: memoRow(), error: null });
    const supabase: any = tableMock({ memos: updateQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    await handleUpdateMemo({ supabase, getUserId }, { memoId: 'm1', notebookId: 'nb2' });
    expect(typeof updateQ.update.mock.calls[0][0].updated_at).toBe('string');
  });

  it('更新後のメモを返す', async () => {
    const updateQ = chainMock({ data: memoRow({ title: '新', content: '新' }), error: null });
    const supabase: any = tableMock({ memos: updateQ });
    const getUserId = vi.fn().mockResolvedValue('u1');
    const result = await handleUpdateMemo({ supabase, getUserId }, { memoId: 'm1', content: '新' });
    expect(result).toEqual({
      id: 'm1',
      title: '新',
      content: '新',
      notebookId: 'nb1',
      createdAt: '2026-09-01T00:00:00.000Z',
      updatedAt: '2026-09-01T00:00:00.000Z',
    });
  });
});
