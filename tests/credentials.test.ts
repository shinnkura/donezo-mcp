import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { credentialsPath, loadCredentials, saveCredentials } from '../src/credentials';

describe('credentials', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'donezo-cred-'));
    process.env.DONEZO_CREDENTIALS_PATH = path.join(dir, 'credentials.json');
  });

  afterEach(() => {
    delete process.env.DONEZO_CREDENTIALS_PATH;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('DONEZO_CREDENTIALS_PATH が優先される', () => {
    expect(credentialsPath()).toBe(path.join(dir, 'credentials.json'));
  });

  it('env 未設定なら ~/.donezo/credentials.json', () => {
    delete process.env.DONEZO_CREDENTIALS_PATH;
    expect(credentialsPath()).toBe(path.join(os.homedir(), '.donezo', 'credentials.json'));
  });

  it('save して load すると同じ内容が返り、パーミッションは 600', () => {
    const creds = { refreshToken: 'r1', accessToken: 'a1', accessExpiresAt: 123 };
    saveCredentials(creds);
    expect(loadCredentials()).toEqual(creds);
    const mode = fs.statSync(credentialsPath()).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it('ファイルが無ければ null', () => {
    expect(loadCredentials()).toBeNull();
  });

  it('壊れた JSON や必須フィールド欠落は null', () => {
    fs.writeFileSync(credentialsPath(), 'not json');
    expect(loadCredentials()).toBeNull();
    fs.writeFileSync(credentialsPath(), JSON.stringify({ refreshToken: 'r' }));
    expect(loadCredentials()).toBeNull();
  });
});
