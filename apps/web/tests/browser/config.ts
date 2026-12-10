import type { Page } from "@playwright/test";
import type { CommunityConfig } from "@openforum/core";
import { defaultConfig, toggleModule, validateConfig } from "../../src/modules.ts";
import { previewSettingsKey } from "../../src/platform/preview.ts";

/**
 * Gives this page its own community settings in preview, in place of
 * community.config.json, so tests do not depend on a fork's file.
 */
export async function useConfig(
  page: Page,
  { modules = [], ...rest }: Partial<CommunityConfig> = {},
) {
  let config = defaultConfig();
  for (const id of modules) config = toggleModule(config, id, true);
  config = validateConfig({ ...config, ...rest, modules: config.modules });
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [previewSettingsKey, JSON.stringify(config)] as const,
  );
}
