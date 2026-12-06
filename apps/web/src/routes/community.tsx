import { presets, type Preset } from "@openforum/core";
import { useLoaderData } from "react-router";
import { App } from "../App.tsx";
import { defaultConfig } from "../modules.ts";
import type { Platform } from "../platform/contracts.ts";
import { previewPlatform } from "../platform/preview.ts";

// ponytail: the community UI uses browser storage and the browser Supabase
// client, so it renders on the client only. Move reads into server loaders
// once the platform calls run on the server.
let platform: Platform | undefined;

export async function clientLoader() {
  const preset = import.meta.env.VITE_PLATFORM_PRESET ?? "supabase";
  const mode = import.meta.env.VITE_PLATFORM_MODE ?? "preview";
  if (
    !presets.includes(preset as Preset) ||
    !["preview", "connected"].includes(mode)
  )
    return { platform: null };
  if (mode === "preview") return { platform: (platform ??= previewPlatform()) };
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { platform: null };
  if (!platform) {
    const { supabasePlatform } = await import("../platform/supabase.ts");
    platform = supabasePlatform(url, key);
  }
  return { platform };
}
clientLoader.hydrate = true as const;

// One platform client per page load; route changes must not reload it.
export const shouldRevalidate = () => false;

export function HydrateFallback() {
  return (
    <main className="loading" role="status">
      Loading your community…
    </main>
  );
}

export default function Community() {
  // Client loader data is not serialized, so the platform keeps its methods.
  const { platform } = useLoaderData() as Awaited<
    ReturnType<typeof clientLoader>
  >;
  if (!platform) return <SetupError />;
  return <App platform={platform} initial={defaultConfig()} />;
}

function SetupError() {
  return (
    <main className="loading">
      <h1>Finish the backend connection</h1>
      <p>
        Run <code>npm run doctor</code>. It lists missing settings for your
        selected preset.
      </p>
      <p>
        Preview mode needs no provider keys. Use{" "}
        <code>VITE_PLATFORM_MODE=preview</code> to try the wizard.
      </p>
    </main>
  );
}
