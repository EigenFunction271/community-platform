# Agent working guide

Start with `README.md` and `docs/quickstart/agent.md`.

- Supabase is the only backend. The browser preview mode needs no provider.
- Layout: `apps/web` is the React Router framework-mode app (routes in `apps/web/src/routes.ts`). `packages/core`, `packages/events`, `packages/event-spaces` and `packages/engagement` are versioned `@openforum/*` packages that export TypeScript source. See `docs/architecture.md`.
- A module is a `defineModule()` manifest in its package. Register it in `apps/web/src/modules.ts`, in display order. Keep existing module IDs stable.
- Packages import each other by package name, never by relative path. Core must not import a module package.
- Preserve user changes. Inspect Git status before editing.
- Keep provider SDK imports inside `apps/web/src/platform/` or `supabase/`.
- Keep package code free of provider imports.
- Ask before adding a new production dependency beyond the approved stack.
- Pin package versions and keep `package-lock.json` current.
- Never put server secrets in a `VITE_` variable.
- Keep migrations additive. Never reset an existing database to finish setup.
- Inspect actual CLI help. The installed Supabase CLI can differ from current docs.
- Review Supabase grants, row access, and privileged functions together.
- Never rename or edit an applied migration in `supabase/migrations/`.
- Use synthetic data for tests. Do not read live member rosters to test setup.
- Community settings live in `community.config.json`. Validate with `npm run config:check`, publish with `npm run config:apply`. Do not add an in-browser settings editor.
- Do not turn Planned connectors into misleading enabled controls.
- `npm run setup` configures development files only. It does not deploy.

Run `npm run check`, `npm test`, and `npm run build` after meaningful changes. Run `npm run test:sql` for SQL changes. Run the relevant browser test for setup changes. Browser tests set their own settings with `apps/web/tests/browser/config.ts`, never by editing `community.config.json`.

Report the preset, target, commands run, results, and unverified live steps. Do not claim that configuration diagnostics prove a deployed connection.
