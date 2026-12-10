import { Navigate } from "react-router";
import { useCommunity } from "../App.tsx";

// No landing page: `/` opens the first member page this community turned on.
const pages = [
  ["engagement", "/engagement"],
  ["events", "/events"],
  ["profiles", "/members"],
] as const;

export default function Home() {
  const { config, owner, saved } = useCommunity();
  if (owner && !saved) return <Navigate to="/setup" replace />;
  if (!owner && !saved?.published)
    return (
      <main className="community-tools">
        <h1>This community is getting ready.</h1>
        <p>The organizers have not published it yet.</p>
      </main>
    );
  const page = pages.find(([id]) => config.modules.includes(id));
  if (page) return <Navigate to={page[1]} replace />;
  return (
    <main className="community-tools">
      <h1>{config.name}</h1>
      <p>{config.description}</p>
    </main>
  );
}
