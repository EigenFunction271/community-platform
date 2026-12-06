import type { Member, MemberSummary, Profile, ProfileInput, PublicProfile } from "@openforum/core";
import type { EventInput, EventRecord, Registration } from "@openforum/events";
// TODO(modules): this aggregate query/state/command still spans members and
// events. Split it per module once the Platform contract is modular.
export type FeatureQuery = {
  memberAfter: string | null;
  profileAfter: string | null;
  eventAfter: string | null;
  registrationAfter: string | null;
  eventId: string | null;
};
export type FeatureState = {
  me: Member | null;
  profile: Profile | null;
  members: MemberSummary[];
  profiles: PublicProfile[];
  events: EventRecord[];
  registrations: Registration[];
  memberNext: string | null;
  profileNext: string | null;
  eventNext: string | null;
  registrationNext: string | null;
};
export const emptyQuery: FeatureQuery = {
  memberAfter: null,
  profileAfter: null,
  eventAfter: null,
  registrationAfter: null,
  eventId: null,
};
export const emptyFeatures = (): FeatureState => ({
  me: null,
  profile: null,
  members: [],
  profiles: [],
  events: [],
  registrations: [],
  memberNext: null,
  profileNext: null,
  eventNext: null,
  registrationNext: null,
});
export function mergeFeaturePages(pages: FeatureState[]): FeatureState {
  const out = emptyFeatures();
  for (const p of pages) {
    out.me ??= p.me;
    out.profile ??= p.profile;
    out.members.push(...p.members);
    out.profiles.push(...p.profiles);
    out.events.push(...p.events);
    out.registrations.push(...p.registrations);
    out.memberNext ??= p.memberNext;
    out.profileNext ??= p.profileNext;
    out.eventNext ??= p.eventNext;
    out.registrationNext ??= p.registrationNext;
  }
  return out;
}
export type FeatureCommand =
  | { type: "join" }
  | { type: "admit"; memberId: string; status: "active" | "declined" }
  | { type: "invite"; email: string }
  | { type: "profile"; profile: ProfileInput }
  | { type: "event"; event: EventInput }
  | { type: "register" | "checkIn"; eventId: string }
  | { type: "confirm"; registrationId: string; confirmed: boolean }
  | { type: "claimHistory" };
export type FeatureResult = { id: string | null; count: number };
