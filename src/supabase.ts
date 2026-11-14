import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { Config } from "./config.js";
import type { TokenManager } from "./token-manager.js";

// 全リクエストに最新 access token を注入し、401 なら refresh して 1 回リトライする fetch。
export function buildAuthFetch(
  tokens: TokenManager,
  innerFetch: typeof fetch = fetch
): typeof fetch {
  return (async (input: any, init?: any) => {
    const doFetch = async (token: string) => {
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${token}`);
      return innerFetch(input, { ...init, headers });
    };
    const res = await doFetch(await tokens.getToken());
    if (res.status !== 401) return res;
    const fresh = await tokens.forceRefresh();
    return doFetch(fresh);
  }) as typeof fetch;
}

export function createDonezoSupabase(
  config: Pick<Config, "supabaseUrl" | "supabaseAnonKey">,
  tokens: TokenManager
): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: buildAuthFetch(tokens) },
  });
}
