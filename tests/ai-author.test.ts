import { describe, it, expect, vi } from 'vitest';
import { resolveAiAuthorName, buildAuthorMetadata } from '../src/ai-author';
import { handleAddComment } from '../src/tools/add-comment';
import { handleAskQuestion } from '../src/tools/ask-question';

describe('resolveAiAuthorName', () => {
  it.each([
    ['claude-code', 'Claude'],
    ['claude-ai', 'Claude'],
    ['Anthropic/ClaudeAI', 'Claude'],
    ['codex-mcp-client', 'Codex'],
    ['OpenAI Codex', 'Codex'],
    ['openai-mcp', 'ChatGPT'],
    ['ChatGPT', 'ChatGPT'],
    ['gemini-cli-mcp-client', 'Gemini'],
    ['cursor-vscode', 'Cursor'],
    ['Visual Studio Code', 'GitHub Copilot'],
    ['windsurf-client', 'Windsurf'],
  ])('%s → %s', (clientName, expected) => {
    expect(resolveAiAuthorName(clientName)).toBe(expected);
  });

  it('対応表に無い名前は名乗られたまま表示名にする (Claude に丸めない)', () => {
    expect(resolveAiAuthorName('  My   Agent ')).toBe('My Agent');
  });

  it('長すぎる名前は 40 文字に丸める', () => {
    expect(resolveAiAuthorName('x'.repeat(100))).toHaveLength(40);
  });

  it('空・未指定は undefined (アプリ側が既定の名義で表示する)', () => {
    expect(resolveAiAuthorName(undefined)).toBeUndefined();
    expect(resolveAiAuthorName(null)).toBeUndefined();
    expect(resolveAiAuthorName('   ')).toBeUndefined();
  });

  it('knownOnly: 対応表に無い名前 (汎用の User-Agent 等) は捨てる', () => {
    expect(resolveAiAuthorName('node', { knownOnly: true })).toBeUndefined();
    expect(resolveAiAuthorName('python-httpx/0.27', { knownOnly: true })).toBeUndefined();
    expect(resolveAiAuthorName('openai-mcp/1.0.0', { knownOnly: true })).toBe('ChatGPT');
  });
});

describe('buildAuthorMetadata', () => {
  it('表示名と正規化前の名前を返す', () => {
    expect(buildAuthorMetadata('codex-mcp-client')).toEqual({
      author: 'Codex',
      client: 'codex-mcp-client',
    });
  });

  it('判別できなければキーを足さない', () => {
    expect(buildAuthorMetadata(undefined)).toEqual({});
  });
});

// 名義は「コメント行」ではなく「操作ログの metadata」に載る。
// lines.assignee は DB の CHECK 制約で 'user' | 'claude' しか入らないため、
// どの AI でも行は assignee: "claude" のまま (= AI が書いた目印)。
describe('add_comment / ask_question が名義を操作ログに控える', () => {
  function makeSupabase() {
    const inserted: { lines: any[]; logs: any[] } = { lines: [], logs: [] };
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'claude_activity_log') {
          return {
            insert: vi.fn((row: any) => {
              inserted.logs.push(row);
              return Promise.resolve({ error: null });
            }),
          };
        }
        // lines
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: 'task1', type: 'task', content: 'x', status: 'in-progress',
                  created_at: 0, parent_task_id: null, notebook_id: 'nb1',
                  assignee: 'user', scheduled_date: null, notes: null,
                },
                error: null,
              }),
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: [], error: null }),
              })),
            })),
          })),
          insert: vi.fn((row: any) => {
            inserted.lines.push(row);
            return {
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({ data: { id: row.id }, error: null }),
              })),
            };
          }),
          update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
        };
      }),
    };
    return { supabase: supabase as any, inserted };
  }

  const getUserId = vi.fn().mockResolvedValue('u1');

  it('add_comment: metadata.author にクライアント由来の名義、行は assignee=claude のまま', async () => {
    const { supabase, inserted } = makeSupabase();
    const result = await handleAddComment(
      { supabase, getUserId, getClientName: () => 'codex-mcp-client' },
      { taskId: 'task1', body: 'done' }
    );
    expect(inserted.lines[0].assignee).toBe('claude');
    expect(inserted.logs[0].metadata).toMatchObject({
      comment_id: result.commentId,
      author: 'Codex',
      client: 'codex-mcp-client',
    });
  });

  it('ask_question: metadata.author にクライアント由来の名義', async () => {
    const { supabase, inserted } = makeSupabase();
    const result = await handleAskQuestion(
      { supabase, getUserId, getClientName: () => 'openai-mcp' },
      { taskId: 'task1', question: 'which?' }
    );
    expect(inserted.logs[0].metadata).toMatchObject({
      question_comment_id: result.commentId,
      author: 'ChatGPT',
    });
  });

  it('クライアント名が分からなければ author を足さない (従来どおり)', async () => {
    const { supabase, inserted } = makeSupabase();
    await handleAddComment({ supabase, getUserId }, { taskId: 'task1', body: 'x' });
    expect(inserted.logs[0].metadata).not.toHaveProperty('author');
    expect(inserted.logs[0].metadata).not.toHaveProperty('client');
  });
});
