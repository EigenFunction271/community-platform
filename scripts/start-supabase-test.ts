import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
const root = new URL("..", import.meta.url);
const s = JSON.parse(
  readFileSync(new URL(".setup/supabase-status.json", root), "utf8"),
);
if (s.API_URL !== "http://127.0.0.1:55321")
  throw new Error("Expected the isolated community-platform Supabase stack.");
const child = spawn(
  "npm",
  [
    "exec",
    "--",
    "vite",
    "--host",
    "127.0.0.1",
    "--port",
    "5174",
    "--strictPort",
    "--bypass-lock",
  ],
  {
    stdio: "inherit",
    cwd: new URL("apps/web/", root),
    env: {
      ...process.env,
      VITE_PLATFORM_PRESET: "supabase",
      VITE_PLATFORM_MODE: "connected",
      VITE_SUPABASE_URL: s.API_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: s.PUBLISHABLE_KEY ?? s.ANON_KEY,
    },
  },
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
