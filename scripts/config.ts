import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { presets, type Preset } from "../shared/community.ts";

export function envFile(directory = process.cwd()): Record<string, string> {
  let text = "";
  try {
    text = readFileSync(resolve(directory, ".env.local"), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const result: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (match) result[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return result;
}
export function preset(value: unknown): Preset {
  if (!presets.includes(value as Preset))
    throw new Error("Choose supabase or convex-clerk.");
  return value as Preset;
}
export function argumentsFor(
  args: string[],
  allowed: string[],
): Record<string, string | boolean> {
  const result: Record<string, string | boolean> = {};
  for (const arg of args) {
    const match = arg.match(/^--([a-z-]+)(?:=(.*))?$/);
    if (
      !match ||
      !allowed.includes(match[1]) ||
      Object.hasOwn(result, match[1])
    )
      throw new Error(`Unknown or repeated argument: ${arg}`);
    result[match[1]] = match[2] ?? true;
  }
  return result;
}
export function diagnostics(env: Record<string, string>) {
  const selected = preset(env.VITE_PLATFORM_PRESET || "supabase");
  const mode = env.VITE_PLATFORM_MODE || "preview";
  if (!["preview", "connected"].includes(mode))
    throw new Error("VITE_PLATFORM_MODE must be preview or connected.");
  const required =
    mode === "preview"
      ? []
      : selected === "supabase"
        ? ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"]
        : ["VITE_CONVEX_URL", "VITE_CLERK_PUBLISHABLE_KEY"];
  const missing = required.filter((key) => !env[key]?.trim());
  const errors: string[] = [];
  for (const key of required.filter((k) => k.endsWith("_URL")))
    if (env[key]) {
      try {
        const url = new URL(env[key]);
        if (
          url.username ||
          url.password ||
          (url.protocol !== "https:" &&
            !(
              url.protocol === "http:" &&
              ["localhost", "127.0.0.1"].includes(url.hostname)
            ))
        )
          errors.push(
            `${key} must use HTTPS or a local development address without embedded credentials.`,
          );
      } catch {
        errors.push(`${key} is not a URL.`);
      }
    }
  const sbKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (sbKey) {
    if (sbKey.startsWith("sb_secret_"))
      errors.push("A secret Supabase key must never be used in the browser.");
    else if (sbKey.split(".").length === 3) {
      try {
        const claims = JSON.parse(
          Buffer.from(sbKey.split(".")[1], "base64url").toString(),
        );
        if (claims.role !== "anon")
          errors.push(
            "Only a publishable key or a legacy anon key may be used in the browser.",
          );
      } catch {
        errors.push("The legacy Supabase key is malformed.");
      }
    } else if (!sbKey.startsWith("sb_publishable_"))
      errors.push("Use a Supabase publishable key.");
  }
  if (
    env.VITE_CLERK_PUBLISHABLE_KEY &&
    !/^pk_(test|live)_/.test(env.VITE_CLERK_PUBLISHABLE_KEY)
  )
    errors.push("Use a Clerk publishable key.");
  const targetUrl =
    env[selected === "supabase" ? "VITE_SUPABASE_URL" : "VITE_CONVEX_URL"];
  let target: string | null = null;
  try {
    if (targetUrl) target = new URL(targetUrl).origin;
  } catch {
    /* Reported above. */
  }
  return {
    state: errors.length
      ? "invalid_configuration"
      : missing.length
        ? "needs_user_action"
        : mode === "preview"
          ? "preview_ready"
          : "configuration_ready",
    preset: selected,
    mode,
    target,
    missing,
    errors,
    liveConnectionVerified: false,
  };
}
