import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";

export interface Credentials {
  refreshToken: string;
  accessToken: string;
  accessExpiresAt: number; // ms epoch
}

export function credentialsPath(): string {
  const override = process.env.DONEZO_CREDENTIALS_PATH;
  if (override && override.trim() !== "") return override;
  return path.join(os.homedir(), ".donezo", "credentials.json");
}

export function loadCredentials(): Credentials | null {
  try {
    const raw = fs.readFileSync(credentialsPath(), "utf-8");
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.refreshToken === "string" &&
      typeof parsed?.accessToken === "string" &&
      typeof parsed?.accessExpiresAt === "number"
    ) {
      return {
        refreshToken: parsed.refreshToken,
        accessToken: parsed.accessToken,
        accessExpiresAt: parsed.accessExpiresAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCredentials(creds: Credentials): void {
  const file = credentialsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify(creds, null, 2), { mode: 0o600 });
  // 既存ファイル上書き時は mode オプションが効かないため明示的に chmod
  fs.chmodSync(file, 0o600);
}
