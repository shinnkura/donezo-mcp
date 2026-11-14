import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { TokenManager } from '../src/token-manager';
import { loadCredentials, saveCredentials } from '../src/credentials';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = 1_755_500_000_000;

// 検証なしで exp claim を読める形の JWT もどきを作る
function fakeJwt(expMs: number): string {
  const payload = Buffer.from(JSON.stringify({ sub: 'u1', exp: Math.floor(expMs / 1000) })).toString('base64url');
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('TokenManager', () => {
  let dir: string;
  const baseOpts = { supabaseUrl: 'https://x.supabase.co', anonKey: 'anon', now: () => NOW };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'donezo-tm-'));
    process.env.DONEZO_CREDENTIALS_PATH = path.join(dir, 'credentials.json');
  });

  afterEach(() => {
    delete process.env.DONEZO_CREDENTIALS_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('credentials ファイルがあれば credentials モードで、寿命十分なら fetch しない', async () => {
    saveCredentials({ refreshToken: 'r1', accessToken: 'a1', accessExpiresAt: NOW + 3 * DAY });
    const fetchFn = vi.fn();
    const tm = await TokenManager.init({ ...baseOpts, fetchFn: fetchFn as any });
    expect(tm.mode).toBe('credentials');
    expect(await tm.getToken()).toBe('a1');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('access 残り寿命 < 24h なら refresh して保存する', async () => {
    saveCredentials({ refreshToken: 'r1', accessToken: 'old', accessExpiresAt: NOW + HOUR });
    const fetchFn = vi.fn().mockResolvedValue(
      jsonResponse(200, { access_token: 'new-access', expires_at: NOW + 7 * DAY })
    );
    const tm = await TokenManager.init({ ...baseOpts, fetchFn: fetchFn as any });
    expect(await tm.getToken()).toBe('new-access');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://x.supabase.co/functions/v1/mcp-auth');
    expect(JSON.parse(init.body)).toEqual({ action: 'refresh', refresh_token: 'r1' });
    expect(loadCredentials()!.accessToken).toBe('new-access');
  });

  it('refresh が 401 なら再発行を促すエラーを投げる', async () => {
    saveCredentials({ refreshToken: 'r1', accessToken: 'old', accessExpiresAt: NOW + HOUR });
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse(401, { error: 'revoked' }));
    const tm = await TokenManager.init({ ...baseOpts, fetchFn: fetchFn as any });
    await expect(tm.getToken()).rejects.toThrow(/Settings/);
  });

  it('credentials 無し + envToken で exchange に成功したら保存して credentials モード', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      jsonResponse(200, { access_token: 'a2', refresh_token: 'r2', expires_at: NOW + 7 * DAY })
    );
    const tm = await TokenManager.init({ ...baseOpts, envToken: 'setup-tok', fetchFn: fetchFn as any });
    expect(tm.mode).toBe('credentials');
    const body = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(body.action).toBe('exchange');
    expect(body.setup_token).toBe('setup-tok');
    expect(typeof body.device_name).toBe('string');
    expect(loadCredentials()).toEqual({ refreshToken: 'r2', accessToken: 'a2', accessExpiresAt: NOW + 7 * DAY });
    expect(await tm.getToken()).toBe('a2');
  });

  it('exchange 失敗でも envToken の exp が未来なら legacy モードで直接使う', async () => {
    const legacy = fakeJwt(NOW + 10 * DAY);
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse(401, { error: 'not a setup token' }));
    const tm = await TokenManager.init({ ...baseOpts, envToken: legacy, fetchFn: fetchFn as any });
    expect(tm.mode).toBe('legacy');
    expect(await tm.getToken()).toBe(legacy);
  });

  it('exchange 失敗かつ envToken 失効済みならエラー', async () => {
    const expired = fakeJwt(NOW - HOUR);
    const fetchFn = vi.fn().mockResolvedValue(jsonResponse(401, { error: 'expired' }));
    await expect(
      TokenManager.init({ ...baseOpts, envToken: expired, fetchFn: fetchFn as any })
    ).rejects.toThrow(/Settings/);
  });

  it('credentials も envToken も無ければエラー', async () => {
    await expect(TokenManager.init({ ...baseOpts })).rejects.toThrow(/DONEZO_TOKEN/);
  });

  it('forceRefresh は寿命が残っていても refresh する', async () => {
    saveCredentials({ refreshToken: 'r1', accessToken: 'a1', accessExpiresAt: NOW + 3 * DAY });
    const fetchFn = vi.fn().mockResolvedValue(
      jsonResponse(200, { access_token: 'forced', expires_at: NOW + 7 * DAY })
    );
    const tm = await TokenManager.init({ ...baseOpts, fetchFn: fetchFn as any });
    expect(await tm.forceRefresh()).toBe('forced');
  });

  describe('getUserId', () => {
    it('credentials モードで access token の sub claim を返す', async () => {
      const accessToken = fakeJwt(NOW + 3 * DAY); // fakeJwt embeds sub: 'u1'
      saveCredentials({ refreshToken: 'r1', accessToken, accessExpiresAt: NOW + 3 * DAY });
      const fetchFn = vi.fn();
      const tm = await TokenManager.init({ ...baseOpts, fetchFn: fetchFn as any });
      expect(await tm.getUserId()).toBe('u1');
    });

    it('legacy モードでも envToken の sub claim を返す', async () => {
      const legacy = fakeJwt(NOW + 10 * DAY);
      const fetchFn = vi.fn().mockResolvedValue(jsonResponse(401, { error: 'not a setup token' }));
      const tm = await TokenManager.init({ ...baseOpts, envToken: legacy, fetchFn: fetchFn as any });
      expect(tm.mode).toBe('legacy');
      expect(await tm.getUserId()).toBe('u1');
    });

    it('sub claim が無ければエラー', async () => {
      const payload = Buffer.from(JSON.stringify({ exp: Math.floor((NOW + 3 * DAY) / 1000) })).toString('base64url');
      const noSub = `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`;
      saveCredentials({ refreshToken: 'r1', accessToken: noSub, accessExpiresAt: NOW + 3 * DAY });
      const fetchFn = vi.fn();
      const tm = await TokenManager.init({ ...baseOpts, fetchFn: fetchFn as any });
      await expect(tm.getUserId()).rejects.toThrow(/cannot determine user id/);
    });
  });
});
