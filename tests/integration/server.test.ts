import { describe, it, expect } from 'vitest';
import { buildServer } from '../../src/server';

describe('buildServer', () => {
  it('returns McpServer with the 13 tools registered', () => {
    const cfg = {
      token: 't',
      supabaseUrl: 'https://x.supabase.co',
      supabaseAnonKey: 'k',
    };
    const tokens = {
      getToken: async () => 't',
      forceRefresh: async () => 't',
      getUserId: async () => 'u1',
      mode: 'legacy',
    } as any;
    const { server, toolNames } = buildServer(cfg, tokens);
    expect(toolNames).toEqual([
      'list_notebooks',
      'list_tasks',
      'get_task',
      'create_notebook',
      'create_task',
      'update_task',
      'update_task_status',
      'add_comment',
      'ask_question',
      'list_memos',
      'get_memo',
      'create_memo',
      'update_memo',
    ]);
    expect(server).toBeDefined();
  });
});
