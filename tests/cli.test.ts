import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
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
  it("supports Convex preview and rejects a preset switch or production mutation", () => {
    const d = workspace();
    expect(setup(d, "--preset=convex-clerk", "--apply").status).toBe(0);
    const once = readFileSync(join(d, ".env.local"), "utf8");
    expect(setup(d, "--preset=supabase", "--apply").status).toBe(1);
    expect(setup(d, "--environment=production", "--apply").status).toBe(1);
    expect(readFileSync(join(d, ".env.local"), "utf8")).toBe(once);
  });
});
