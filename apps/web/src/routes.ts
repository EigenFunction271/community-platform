import {
  index,
  layout,
  route,
  type RouteConfig,
} from "@react-router/dev/routes";

export default [
  // Server-only resource route. Phase 3 serves the install's did:web document.
  route(".well-known/did.json", "routes/did.ts"),
  layout("routes/community.tsx", [
    index("routes/home.tsx"),
    route("setup", "routes/setup.tsx"),
    route("members", "routes/members.tsx"),
    route("profile", "routes/profile.tsx"),
    route("membership", "routes/membership.tsx"),
    route("engagement", "routes/engagement.tsx"),
    route("events", "routes/events.tsx", [
      route(":eventId", "routes/event.tsx"),
    ]),
  ]),
] satisfies RouteConfig;
