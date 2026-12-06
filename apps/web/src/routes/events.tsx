import { useParams } from "react-router";
import { ToolsRoute } from "../CommunityTools.tsx";

// The event list stays mounted while /events/:eventId opens a space below it.
export default function Events() {
  return <ToolsRoute view="events" eventId={useParams().eventId ?? null} />;
}
