import type {
  EventSpace,
  EventNote,
  EventNotePage,
} from "@openforum/event-spaces";
import { validateSnapshot, type ProfileImportReceipt } from "@openforum/core";
import type { EngagementState } from "@openforum/engagement";
import { createClient } from "@supabase/supabase-js";
import type { Access, Platform, SiteState } from "./contracts.ts";
import type { FeatureState } from "./features.ts";
import {
  csvSnapshot,
  type ImportPreview,
  type ImportReceipt,
} from "@openforum/events/adapters/luma";

export function supabasePlatform(url: string, key: string): Platform {
  const client = createClient(url, key, {
    auth: { flowType: "pkce", detectSessionInUrl: true },
  });
  let authError: string | undefined;
  const callback = new URL(location.href);
  const hasCallback =
    callback.searchParams.has("code") || callback.hash.includes("error=");
  const authReady = client.auth.initialize().then(({ error }) => {
    if (hasCallback && (error || callback.hash.includes("error=")))
      authError =
        "This sign-in link has expired or could not be verified. Request a new link and open it in the same browser.";
    if (hasCallback) {
      const clean = new URL(location.href);
      for (const key of ["code", "error", "error_code", "error_description"])
        clean.searchParams.delete(key);
      if (clean.hash.includes("error=")) clean.hash = "";
      history.replaceState(history.state, "", clean);
    }
  });
  async function rpc<T>(name: string, args = {}): Promise<T> {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(error.message);
    return data as T;
  }
  async function invoke<T>(name: string, body: Record<string, unknown>, fallback: string) {
    const { data, error } = await client.functions.invoke(name, { body });
    if (error) {
      const detail =
        error.context instanceof Response
          ? await error.context.json().catch(() => null)
          : null;
      throw new Error(detail?.error ?? fallback);
    }
    return data as T;
  }
  return {
    mode: "connected",
    access: async () => {
      await authReady;
      return {
        ...(await rpc<Access>("community_access")),
        ...(authError ? { authError } : {}),
      };
    },
    load: () => rpc<SiteState | null>("community_load"),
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
      return "Check your email. Open the sign-in link in this browser.";
    },
    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw new Error(error.message);
    },
    onAuthChange(listener) {
      let identity: string | null | undefined;
      const { data } = client.auth.onAuthStateChange((event, session) => {
        const nextIdentity = session?.user.id ?? null;
        if (event === "INITIAL_SESSION") identity = nextIdentity;
        if (event === "SIGNED_IN") {
          authError = undefined;
          if (nextIdentity !== identity) {
            identity = nextIdentity;
            queueMicrotask(listener);
          }
        } else if (event === "SIGNED_OUT" && identity !== null) {
          identity = null;
          queueMicrotask(listener);
        }
      });
      return () => data.subscription.unsubscribe();
    },
    features: (query) =>
      rpc<FeatureState>("community_features", { p_query: query }),
    command: (command) => rpc("community_command", { p_command: command }),
    async previewCsv(eventId, sourceId, csv, complete) {
      const snapshot = csvSnapshot(csv, sourceId, complete);
      return rpc<ImportPreview>("community_luma_csv", {
        p_event_id: eventId,
        p_source_event_id: snapshot.sourceEventId,
        p_guests: snapshot.guests,
        p_complete: complete,
      });
    },
    previewLumaApi: (eventId, sourceEventId) =>
      invoke<ImportPreview>(
        "luma",
        { eventId, sourceEventId },
        "Luma preview failed. Check the server connection and event ownership.",
      ),
    importProfile: (request) =>
      rpc<ProfileImportReceipt>("community_profile_import", {
        p_request: { ...request, snapshot: validateSnapshot(request.snapshot) },
      }),
    profileImports: () =>
      rpc<ProfileImportReceipt[]>("community_profile_imports"),
    eventSpace: (eventId) =>
      rpc<EventSpace>("community_event_space", { p_event_id: eventId }),
    eventNotes: (query) =>
      rpc<EventNotePage>("community_event_notes", { p_query: query }),
    saveEventNote: (note) =>
      rpc<EventNote>("community_event_note_save", { p_note: note }),
    async moderateEventNote(id, revision, hidden) {
      await rpc("community_event_note_moderate", {
        p_id: id,
        p_revision: revision,
        p_hidden: hidden,
      });
    },
    async removeEventNote(id, revision) {
      await rpc("community_event_note_remove", {
        p_id: id,
        p_revision: revision,
      });
    },
    engagement: () => rpc<EngagementState>("community_engagement"),
    engagementCommand: (command) =>
      rpc("community_engagement_command", { p_command: command }),
    engagementAdmin: (action) =>
      invoke(
        "engagement-admin",
        { action },
        "The engagement function failed. Check that it is deployed and its secrets are set.",
      ),
    applyImport: (id) =>
      rpc<ImportReceipt>("community_luma_apply", { p_batch_id: id }),
  };
}
