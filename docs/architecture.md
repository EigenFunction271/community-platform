# Architecture

The shared app uses a small Platform contract for access, settings reads, draft and publish writes, owner setup, sign-in, member tools, and import preview/apply. Provider SDKs stay in `src/platform/`. The selected connected client loads through a separate browser bundle.

`shared/community.ts` owns template defaults, module dependencies, and frontend/Convex settings validation. Supabase repeats the database trust boundary in SQL. Tests must keep these rules aligned.

Draft and published configurations are separate copies. An owner can read the current draft. A public request sees only the published copy. Every save checks a revision to prevent overwriting another tab's changes.

Profile and event commands enforce current identity, role, and module settings on the backend. Published module settings control member access. Profile answers and imported emails never enter public projections. Members must opt in to each public profile field. Registration, source check-in, local check-in, and organizer confirmation are separate states.

`shared/features.ts` defines the member and event contract. `shared/luma.ts` parses bounded CSV input and fetches bounded API snapshots. Backend-specific storage enforces permissions again. Supabase uses private tables and narrow RPC wrappers. Convex uses indexed queries and validated mutations. Each Convex section has a separate paginated query because one function can paginate only once.

Luma reads run on a Supabase Edge Function or a Convex Node action. The server verifies calendar ownership before staging. Each preview stores owner, event revision, settings revision, and expiry. Apply is atomic and returns a stored receipt on retry. It preserves source IDs and never grants membership or sends mail. There are no scheduled sync jobs.

The preview implementation uses separate browser storage for each preset. It has no real authentication. Connected implementations never fall back to preview when a request fails.

The current owner model has one owner. Additional roles and provider-account handover are later work. Backend identity IDs do not belong in future portable profiles.

Private profile answers keep their original question text. Reordering or replacing community questions does not attach an old answer to a new question. Earlier answers stay visible to the member until they clear them.

Each fork is one independent community installation. Backends do not contain a central tenant registry. `shared/portable.ts` defines the optional version 1 file contract and merge rules. The browser removes unselected fields before an import request. Both backends repeat validation, check current published modules and the current member, then save a private draft and a receipt atomically. The receipt stores provenance labels and chosen field names, not a second copy of profile values. Source labels are unverified.
