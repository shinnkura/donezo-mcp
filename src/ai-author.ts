// コメントの名義 (どの AI が書いたか) の決定。
//
// add_comment / ask_question は、呼んだのがどの AI でも行に assignee: "claude" を付ける
// (lines.assignee は DB の CHECK 制約で 'user' | 'claude' のみ。ここでは「AI が書いた」
// という意味の目印でしかない)。そのままだと ChatGPT や Codex が書いたコメントも
// アプリで「Claude」と表示されるため、接続してきたクライアントの名前を操作ログ
// (claude_activity_log.metadata) に控え、アプリ側がコメント id で引いて名義にする。
//
// クライアント名の出どころ:
//   - stdio 版: MCP の initialize で受け取る clientInfo.name (例: "claude-code",
//     "codex-mcp-client")。環境変数 DONEZO_AGENT_NAME があればそちらを優先
//   - リモート版: OAuth の Dynamic Client Registration で名乗った client_name
//     (アクセストークンの client_name クレーム)。無ければ User-Agent
//
// 表示名への正規化はここ 1 箇所 (書き込み時) で行う。アプリ (Web / mobile) は
// metadata.author をそのまま表示するだけで、対応表を持たない。

/** 表示名の最大長。名乗られた名前をそのまま出す場合の上限 */
const MAX_AUTHOR_NAME_LENGTH = 40;

/**
 * クライアント名 (小文字化済み) に含まれる語 → 表示名。**上から順に最初の一致を採る**。
 * "codex" を "openai" より先に置いているのは、Codex が OpenAI 製で両方の語を
 * 含み得るため (先に ChatGPT へ丸めない)。
 */
const KNOWN_AI_CLIENTS: ReadonlyArray<readonly [needle: string, label: string]> = [
  ["claude", "Claude"],
  ["anthropic", "Claude"],
  ["codex", "Codex"],
  ["chatgpt", "ChatGPT"],
  ["openai", "ChatGPT"],
  ["gemini", "Gemini"],
  ["cursor", "Cursor"],
  ["copilot", "GitHub Copilot"],
  ["visual studio code", "GitHub Copilot"],
  ["vscode", "GitHub Copilot"],
  ["windsurf", "Windsurf"],
  ["cline", "Cline"],
  ["goose", "Goose"],
  ["opencode", "opencode"],
];

export interface ResolveAiAuthorOptions {
  /**
   * 対応表に無い名前を捨てる (undefined を返す)。
   * User-Agent のように「AI の名前とは限らない文字列」("node", "python-httpx" 等) を
   * 渡すときに使う。既定 false = 名乗られた名前をそのまま表示名にする。
   */
  knownOnly?: boolean;
}

/**
 * クライアント名からコメントの名義 (表示名) を決める。
 * 判別できないときは undefined (アプリ側は従来どおり "Claude" と表示する)。
 */
export function resolveAiAuthorName(
  clientName: string | null | undefined,
  options: ResolveAiAuthorOptions = {}
): string | undefined {
  const raw = (clientName ?? "").replace(/\s+/g, " ").trim();
  if (!raw) return undefined;

  const lower = raw.toLowerCase();
  for (const [needle, label] of KNOWN_AI_CLIENTS) {
    if (lower.includes(needle)) return label;
  }
  if (options.knownOnly) return undefined;
  return raw.slice(0, MAX_AUTHOR_NAME_LENGTH);
}

/**
 * 操作ログの metadata に足す名義情報。
 * `author` が表示名、`client` は正規化前の名前 (対応表を直したとき用の控え)。
 * 判別できなければ空オブジェクト (キー自体を足さない)。
 */
export function buildAuthorMetadata(
  clientName: string | null | undefined
): { author?: string; client?: string } {
  const author = resolveAiAuthorName(clientName);
  if (!author) return {};
  const client = (clientName ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  return { author, client };
}
