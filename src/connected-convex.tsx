import { useConvexAuth } from "convex/react";
import { defaultConfig } from "../shared/community.ts";
import { App } from "./App.tsx";
import { ConvexRoot, useConvexPlatform } from "./platform/convex-clerk.tsx";
function Connected() {
  const platform = useConvexPlatform();
  const auth = useConvexAuth();
  if (auth.isLoading)
    return <main className="loading">Checking your account…</main>;
  return <App platform={platform} initial={defaultConfig("convex-clerk")} />;
}
export default function ConnectedConvex() {
  return (
    <ConvexRoot
      url={import.meta.env.VITE_CONVEX_URL}
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
    >
      <Connected />
    </ConvexRoot>
  );
}
