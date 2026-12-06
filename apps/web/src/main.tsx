import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { presets, type Preset } from "@openforum/core";
import { defaultConfig } from "./modules.ts";
import { previewPlatform } from "./platform/preview.ts";
import { App } from "./App.tsx";
import "./style.css";
import "./tools.css";

const SupabaseApp = lazy(() => import("./connected-supabase.tsx"));
const preset = import.meta.env.VITE_PLATFORM_PRESET ?? "supabase";
const mode = import.meta.env.VITE_PLATFORM_MODE ?? "preview";
function Entry() {
  if (
    !presets.includes(preset as Preset) ||
    !["preview", "connected"].includes(mode)
  )
    return <SetupError />;
  if (mode === "preview")
    return (
      <App
        platform={previewPlatform()}
        initial={defaultConfig()}
      />
    );
  if (
    !import.meta.env.VITE_SUPABASE_URL ||
    !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  )
    return <SetupError />;
  return (
    <Suspense
      fallback={<main className="loading">Connecting to your community…</main>}
    >
      <SupabaseApp />
    </Suspense>
  );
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
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
);
