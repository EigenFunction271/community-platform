# Architecture

Each fork is one independent community installation with its own backend, accounts, and owner. There is no central tenant registry or mandatory shared service.

The shared app uses a small Platform contract for access, settings reads, draft and publish writes, owner setup, sign-in, member tools, event spaces, and import preview/apply. Provider SDKs stay in `src/platform/`. The selected connected client loads through a separate browser bundle.

`shared/community.ts` owns template defaults, module dependencies, and frontend/Convex settings validation. Supabase repeats the database trust boundary in SQL. Tests must keep these rules aligned.

Draft and published configurations are separate copies. An owner can read the current draft. A public request sees only the published copy. Every save checks a revision to prevent overwriting another tab's changes.

Profile and event commands enforce current identity, role, and module settings on the backend. Published module settings control member access. Profile answers and imported emails never enter public projections. Members must opt in to each public profile field. Registration, source check-in, local check-in, and organizer confirmation are separate states.

`shared/features.ts` defines the member and event contract. `shared/luma.ts` parses bounded CSV input and fetches bounded API snapshots. Backend-specific storage enforces permissions again. Supabase uses private tables and narrow RPC wrappers. Convex uses indexed queries and validated mutations. Each Convex section has a separate paginated query because one function can paginate only once.

Luma reads run on a Supabase Edge Function or a Convex Node action. The server verifies calendar ownership before staging. Each preview stores owner, event revision, settings revision, and expiry. Apply is atomic and returns a stored receipt on retry. It preserves source IDs and never grants membership or sends mail. There are no scheduled sync jobs.

The preview implementation uses separate browser storage for each preset. It has no real authentication. Connected implementations never fall back to preview when a request fails.

The current owner model has one owner. Additional roles and provider-account handover are later work. Backend identity IDs do not belong in future portable profiles.

Private profile answers keep their original question text. Reordering or replacing community questions does not attach an old answer to a new question. Earlier answers stay visible to the member until they clear them.

`shared/portable.ts` defines the optional version 1 file contract and merge rules. The browser removes unselected fields before an import request. Both backends repeat validation, check current published modules and the current member, then save a private draft and a receipt atomically. The receipt stores provenance labels and chosen field names, not a second copy of profile values. Source labels are unverified.

## Event plans and optional tools

`shared/event-templates.ts` defines six starting formats and the event plan validator. These formats are Build and demo, Discussion and paper club, Creative jam, Hands-on workshop, Hackathon and build programme, and Social gathering and roundtable. `CommunityConfig.eventTemplates` controls which starting formats organizers can select. Missing template settings and older events without a plan remain valid.

An event stores its plan with its existing event payload. The plan contains topic, intended audience, prerequisites, participation guidance, host, cohosts, tool choices, and related event IDs. Applying a template fills empty guidance and suggests only tools permitted by the community modules. It does not change event identity, dates, registration, or attendance.

Projects, readings, and feedback need both the community module and the event tool choice. Projects retain their dependency on Profiles. Readings, Feedback, and Linked sessions depend on Events. Disabling a module restricts access without deleting the stored entries. Existing disabled template or tool metadata can remain on an event during an unrelated edit; it does not grant access to that tool.

Related-session links are explicit and directional. Each plan permits at most 12 distinct other event IDs. Self-links are invalid. The backend checks target events and resolves only those the viewer can read. Non-owner event projections omit raw related IDs. A link does not create a global program, reciprocal link, common registration, or inherited permissions.

## Event-space persistence and permissions

`shared/event-space.ts` defines project, reading, and feedback entries. Supabase stores them in `private.event_notes` and exposes narrow RPC operations for context, paginated reads, saves, moderation, and removal. The additive event-space migration keeps the old settings and event shapes readable. It revokes access to retained implementation helpers so callers cannot bypass the current permission checks.

Convex stores the same entry contract in `eventNotes`. Its queries use indexes for event, kind, audience, and author. Both backends keep a stable author identity, event reference, content, links, audience, revision, and moderation state. Saves check revisions and do not move an existing entry to a different event or tool. Removing or moderating an entry also checks its current revision.

An active member can contribute projects or feedback. The current owner curates readings. A person does not gain contribution access merely by registering. Project and reading entries start Private. Feedback starts visible to Organizers. The owner is the current organizer role; no additional moderator role is introduced.

Private entries are author-only. Organizers entries are visible to their author and the owner. Members entries require active membership or owner access. Public entries still require a readable published event; a public entry does not expose a members-only or draft event. Shared entries from inactive or removed authors are hidden from other regular readers. The owner can still read and moderate shared entries, including hidden ones. These permissions never permit the owner to read another author's Private entry.

Authors can edit their own entries while the normal event, membership, and tool checks permit it. Deletion has a deliberate cleanup exception. A verified author may delete an owned entry with its ID and current revision even after publication, membership, event access, or modules are withdrawn. This operation does not enable listing, reading, editing, or deleting anyone else's content. Editing an entry does not clear its hidden moderation state.

Event entries persist after an event's end date or cancellation. They do not alter registration, check-in, attendance confirmation, or contribution credit. Event project entries are the implemented project feature. A standalone project directory and administration workflow remain future work.

Preview mode keeps these records in browser storage for one synthetic owner. It cannot verify multiple-user permissions. Connected installations use their selected backend and never fall back to preview storage. See [event spaces](event-spaces.md) for organizer-facing instructions and [local verification](testing.md) for the checks.
