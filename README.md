# Community platform

A community-owned site with a setup wizard, configurable modules, and starter templates. Supabase is the default. Convex with Clerk is the second preset.

This is the first setup foundation. It has real owner-controlled settings persistence for both backends. It is not a complete member management product yet.

## Try the wizard

Use Node 24 or later.

1. Run `npm ci`.
2. Run `npm run setup -- --apply`.
3. Run `npm run dev`.
4. Open the local address shown in the terminal.

The default is a browser-only preview. It needs no provider account. Preview data stays in this browser. It does not deploy a site, create member accounts, or send email.

## Choose your route

| Route                  | Guide                                           |
| ---------------------- | ----------------------------------------------- |
| Nontechnical organizer | [Browser setup](docs/quickstart/human.md)       |
| Coding agent           | [Agent quickstart](docs/quickstart/agent.md)    |
| Supabase               | [Supabase setup](docs/quickstart/supabase.md)   |
| Convex and Clerk       | [Convex setup](docs/quickstart/convex-clerk.md) |

Both presets use the same wizard, validation, templates, and UI. Only the selected preset is connected. Changing the backend of an existing community requires migration.

## Included

- Two templates: Meetup and Show & Tell, and Build group.
- Five wizard steps with a live site preview.
- Community name, description, date language, time zone, colour, membership preference, and editable profile questions.
- Module choices with dependency checks.
- Draft settings, optimistic revision checks, and a separate published copy.
- Verified account and one-use secret checks for owner initialization.
- Non-secret settings download.
- Setup planning, configuration diagnostics, and agent-readable JSON reports.
- Supabase migrations and Convex backend functions.
- Backend permission, domain, CLI, and browser tests.

## Current limits

Module choices currently control settings and displayed site sections. Member profile editing, event administration, project administration, admission workflows, and email delivery are not implemented. The wizard labels these limits. Interface text is English; locale and time zone are saved for date formatting.

Luma, AISEA, and Malaysian.AI have connection cards marked Planned. They make no network calls. There is no guest import, profile import/export, or continuous synchronization yet. Settings download is not a portable member profile.

The setup helper writes local configuration. It does not provision provider accounts or deploy schemas. The guides cover those steps. Connected mode requires the selected backend and authentication configuration.

## Checks

```sh
npm run check
npm test
npm run build
npm run doctor -- --json
```

Browser checks use Playwright. Install its Chromium browser with `npx playwright install chromium`, then run `npm run test:browser`.

`npm run test:sql` creates a temporary Postgres instance. It needs `initdb`, `pg_ctl`, and `psql`. It never connects to a configured community database. The fixture simulates Supabase Auth at the database boundary. It does not test a hosted sign-in flow.

## Project status

See [architecture](docs/architecture.md), [roadmap](docs/roadmap.md), and [deployment](docs/deployment.md).

No distribution license has been selected yet. Keep this repository private until the publishing owner and license are set. The code in this foundation was written for this repo. No private member data or branded assets were copied from the reference products.
