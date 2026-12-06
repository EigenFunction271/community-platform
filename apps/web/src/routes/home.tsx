import { Navigate } from "react-router";
import { SitePreview, useCommunity } from "../App.tsx";

export default function Home() {
  const { config, owner, saved, platform } = useCommunity();
  // A new owner starts in setup, as before routes existed.
  if (owner && !saved) return <Navigate to="/setup" replace />;
  return (
    <SitePreview
      config={config}
      example={owner && platform.mode === "preview"}
      published={saved?.published ?? false}
    />
  );
}
