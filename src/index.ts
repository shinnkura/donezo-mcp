#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { TokenManager } from "./token-manager.js";
import { buildServer } from "./server.js";

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (e) {
    process.stderr.write(`[donezo-mcp] config error: ${(e as Error).message}\n`);
    process.exit(2);
  }

  let tokens;
  try {
    tokens = await TokenManager.init({
      supabaseUrl: config.supabaseUrl,
      anonKey: config.supabaseAnonKey,
      envToken: config.token,
    });
  } catch (e) {
    process.stderr.write(`[donezo-mcp] auth error: ${(e as Error).message}\n`);
    process.exit(2);
  }

  const { server } = buildServer(config, tokens);
  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write(`[donezo-mcp] ready (${tokens.mode} mode)\n`);
}

main().catch((err) => {
  process.stderr.write(`[donezo-mcp] fatal: ${err}\n`);
  process.exit(1);
});
