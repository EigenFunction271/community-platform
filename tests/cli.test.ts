import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { diagnostics } from "../scripts/config.ts";
const directories: string[] = [];
function workspace() {
  const d = mkdtempSync(join(tmpdir(), "community-cli-"));
  directories.push(d);
  return d;
}
function setup(cwd: string, ...args: string[]) {
  return spawnSync(
    process.execPath,
    [fileURLToPath(new URL("../scripts/setup.ts", import.meta.url)), ...args],
    { cwd, encoding: "utf8" },
  );
}
afterEach(() => {
  for (const d of directories.splice(0))
    rmSync(d, { recursive: true, force: true });
});
describe("agent quickstart commands", () => {
  it("plans without writing and reapplies without duplicating or overwriting user settings", () => {
    const d = workspace();
    writeFileSync(
      join(d, ".env.local"),
      "# Keep this comment\nCUSTOM_SETTING=keep-me\n",
    );
    expect(setup(d, "--plan").status).toBe(0);
    expect(readFileSync(join(d, ".env.local"), "utf8")).toBe(
      "# Keep this comment\nCUSTOM_SETTING=keep-me\n",
    );
    expect(setup(d, "--apply").status).toBe(0);
    const once = readFileSync(join(d, ".env.local"), "utf8");
    expect(setup(d, "--apply").status).toBe(0);
    expect(readFileSync(join(d, ".env.local"), "utf8")).toBe(once);
    expect(once).toContain("CUSTOM_SETTING=keep-me");
    expect(
      JSON.parse(readFileSync(join(d, ".setup/state.json"), "utf8")).preset,
    ).toBe("supabase");
  });
  it("rejects removed presets and production mutation", () => {
    const d = workspace();
    expect(setup(d, "--apply").status).toBe(0);
    const once = readFileSync(join(d, ".env.local"), "utf8");
    expect(setup(d, "--preset=convex-clerk", "--apply").status).toBe(1);
    expect(setup(d, "--environment=production", "--apply").status).toBe(1);
    expect(readFileSync(join(d, ".env.local"), "utf8")).toBe(once);
  });
});
describe("setup diagnostics", () => {
  it("rejects secret browser keys even in preview", () => {
    const report = diagnostics({
      VITE_PLATFORM_MODE: "preview",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_not-a-real-key",
    });
    expect(report.state).toBe("invalid_configuration");
    expect(JSON.stringify(report)).not.toContain("not-a-real-key");
  });
  it("does not require provider keys for preview and rejects removed presets", () => {
    expect(diagnostics({}).state).toBe("preview_ready");
    expect(
      diagnostics({ VITE_PLATFORM_MODE: "connected" }).missing,
    ).toEqual(["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"]);
    expect(() =>
      diagnostics({ VITE_PLATFORM_PRESET: "convex-clerk" }),
    ).toThrow("supabase");
  });
  it("rejects privileged browser keys and reports URL failures without exposing values", () => {
    const bad = diagnostics({
      VITE_PLATFORM_MODE: "connected",
      VITE_SUPABASE_URL: "javascript:test",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_private-value",
    });
    expect(bad.errors).toHaveLength(2);
    expect(JSON.stringify(bad)).not.toContain("private-value");
  });
});
