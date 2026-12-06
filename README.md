# Community platform

A starter that each community lead can fork and run as an independent site. Each fork owns its hosting, accounts, database, and module choices. There is no central service to join. Supabase is the backend.

The current build includes owner settings, member profiles, admission, event templates, saved event spaces, selected-field profile snapshots, and reviewed Luma imports. It is an early development release.

![Community setup with six generated cover styles](docs/images/setup-desktop.webp)

## Try the wizard

Use Node 24 or later.

1. Run `npm ci`.
2. Run `npm run setup -- --apply`.
3. Run `npm run dev`.
4. Open the local address shown in the terminal.

The default is a browser-only preview. It needs no provider account. Preview data stays in this browser. It does not deploy a site, create member accounts, or send email.

## Choose your route

| Route                  | Guide                                         |
| ---------------------- | --------------------------------------------- |
| Nontechnical organizer | [Browser setup](docs/quickstart/human.md)     |
| Coding agent           | [Agent quickstart](docs/quickstart/agent.md)  |
| Supabase               | [Supabase setup](docs/quickstart/supabase.md) |

## Repository layout

npm workspaces hold the app and the versioned packages:

| Path                      | Package                   | Contents                                                                                            |
| ------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------- |
| `apps/web`                | `@openforum/web` (private) | Vite React app, Supabase and preview platform clients, browser tests                               |
| `packages/core`           | `@openforum/core`         | Community config, appearance, members and profiles, portable profile format, module manifest type  |
| `packages/events`         | `@openforum/events`       | Events, registrations, event templates, linked sessions, Luma importer (`@openforum/events/adapters/luma`) |
| `packages/event-spaces`   | `@openforum/event-spaces` | Project, reading, and feedback entries                                                              |
| `supabase/`               |                           | Migrations, seed, and the `luma` Edge Function                                                      |
| `scripts/`                |                           | Setup, doctor, verification, and SQL test helpers                                                   |

Packages export TypeScript source with no build step. Each package declares its modules with `defineModule()`. The web app assembles them into a registry in `apps/web/src/modules.ts`. See [architecture](docs/architecture.md).

## Included

- Two community setup templates: Meetup and Show & Tell, and Build group.
- Six selectable visual styles with generated landscape and studio covers, a live preview, and saved appearance settings. See [visual styles](docs/visual-styles.md).
- Five wizard steps with a live site preview.
- Community name, description, date language, time zone, colour, membership preference, and editable profile questions.
- Module choices with dependency checks.
- Draft settings, optimistic revision checks, and a separate published copy.
- Verified account and one-use secret checks for owner initialization.
- Non-secret settings download.
- Setup planning, configuration diagnostics, and agent-readable JSON reports.
- Open, approval, and invitation-only membership.
- Private profile drafts and member-selected public fields.
- Published events, registration, check-in, and organizer confirmation.
- Six editable event templates: Build and demo, Discussion and paper club, Creative jam, Hands-on workshop, Hackathon and build programme, and Social gathering and roundtable.
- Community module switches and separate tool choices for each event.
- Directional links to at most 12 related sessions, with separate access and registration rules.
- Saved event project entries, owner-curated readings, and feedback that remain after the event ends.
- Author-selected entry audiences, author editing and removal, and owner moderation of shared entries.
- Reviewed Luma CSV and calendar API imports with repeat-safe apply.
- Optional selected-field JSON export and private snapshot import.
- File connectors for updated AISEA and Malaysian.AI source installations.
- Supabase migrations and the Luma Edge Function.
- Backend permission, domain, CLI, and browser tests.

## Current limits

Members can save private profiles and publish selected fields. Owners can approve membership, publish events, and confirm attendance. Luma CSV imports and server API reads use a preview and apply workflow. See the [Luma guide](docs/luma.md).

Project entries currently belong to event spaces. A standalone project directory and project administration remain planned. Email delivery also remains planned. See [event spaces](docs/event-spaces.md) for template choices, module dependencies, and entry access rules. Adding an entry never confirms attendance or grants contribution credit.

Private event entries remain author-only, including against owner access. Shared entries from inactive or removed members stay out of regular reader views. The owner can still review and moderate shared content. A verified author can delete their own entry with its ID and current revision after event access, membership, or modules are withdrawn. This cleanup permission does not restore read or edit access.

Profile exchange uses member-selected files, with no central broker or automatic sync. AISEA and Malaysian.AI source installations need their export updates before members can download a compatible snapshot. See [portable profiles](docs/portable-profiles.md). Settings download is separate from member profile export. Interface text is English. Locale and time zone control date formatting.

The current role model has one owner. Luma imports support up to 200 guests per batch. API reads are manual. Production use still needs deployment checks, a retention process for expired previews, and backup and restore procedures.

The setup helper writes local configuration. It does not provision provider accounts or deploy schemas. The guides cover those steps. Connected mode requires Supabase and Supabase Auth configuration.

## Checks

```sh
npm run check
npm test
npm run build
npm run doctor -- --json
```

Browser checks use Playwright. Install its Chromium browser with `npx playwright install chromium`, then run `npm run test:browser`.

`npm run test:sql` creates a temporary Postgres instance. It needs `initdb`, `pg_ctl`, and `psql`. It never connects to a configured community database. The fixture simulates Supabase Auth at the database boundary. It does not test a hosted sign-in flow.

`npm run test:supabase` tests actual local Supabase email sign-in and the member, event, event-space, CSV, and selected-field profile import paths. See [local verification](docs/testing.md) for the isolated stack setup. Local checks do not establish a hosted deployment.

## Project status

See [architecture](docs/architecture.md), [roadmap](docs/roadmap.md), and [deployment](docs/deployment.md).

The code and bundled assets are available under the [MIT license](LICENSE). Fork the repo and run your own community installation. The generated covers are included locally and need no image-service account. No private member data or branded assets were copied from the reference products.
