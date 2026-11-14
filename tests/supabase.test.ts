import { describe, it, expect, vi } from 'vitest';
import { buildAuthFetch } from '../src/supabase';

function res(status: number): Response {
  return new Response('{}', { status });
}

describe('buildAuthFetch', () => {
  const config = { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon' };

  it('毎リクエストで getToken の値を Authorization に注入する', async () => {
    const tokens: any = { getToken: vi.fn().mockResolvedValue('tok-1'), forceRefresh: vi.fn() };
    const inner = vi.fn().mockResolvedValue(res(200));
    const f = buildAuthFetch(tokens, inner as any);
    await f('https://x.supabase.co/rest/v1/lines', { headers: { apikey: 'anon' } });
    const headers = new Headers(inner.mock.calls[0][1].headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-1');
  });

  it('401 なら forceRefresh して 1 回だけリトライする', async () => {
    const tokens: any = {
      getToken: vi.fn().mockResolvedValue('stale'),
      forceRefresh: vi.fn().mockResolvedValue('fresh'),
    };
    const inner = vi.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(200));
    const f = buildAuthFetch(tokens, inner as any);
    const out = await f('https://x.supabase.co/rest/v1/lines', {});
    expect(out.status).toBe(200);
    expect(tokens.forceRefresh).toHaveBeenCalledTimes(1);
    const retryHeaders = new Headers(inner.mock.calls[1][1].headers);
    expect(retryHeaders.get('Authorization')).toBe('Bearer fresh');
  });

  it('リトライ後も 401 ならそのまま返す (無限ループしない)', async () => {
    const tokens: any = {
      getToken: vi.fn().mockResolvedValue('stale'),
      forceRefresh: vi.fn().mockResolvedValue('still-stale'),
    };
    const inner = vi.fn().mockResolvedValue(res(401));
    const f = buildAuthFetch(tokens, inner as any);
    const out = await f('https://x.supabase.co/rest/v1/lines', {});
    expect(out.status).toBe(401);
    expect(inner).toHaveBeenCalledTimes(2);
  });
});
