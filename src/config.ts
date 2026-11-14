export interface Config {
  token?: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.trim() === "") {
    throw new Error(`Missing required env: ${name}`);
  }
  return v;
}

export function loadConfig(): Config {
  const token = process.env.DONEZO_TOKEN;
  return {
    token: token && token.trim() !== "" ? token : undefined,
    supabaseUrl: requireEnv("DONEZO_SUPABASE_URL"),
    supabaseAnonKey: requireEnv("DONEZO_SUPABASE_ANON_KEY"),
  };
}
