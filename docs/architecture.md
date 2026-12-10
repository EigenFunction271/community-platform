# Architecture

Each fork is one independent community installation with its own backend, accounts, and owner. There is no central tenant registry or mandatory shared service.

## Layout

The repo is an npm workspace. `apps/web` is a React Router framework-mode app built with Vite. Shared rules live in versioned packages that export TypeScript source through `package.json` `exports`, with no build step:

- `@openforum/core` (`packages/core`): community config and validation, members and profiles, the portable profile format, validation helpers, and the module manifest type and registry. It also declares the Profiles, Community email, and Profile exchange modules. Core never imports a module package.
- `@openforum/events` (`packages/events`): events, registrations, event templates and plans, and the Events and Linked sessions modules. The Luma importer is at `@openforum/events/adapters/luma`.
- `@openforum/event-spaces` (`packages/event-spaces`): project, reading, and feedback entries, and their modules.
- `@openforum/engagement` (`packages/engagement`): the Engagement module and its chat connector modules, activity types, similar-member ranking, chat command parsing, and the WhatsApp export parser. See [engagement](engagement.md).

`supabase/` stays at the repository root. The `luma` Edge Function resolves the packages through `supabase/functions/luma/deno.json`.

## Module manifests

Each module is a `defineModule()` manifest: `id`, `title`, `description`, `dependsOn`, and an optional `stage` line for setup. `settings` lets a module own community config fields: `keys`, `defaults()`, and `validate()`. The Events module owns `eventTemplates` this way. `permissions`, `activityTypes`, and `badgeTypes` are placeholders for later roles, activity, and badges.

`createRegistry()` takes manifests in display order. It rejects duplicate IDs, unknown dependencies, dependency cycles, and settings fields that clash with core or another module. `apps/web/src/modules.ts` assembles the registry and binds `defaultConfig`, `validateConfig`, and `toggleModule` to it. Module IDs and their order match the earlier hard-coded list, so stored settings stay valid. `registry.enabled(config)` lists a community's enabled modules.

## Routes

`apps/web/src/routes.ts` declares the routes. `react-router.config.ts` keeps server rendering on and uses `src` as the app directory.

| URL                     | Route module         | Screen                                                  |
| ----------------------- | -------------------- | ------------------------------------------------------- |
| `/`                     | `routes/home.tsx`    | No landing page. Opens the first enabled member page (Working on, Events, then Members). A new owner with no saved settings goes to `/setup`. |
| `/setup`                | `routes/setup.tsx`   | Site setup (owner): read-only list of modules and integrations from `community.config.json` |
| `/members`              | `routes/members.tsx` | Member directory                                        |
| `/profile`              | `routes/profile.tsx` | My profile and profile exchange                         |
| `/membership`           | `routes/membership.tsx` | Membership review (owner)                            |
| `/events`               | `routes/events.tsx`  | Events list, event editing, and Luma import             |
| `/events/:eventId`      | `routes/event.tsx`   | The event's space, nested under the events list         |
| `/.well-known/did.json` | `routes/did.ts`      | Server resource route. Returns 404 until phase 3 adds `did:web`. |

`routes/community.tsx` is the layout for every page. Its `clientLoader` picks the preview or Supabase platform once per page load, so the community UI renders in the browser; the server sends the HTML shell and a loading state. `App.tsx` holds the shared layout state and passes it to route modules with `useCommunity()` (outlet context). Leaving a page with an unsaved event entry is blocked with `useBlocker`. Platform calls still run in the browser. Moving reads and writes into server loaders and actions is later work.

## Platform contract

The app uses a small Platform contract for access, settings reads, owner setup, sign-in, member tools, event spaces, and import preview/apply. Provider SDKs stay in `apps/web/src/platform/`. Supabase is the only connected backend; it loads through a separate browser bundle. The aggregate member and event feature query in `apps/web/src/platform/features.ts` still spans modules and should be split per module later.

`@openforum/core` validates settings in the browser. Supabase repeats the database trust boundary in SQL. Tests must keep these rules aligned.

Settings live in `community.config.json`. `npm run config:check` validates it with the same core validator the app uses. `npm run config:apply` publishes it with the project's secret key through `community_apply_config`, which only the service role can call; the database validates it again. Preview mode reads the file directly. The owner's older `community_save` function remains in the database for compatibility, but the app no longer calls it. A public request sees only the published copy.

Profile and event commands enforce current identity, role, and module settings on the backend. Published module settings control member access. Profile answers and imported emails never enter public projections. Members must opt in to each public profile field. Registration, source check-in, local check-in, and organizer confirmation are separate states.

`@openforum/core` defines the member and profile contract and `@openforum/events` the event contract. The Luma adapter parses bounded CSV input and fetches bounded API snapshots. Supabase enforces permissions again with private tables and narrow RPC wrappers.

Luma reads run on a Supabase Edge Function. The server verifies calendar ownership before staging. Each preview stores owner, event revision, settings revision, and expiry. Apply is atomic and returns a stored receipt on retry. It preserves source IDs and never grants membership or sends mail. There are no scheduled sync jobs.

The preview implementation uses browser storage. It has no real authentication. Connected implementations never fall back to preview when a request fails.

The current owner model has one owner. Additional roles and provider-account handover are later work. Backend identity IDs do not belong in future portable profiles.

Private profile answers keep their original question text. Reordering or replacing community questions does not attach an old answer to a new question. Earlier answers stay visible to the member until they clear them.

`packages/core/src/portable.ts` defines the optional version 1 file contract and merge rules. The browser removes unselected fields before an import request. The backend repeats validation, check current published modules and the current member, then save a private draft and a receipt atomically. The receipt stores provenance labels and chosen field names, not a second copy of profile values. Source labels are unverified.

## Event plans and optional tools

`packages/events/src/event-templates.ts` defines six starting formats and the event plan validator. These formats are Build and demo, Discussion and paper club, Creative jam, Hands-on workshop, Hackathon and build programme, and Social gathering and roundtable. `CommunityConfig.eventTemplates` controls which starting formats organizers can select. Missing template settings and older events without a plan remain valid.

An event stores its plan with its existing event payload. The plan contains topic, intended audience, prerequisites, participation guidance, host, cohosts, tool choices, and related event IDs. Applying a template fills empty guidance and suggests only tools permitted by the community modules. It does not change event identity, dates, registration, or attendance.

Projects, readings, and feedback need both the community module and the event tool choice. Projects retain their dependency on Profiles. Readings, Feedback, and Linked sessions depend on Events. Disabling a module restricts access without deleting the stored entries. Existing disabled template or tool metadata can remain on an event during an unrelated edit; it does not grant access to that tool.

Related-session links are explicit and directional. Each plan permits at most 12 distinct other event IDs. Self-links are invalid. The backend checks target events and resolves only those the viewer can read. Non-owner event projections omit raw related IDs. A link does not create a global program, reciprocal link, common registration, or inherited permissions.

## Event-space persistence and permissions

`packages/event-spaces/src/event-space.ts` defines project, reading, and feedback entries. Supabase stores them in `private.event_notes` and exposes narrow RPC operations for context, paginated reads, saves, moderation, and removal. The additive event-space migration keeps the old settings and event shapes readable. It revokes access to retained implementation helpers so callers cannot bypass the current permission checks.

The backend keeps a stable author identity, event reference, content, links, audience, revision, and moderation state. Saves check revisions and do not move an existing entry to a different event or tool. Removing or moderating an entry also checks its current revision.

An active member can contribute projects or feedback. The current owner curates readings. A person does not gain contribution access merely by registering. Project and reading entries start Private. Feedback starts visible to Organizers. The owner is the current organizer role; no additional moderator role is introduced.

Private entries are author-only. Organizers entries are visible to their author and the owner. Members entries require active membership or owner access. Public entries still require a readable published event; a public entry does not expose a members-only or draft event. Shared entries from inactive or removed authors are hidden from other regular readers. The owner can still read and moderate shared entries, including hidden ones. These permissions never permit the owner to read another author's Private entry.

Authors can edit their own entries while the normal event, membership, and tool checks permit it. Deletion has a deliberate cleanup exception. A verified author may delete an owned entry with its ID and current revision even after publication, membership, event access, or modules are withdrawn. This operation does not enable listing, reading, editing, or deleting anyone else's content. Editing an entry does not clear its hidden moderation state.

Event entries persist after an event's end date or cancellation. They do not alter registration, check-in, attendance confirmation, or contribution credit. Event project entries are the implemented project feature. A standalone project directory and administration workflow remain future work.

Preview mode keeps these records in browser storage for one synthetic owner. It cannot verify multiple-user permissions. Connected installations use Supabase and never fall back to preview storage. See [event spaces](event-spaces.md) for organizer-facing instructions and [local verification](testing.md) for the checks.

## Engagement and chat connectors

`supabase/migrations/20261206140000_engagement.sql` adds four private tables:

- `private.activity`: an append-only log with source, kind (`verified`, `self_reported`, `inferred`) and visibility.
- `private.chat_links`: one linked account per member and source.
- `private.link_codes`: hashed one-time codes.
- `private.chat_inbox`: messages waiting to be summarised.

Members call `community_engagement` and `community_engagement_command`. The webhooks and `engagement-admin` use service-role-only wrappers (`community_chat_link`, `community_chat_ingest`, `community_engagement_inbox`, `community_engagement_infer`, `community_whatsapp_recipients`) after they check the platform's signature or the owner's session. The database drops messages from unlinked or inactive senders and from disabled connectors. Inferred signals start private. Provider calls (Telegram, Discord, Meta Graph, Anthropic or OpenAI) stay in `supabase/functions/`. See [engagement](engagement.md).
