import { SetupWizard, SitePreview, useCommunity } from "../App.tsx";

export default function Setup() {
  const { config, owner, saved } = useCommunity();
  if (owner) return <SetupWizard />;
  return (
    <SitePreview
      config={config}
      example={false}
      published={saved?.published ?? false}
    />
  );
}
