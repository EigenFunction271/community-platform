import { useOutletContext, useParams } from "react-router";
import {
  EventWorkspace,
  type EventWorkspaceProps,
} from "../EventWorkspace.tsx";

export default function Event() {
  const props = useOutletContext<Omit<EventWorkspaceProps, "eventId">>();
  const { eventId } = useParams();
  return <EventWorkspace key={eventId} eventId={eventId!} {...props} />;
}
