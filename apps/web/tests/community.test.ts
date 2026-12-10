import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { selectTemplate } from "@openforum/core";
import { defaultConfig, toggleModule, validateConfig } from "../src/modules.ts";
describe("community configuration boundary", () => {
  it("enables and disables transitive connector dependencies", () => {
    const empty = { ...defaultConfig(), modules: [] };
    const enabled = toggleModule(empty, "telegram", true);
    expect(new Set(enabled.modules)).toEqual(
      new Set(["profiles", "engagement", "telegram"]),
    );
    expect(() => validateConfig(enabled)).not.toThrow();
    expect(toggleModule(enabled, "profiles", false).modules).toEqual([]);
  });
  it("accepts the committed community.config.json", () => {
    const file = JSON.parse(
      readFileSync(
        new URL("../../../community.config.json", import.meta.url),
        "utf8",
      ),
    );
    expect(validateConfig(file)).toEqual(file);
  });
  it("drops the removed appearance setting from older saved settings", () => {
    const config = defaultConfig();
    expect(validateConfig({ ...config, appearance: "studio" })).toEqual(
      validateConfig(config),
    );
    expect("appearance" in validateConfig({ ...config, appearance: "x" })).toBe(
      false,
    );
  });
  it("uses Supabase by default and returns independent template choices", () => {
    const a = defaultConfig();
    const b = selectTemplate(defaultConfig(), "build-group");
    b.profileQuestions.push("A new question");
    expect(a.preset).toBe("supabase");
    expect(b.template).toBe("build-group");
    expect(defaultConfig().profileQuestions).toHaveLength(3);
  });
  it("enables dependencies and removes dependent modules when disabled", () => {
    const c = { ...defaultConfig(), modules: [] };
    const enabled = toggleModule(c, "projects", true);
    expect(enabled.modules).toEqual(["profiles", "projects"]);
    expect(toggleModule(enabled, "profiles", false).modules).toEqual([]);
    expect(() => validateConfig({ ...c, modules: ["projects"] })).toThrow(
      "needs",
    );
  });
  it("rejects preset changes, unknown properties, duplicates, and unsafe colours", () => {
    const c = defaultConfig();
    expect(() => validateConfig({ ...c, preset: "convex-clerk" })).toThrow();
    expect(() => validateConfig({ ...c, owner: true })).toThrow();
    expect(() =>
      validateConfig({ ...c, accent: "url(javascript:1)" }),
    ).toThrow();
    expect(() =>
      validateConfig({ ...c, modules: ["profiles", "profiles"] }),
    ).toThrow();
    expect(() => validateConfig({ ...c, timezone: "invalid/time" })).toThrow();
    expect(() => validateConfig({ ...c, profileQuestions: [""] })).toThrow();
  });
});
