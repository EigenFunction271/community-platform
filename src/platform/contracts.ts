import type { CommunityConfig, Preset } from "../../shared/community.ts";

export type SiteState = {
  config: CommunityConfig;
  revision: number;
  published: boolean;
};
export type Access = {
  signedIn: boolean;
  owner: boolean;
  initialized: boolean;
};
export type Platform = {
  preset: Preset;
  mode: "preview" | "connected";
  access(): Promise<Access>;
  load(): Promise<SiteState | null>;
  save(
    config: CommunityConfig,
    revision: number,
    publish: boolean,
  ): Promise<SiteState>;
  bootstrap(secret: string): Promise<void>;
  signIn(email?: string): Promise<string | void>;
  signOut(): Promise<void>;
};
