import { validateConfig } from "../../shared/community.ts";
import type { Preset } from "../../shared/community.ts";
import type { Platform, SiteState } from "./contracts.ts";
import { previewFeatures } from "./preview-features.ts";

export function previewPlatform(preset: Preset): Platform {
  const key = `community-platform.preview.v1.${preset}`;
  function read(): SiteState | null {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const state = JSON.parse(raw) as SiteState;
    validateConfig(state.config, preset);
    if (
      !Number.isSafeInteger(state.revision) ||
      state.revision < 1 ||
      typeof state.published !== "boolean"
    )
      throw new Error(
        "The saved preview is invalid. Clear this site’s preview storage to restart.",
      );
    return state;
  }
  return {
    ...previewFeatures(preset, read),
    preset,
    mode: "preview",
    access: async () => ({ signedIn: true, owner: true, initialized: true }),
    load: async () => read(),
    async save(config, revision, published) {
      const previous = read();
      if ((previous?.revision ?? 0) !== revision)
        throw new Error(
          "Settings changed in another tab. Reload before saving.",
        );
      const state = {
        config: validateConfig(config, preset),
        revision: revision + 1,
        published: published || previous?.published === true,
      };
      localStorage.setItem(key, JSON.stringify(state));
      return state;
    },
    async bootstrap() {
      throw new Error("Preview mode has no backend owner.");
    },
    async signIn() {},
    async signOut() {},
  };
}
