import { configFields, type CommunityConfig } from "./community.ts";

export type ModuleSettings = {
  /** Community config fields this module owns. */
  keys: readonly string[];
  defaults?: () => Record<string, unknown>;
  /**
   * Validates this module's fields and returns their normalised values.
   * Runs whether or not the module is enabled, so stored settings survive
   * a module being switched off.
   */
  validate?: (config: Record<string, unknown>) => Record<string, unknown>;
};

export type ModuleManifest = {
  id: string;
  title: string;
  description: string;
  dependsOn: readonly string[];
  /** Short status line shown in setup. */
  stage?: string;
  settings?: ModuleSettings;
  // ponytail: stubs until roles, activity and badges exist.
  permissions?: readonly string[];
  activityTypes?: readonly string[];
  badgeTypes?: readonly string[];
};

export const defineModule = <const M extends ModuleManifest>(manifest: M) =>
  manifest;

export type ModuleRegistry = {
  /** Module IDs in display and storage order. */
  ids: readonly string[];
  modules: Readonly<Record<string, ModuleManifest>>;
  manifests: readonly ModuleManifest[];
  enabled(config: Pick<CommunityConfig, "modules">): ModuleManifest[];
};

/** Assembles manifests in the given order and checks their dependencies. */
export function createRegistry(
  manifests: readonly ModuleManifest[],
): ModuleRegistry {
  const modules: Record<string, ModuleManifest> = {};
  const settingKeys = new Set<string>(configFields);
  for (const m of manifests) {
    if (Object.hasOwn(modules, m.id))
      throw new Error(`Duplicate module ${m.id}.`);
    modules[m.id] = m;
    for (const key of m.settings?.keys ?? []) {
      if (settingKeys.has(key))
        throw new Error(`Module ${m.id} reuses the settings field ${key}.`);
      settingKeys.add(key);
    }
  }
  for (const m of manifests)
    for (const dep of m.dependsOn)
      if (!Object.hasOwn(modules, dep))
        throw new Error(`Module ${m.id} depends on unknown module ${dep}.`);
  const done = new Set<string>();
  const visit = (id: string, path: string[]) => {
    if (path.includes(id))
      throw new Error(`Module dependency cycle: ${[...path, id].join(" → ")}.`);
    if (done.has(id)) return;
    for (const dep of modules[id].dependsOn) visit(dep, [...path, id]);
    done.add(id);
  };
  for (const m of manifests) visit(m.id, []);
  return {
    ids: manifests.map((m) => m.id),
    modules,
    manifests,
    enabled: (config) => manifests.filter((m) => config.modules.includes(m.id)),
  };
}
