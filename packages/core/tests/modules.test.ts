import { describe, expect, it } from "vitest";
import {
  createRegistry,
  defaultConfig,
  defineModule,
  profilesModule,
  validateConfig,
} from "../src/index.ts";

const m = (id: string, dependsOn: string[] = []) =>
  defineModule({ id, title: id, description: id, dependsOn });

describe("module registry", () => {
  it("keeps manifest order and lists enabled modules", () => {
    const r = createRegistry([m("b"), m("a", ["b"])]);
    expect(r.ids).toEqual(["b", "a"]);
    expect(r.enabled({ modules: ["a"] }).map((x) => x.id)).toEqual(["a"]);
  });
  it("rejects duplicates, unknown dependencies, cycles, and field clashes", () => {
    expect(() => createRegistry([m("a"), m("a")])).toThrow("Duplicate");
    expect(() => createRegistry([m("a", ["x"])])).toThrow("unknown module");
    expect(() => createRegistry([m("a", ["b"]), m("b", ["a"])])).toThrow(
      "cycle",
    );
    const clash = { ...m("a"), settings: { keys: ["name"] } };
    expect(() => createRegistry([clash])).toThrow("settings field");
  });
  it("applies module setting defaults and validators", () => {
    const owned = defineModule({
      ...m("profiles"),
      settings: {
        keys: ["extra"],
        defaults: () => ({ extra: 1 }),
        validate: (c) => {
          if (c.extra !== undefined && c.extra !== 1) throw new Error("bad");
          return c.extra === undefined ? {} : { extra: 1 };
        },
      },
    });
    const r = createRegistry([owned, m("events"), m("projects")]);
    const c = defaultConfig(r);
    expect(c).toMatchObject({ extra: 1 });
    expect(() => validateConfig({ ...c, extra: 2 }, r)).toThrow("bad");
    expect(() =>
      validateConfig(c, createRegistry([profilesModule, m("events")])),
    ).toThrow();
  });
});
