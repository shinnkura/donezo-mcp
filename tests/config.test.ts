import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.DONEZO_TOKEN;
    delete process.env.DONEZO_SUPABASE_URL;
    delete process.env.DONEZO_SUPABASE_ANON_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('leaves token undefined when DONEZO_TOKEN is missing (does not throw)', () => {
    process.env.DONEZO_SUPABASE_URL = 'https://x.supabase.co';
    process.env.DONEZO_SUPABASE_ANON_KEY = 'k';
    const cfg = loadConfig();
    expect(cfg.token).toBeUndefined();
  });

  it('throws when DONEZO_SUPABASE_URL is missing', () => {
    process.env.DONEZO_TOKEN = 't';
    process.env.DONEZO_SUPABASE_ANON_KEY = 'k';
    expect(() => loadConfig()).toThrow(/DONEZO_SUPABASE_URL/);
  });

  it('throws when DONEZO_SUPABASE_ANON_KEY is missing', () => {
    process.env.DONEZO_TOKEN = 't';
    process.env.DONEZO_SUPABASE_URL = 'https://x.supabase.co';
    expect(() => loadConfig()).toThrow(/DONEZO_SUPABASE_ANON_KEY/);
  });

  it('loads all three required vars', () => {
    process.env.DONEZO_TOKEN = 'tok';
    process.env.DONEZO_SUPABASE_URL = 'https://x.supabase.co';
    process.env.DONEZO_SUPABASE_ANON_KEY = 'anon';
    const cfg = loadConfig();
    expect(cfg.token).toBe('tok');
    expect(cfg.supabaseUrl).toBe('https://x.supabase.co');
    expect(cfg.supabaseAnonKey).toBe('anon');
  });

  it('treats empty-string DONEZO_TOKEN as undefined', () => {
    process.env.DONEZO_TOKEN = '   ';
    process.env.DONEZO_SUPABASE_URL = 'u';
    process.env.DONEZO_SUPABASE_ANON_KEY = 'k';
    const cfg = loadConfig();
    expect(cfg.token).toBeUndefined();
  });
});
