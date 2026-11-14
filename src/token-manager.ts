import * as os from "node:os";
import {
  type Credentials,
  loadCredentials,
  saveCredentials,
} from "./credentials.js";

const REFRESH_MARGIN_MS = 24 * 60 * 60 * 1000; // 残り24h未満で更新

export interface TokenManagerOpts {
  supabaseUrl: string;
  anonKey: string;
  envToken?: string;
  fetchFn?: typeof fetch;
  now?: () => number;
}

const REISSUE_HINT =
  "Donezo の Settings で新しいトークンを発行し、DONEZO_TOKEN を差し替えてください。";

// JWT の payload を検証なしで読む。読めなければ null。
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    return JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString("utf-8")
    );
  } catch {
    return null;
  }
}

// JWT の exp (秒) を検証なしで読む。読めなければ null。
function decodeExpMs(token: string): number | null {
  const payload = decodeJwtPayload(token);
  return payload && typeof payload.exp === "number" ? payload.exp * 1000 : null;
}

export class TokenManager {
  readonly mode: "credentials" | "legacy";
  private creds: Credentials | null;
  private readonly envToken?: string;
  private readonly opts: Required<Pick<TokenManagerOpts, "supabaseUrl" | "anonKey">> & {
    fetchFn: typeof fetch;
    now: () => number;
  };

  private constructor(
    mode: "credentials" | "legacy",
    creds: Credentials | null,
    opts: TokenManagerOpts
  ) {
    this.mode = mode;
    this.creds = creds;
    this.envToken = opts.envToken;
    this.opts = {
      supabaseUrl: opts.supabaseUrl,
      anonKey: opts.anonKey,
      fetchFn: opts.fetchFn ?? fetch,
      now: opts.now ?? (() => Date.now()),
    };
  }

  static async init(opts: TokenManagerOpts): Promise<TokenManager> {
    const existing = loadCredentials();
    if (existing) {
      return new TokenManager("credentials", existing, opts);
    }

    if (!opts.envToken) {
      throw new Error(
        `認証情報がありません。DONEZO_TOKEN にセットアップトークンを設定してください。${REISSUE_HINT}`
      );
    }

    // envToken をセットアップトークンとして exchange を試みる
    const tm = new TokenManager("credentials", null, opts);
    try {
      const res = await tm.callAuth({
        action: "exchange",
        setup_token: opts.envToken,
        device_name: `${os.hostname()} (claude-code)`,
      });
      const creds: Credentials = {
        refreshToken: res.refresh_token,
        accessToken: res.access_token,
        accessExpiresAt: res.expires_at,
      };
      saveCredentials(creds);
      tm.creds = creds;
      return tm;
    } catch {
      // 旧形式 (30日 JWT) フォールバック
      const expMs = decodeExpMs(opts.envToken);
      const now = (opts.now ?? (() => Date.now()))();
      if (expMs !== null && expMs > now) {
        process.stderr.write(
          "[donezo-mcp] legacy token mode (自動更新なし)。Settings で新トークンへの移行を推奨します。\n"
        );
        return new TokenManager("legacy", null, opts);
      }
      throw new Error(`DONEZO_TOKEN が無効または失効しています。${REISSUE_HINT}`);
    }
  }

  async getUserId(): Promise<string> {
    const token = await this.getToken();
    const payload = decodeJwtPayload(token);
    const sub = payload?.sub;
    if (typeof sub !== "string" || sub.length === 0) {
      throw new Error("cannot determine user id from token");
    }
    return sub;
  }

  async getToken(): Promise<string> {
    if (this.mode === "legacy") return this.envToken!;
    const creds = this.creds!;
    if (creds.accessExpiresAt - this.opts.now() >= REFRESH_MARGIN_MS) {
      return creds.accessToken;
    }
    return this.forceRefresh();
  }

  async forceRefresh(): Promise<string> {
    if (this.mode === "legacy") return this.envToken!;
    const creds = this.creds!;
    const res = await this.callAuth({
      action: "refresh",
      refresh_token: creds.refreshToken,
    });
    const next: Credentials = {
      refreshToken: creds.refreshToken,
      accessToken: res.access_token,
      accessExpiresAt: res.expires_at,
    };
    saveCredentials(next);
    this.creds = next;
    return next.accessToken;
  }

  private async callAuth(body: Record<string, unknown>): Promise<any> {
    const res = await this.opts.fetchFn(
      `${this.opts.supabaseUrl}/functions/v1/mcp-auth`,
      {
        method: "POST",
        headers: {
          apikey: this.opts.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `mcp-auth ${body.action} failed (HTTP ${res.status}): ${detail} ${REISSUE_HINT}`
      );
    }
    return res.json();
  }
}
