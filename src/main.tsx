import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { defaultConfig, presets, type Preset } from "../shared/community.ts";
import { previewPlatform } from "./platform/preview.ts";
import { App } from "./App.tsx";
import "./style.css";
import "./tools.css";

const ConvexApp = lazy(() => import("./connected-convex.tsx"));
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
        platform={previewPlatform(preset as Preset)}
        initial={defaultConfig(preset as Preset)}
      />
    );
  const missing =
    preset === "supabase"
      ? !import.meta.env.VITE_SUPABASE_URL ||
        !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
      : !import.meta.env.VITE_CONVEX_URL ||
        !import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  if (missing) return <SetupError />;
  return (
    <Suspense
      fallback={<main className="loading">Connecting to your community…</main>}
    >
      {preset === "supabase" ? <SupabaseApp /> : <ConvexApp />}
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
