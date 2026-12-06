# OpenForum todo

Plan: https://claude.ai/artifact/JpvMKVw6ekXqCVnvYk44zc
Branches for the current work: `refactor/packages`, then `migrate/react-router` on top (local, not pushed)

Legend: `[x]` done · `[~]` in progress · `[ ]` not started

## Decisions

- [x] Refactor this repo in place (no fresh repo)
- [x] Core and modules ship as versioned packages
- [x] Web framework: React Router 7 in framework mode
- [x] Supabase is the only backend
- [ ] Docker path: self-hosted Supabase, or plain Postgres with a lighter auth library
- [ ] Email provider default (Resend or Postmark) and bring-your-own-account
- [ ] Forum module, or a connector to WhatsApp / Discord / Telegram instead
- [ ] First concrete use case for "personalised engagement"
- [ ] Open Badges 3.0 from the start, or simpler signed JSON (JWS) first
- [ ] Third community outside our own network

## Phase 0: Reset (~2 weeks)

- [x] npm workspaces: `apps/web` plus `packages/*`
- [x] `@openforum/core`: config, appearance, members and profiles, portable format, `defineModule()` manifest type
- [x] Module registry built from manifests, replacing the hard-coded `modules` record
- [x] `@openforum/events`: events, registrations, check-in, templates, linked sessions, `adapters/luma`
- [x] `@openforum/event-spaces`: projects, readings, feedback entries
- [x] Split `shared/features.ts` into member and event parts
- [x] Remove Convex and Clerk: `convex/`, Clerk client, preset, quickstart, tests, dependencies
- [x] Simplify the `Platform` contract to Supabase only
- [x] Update `AGENTS.md`, README and `docs/architecture.md` for the new layout
- [x] `npm run check`, `npm test` and `npm run test:browser` pass
- [ ] Review the branch and merge to main
- [ ] Remove browser preview mode and replace it with a seeded local Supabase
- [ ] Plan how module migrations live in their packages without renaming applied migrations

## Phase 1: Core and events (~6 weeks)

Gate: Malaysian.AI runs a real event on it.

- [x] Move `apps/web` to React Router 7 framework mode (server routes, loaders, actions). Uses v8.5.3, the current stable; loaders and actions still to adopt
- [ ] Three surfaces with their own layouts: public site, member app, admin console
- [ ] Real routes: one URL per event, with space, attendees and import as tabs
- [ ] Design system: shadcn/ui-style components on Tailwind, owned in the repo
- [ ] Theme tokens file plus 3 or 4 presets; logo and optional cover image
- [ ] Replace the six photo themes (keep the photos as sample covers)
- [ ] Copy pass: at most one line of help per form
- [ ] Core roles: owner, admin, moderator, member, guest, with capabilities from module manifests
- [ ] Owner handover
- [ ] Core activity log (append-only)
- [ ] Profiles with per-field visibility (private, members, public)
- [ ] Luma import moved into the admin console only
- [ ] `create-openforum` CLI (replaces `scripts/setup.ts`), links Supabase and Vercel
- [ ] First-run wizard as its own flow, claimed with the bootstrap secret
- [ ] Deploy Malaysian.AI on it and run one real event

## Phase 2: Own the audience (~4 weeks)

Gate: AISEA goes live from the docs without hands-on help.

- [ ] Core email transport: provider adapter, templates, suppression list, delivery log
- [ ] Mailing list module: lists, subscriptions, campaigns, unsubscribe
- [ ] Onboarding module: welcome flow, profile questions, first actions
- [ ] Core moderation: reports, hide, suspend, audit trail for every module
- [ ] Full admin console: members, approvals, events admin, imports, mail, settings
- [ ] Member deletion and data export
- [ ] Install docs and per-module `AGENTS.md` recipes ("add a profile field", "add a page")
- [ ] `custom/` folder for local overrides
- [ ] AISEA installs it

## Phase 3: Trust layer (~4 weeks)

Gate: a member moves a verified profile between Malaysian.AI and AISEA.

- [ ] Per-install signing keys with rotation (`core.keys`)
- [ ] Serve `/.well-known/did.json` (`did:web` per install)
- [ ] Badge types declared in module manifests (member since, attended, spoke, shipped, organised)
- [ ] Issue and revoke signed badges (`core.credentials_issued`)
- [ ] Trust list in the admin console (`core.trusted_issuers`)
- [ ] Profile bundle v2: selected fields plus chosen badges, replacing unsigned v1 JSON
- [ ] Import with signature checks and three states: trusted, unknown issuer, failed
- [ ] Drop the closed source list (`community-platform | aisea | malaysian-ai`)

## Phase 4: Grow (ongoing)

- [ ] Forum module, or a chat connector
- [ ] Engagement module: personalised digests and nudges from the activity log
- [ ] Publish versioned packages (`@openforum/core`, modules) to npm
- [ ] `npx openforum upgrade`: bump packages, run new migrations, print a changelog
- [ ] Docker path (`docker compose up`) and documented `pg_dump` backups
- [ ] Link-based profile exchange (v3) between installs
- [ ] Onboard a third community outside our own network
