import type { Platform, SiteState } from "./contracts.ts";
import { previewFeatures } from "./preview-features.ts";
import { previewEngagement } from "./preview-engagement.ts";
import { validateConfig } from "../modules.ts";
import fileConfig from "../../../../community.config.json" with { type: "json" };

/** Browser tests store their own settings here so a fork's file cannot break them. */
export const previewSettingsKey = "community-platform.preview.v2.supabase";

export function previewPlatform(): Platform {
  // Preview shows community.config.json as published, unless a test stored settings.
  function read(): SiteState {
    const raw = localStorage.getItem(previewSettingsKey);
    return {
      config: validateConfig(raw ? JSON.parse(raw) : fileConfig),
      revision: 1,
      published: true,
    };
  }
  return {
    ...previewFeatures(read),
    ...previewEngagement(
      () => read().config,
      () =>
        JSON.parse(
          localStorage.getItem("community-platform.features.v1.supabase") ??
            "{}",
        ).me?.status === "active",
    ),
    mode: "preview",
    access: async () => ({ signedIn: true, owner: true, initialized: true }),
    load: async () => read(),
    async bootstrap() {
      throw new Error("Preview mode has no backend owner.");
    },
    async signIn() {},
    async signOut() {},
  };
}
