import { createClient } from "@supabase/supabase-js";
import { validateConfig } from "../../shared/community.ts";
import type { Platform, SiteState } from "./contracts.ts";

export function supabasePlatform(url: string, key: string): Platform {
  const client = createClient(url, key);
  async function rpc<T>(name: string, args = {}): Promise<T> {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(error.message);
    return data as T;
  }
  return {
    preset: "supabase",
    mode: "connected",
    access: () => rpc("community_access"),
    load: () => rpc<SiteState | null>("community_load"),
    async save(config, revision, publish) {
      return rpc<SiteState>("community_save", {
        p_config: validateConfig(config, "supabase"),
        p_revision: revision,
        p_publish: publish,
      });
    },
    bootstrap: async (secret) => {
      await rpc("community_bootstrap", { p_secret: secret });
    },
    async signIn(email) {
      if (!email?.trim()) throw new Error("Enter your email address.");
      const { error } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: `${location.origin}${location.pathname}` },
      });
      if (error) throw new Error(error.message);
      return "Check your email. Open the sign-in link, then reload this page.";
    },
    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw new Error(error.message);
    },
  };
}
