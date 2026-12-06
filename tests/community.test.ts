import { describe, expect, it } from "vitest";
import {
  defaultConfig,
  selectTemplate,
  toggleModule,
  validateConfig,
} from "../shared/community.ts";
import { diagnostics } from "../scripts/config.ts";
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
    const b = selectTemplate(defaultConfig("convex-clerk"), "build-group");
    b.profileQuestions.push("A new question");
    expect(a.preset).toBe("supabase");
    expect(b.preset).toBe("convex-clerk");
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
    expect(() => validateConfig(c, "convex-clerk")).toThrow();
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
describe("setup diagnostics", () => {
  it("rejects secret browser keys even in preview or the unselected preset", () => {
    const report = diagnostics({
      VITE_PLATFORM_PRESET: "convex-clerk",
      VITE_PLATFORM_MODE: "preview",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_not-a-real-key",
    });
    expect(report.state).toBe("invalid_configuration");
    expect(JSON.stringify(report)).not.toContain("not-a-real-key");
  });
  it("does not require the other backend or provider keys for preview", () => {
    expect(diagnostics({}).state).toBe("preview_ready");
    expect(
      diagnostics({
        VITE_PLATFORM_PRESET: "convex-clerk",
        VITE_PLATFORM_MODE: "connected",
      }).missing,
    ).toEqual(["VITE_CONVEX_URL", "VITE_CLERK_PUBLISHABLE_KEY"]);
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
