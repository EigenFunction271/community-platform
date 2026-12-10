import { useCommunity } from "../App.tsx";
import { Engagement } from "../Engagement.tsx";

export default function EngagementRoute() {
  const { access, authRevision } = useCommunity();
  if (!access.signedIn)
    return (
      <main className="community-tools">
        <h1>Working on</h1>
        <p>Sign in to see community updates.</p>
      </main>
    );
  return <Engagement key={authRevision} />;
}
