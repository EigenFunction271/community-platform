// community.config.json is this community's settings. Agents edit the file, then:
//   npm run config:check    validate it and list what is on
//   npm run config:apply    publish it to the connected Supabase project
import { readFileSync } from "node:fs";
import { envFile } from "./config.ts";
import { registry, validateConfig } from "../apps/web/src/modules.ts";

const file = new URL("../community.config.json", import.meta.url);
const command = process.argv[2];
if (command !== "check" && command !== "apply") {
  console.error("Usage: node scripts/community-config.ts check|apply");
  process.exit(2);
}

let config;
try {
  config = validateConfig(JSON.parse(readFileSync(file, "utf8")));
} catch (e) {
  console.error(`community.config.json is invalid: ${(e as Error).message}`);
  process.exit(1);
}
console.log(`${config.name}: ${registry.enabled(config).map((m) => m.title).join(", ") || "core only"}`);

if (command === "apply") {
  const env = { ...envFile(), ...process.env };
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
  // The secret (service role) key. Keep it out of every VITE_ variable.
  const key = env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error(
      "Set SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SECRET_KEY in the environment or .env.local.",
    );
    process.exit(1);
  }
  const response = await fetch(new URL("/rest/v1/rpc/community_apply_config", url), {
    method: "POST",
    // sb_secret_ keys go in apikey only; legacy service_role JWTs also need Authorization.
    headers: {
      apikey: key,
      ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_config: config }),
  });
  const body = await response.text();
  if (!response.ok) {
    console.error(`Apply failed (${response.status}): ${body}`);
    process.exit(1);
  }
  console.log(`Published to ${new URL(url).host}, revision ${JSON.parse(body).revision}.`);
}
