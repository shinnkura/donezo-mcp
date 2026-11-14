import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Config } from "./config.js";
import type { TokenManager } from "./token-manager.js";
import { createDonezoSupabase } from "./supabase.js";
import { registerRegistryTools } from "./tools/registry.js";
import { WORKFLOW_INSTRUCTIONS } from "./workflow-prompt.js";

export function buildServer(
  config: Config,
  tokens: TokenManager
): {
  server: McpServer;
  toolNames: string[];
} {
  const server = new McpServer(
    { name: "donezo-mcp", version: "2.0.0" },
    { instructions: WORKFLOW_INSTRUCTIONS, capabilities: { tools: {} } }
  );

  const supabase = createDonezoSupabase(config, tokens);
  const toolNames = registerRegistryTools(server, {
    supabase,
    getUserId: () => tokens.getUserId(),
    // コメントの名義 (どの AI が書いたか)。initialize で名乗られた clientInfo.name を
    // 使う。汎用的な名前しか名乗らないクライアント向けに DONEZO_AGENT_NAME で上書き可
    getClientName: () =>
      process.env.DONEZO_AGENT_NAME?.trim() ||
      server.server.getClientVersion()?.name,
  });

  return { server, toolNames };
}
