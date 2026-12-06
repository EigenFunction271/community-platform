import { describe, expect, it } from "vitest";
import { selectTemplate } from "@openforum/core";
import { defaultConfig, toggleModule, validateConfig } from "../src/modules.ts";
describe("community configuration boundary", () => {
  it("accepts bundled styles, rejects arbitrary URLs, and preserves legacy settings", () => {
    const config = defaultConfig();
    for (const appearance of [
      "studio",
      "after-hours",
      "field-notes",
      "highlands",
      "volcanic-coast",
      "rainforest",
    ])
      expect(validateConfig({ ...config, appearance }).appearance).toBe(
        appearance,
      );
    expect(() =>
      validateConfig({
        ...config,
        appearance: "https://tracker.example/cover",
      }),
    ).toThrow("visual style");
    expect(() => validateConfig({ ...config, appearance: null })).toThrow(
      "visual style",
    );
    const { appearance: _, ...legacy } = config;
    expect(validateConfig(legacy).appearance).toBeUndefined();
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
