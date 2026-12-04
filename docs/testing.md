# Local verification

Use synthetic accounts and a separate development stack. Never reset a database that contains community data.

## Fast checks

1. Run `npm run check`.
2. Run `npm test`.
3. Run `npm run build`.
4. Run `npm run test:sql` for the Postgres permission checks.
5. Run `npm run test:browser` for the browser preview checks.

The SQL runner creates and removes a temporary Postgres instance. It simulates Auth claims at the SQL boundary. It does not use `.env.local` or a configured community database.

## Supabase email sign-in

This test uses actual local Supabase Auth, PostgREST, email capture, and browser sessions. It keeps the test owner for repeat runs. Each run creates a new synthetic member and event.

1. Install Docker, the Supabase CLI, Postgres tools, and Playwright Chromium.
2. Inspect `supabase/config.toml`. This repo uses ports `55321` onward to avoid the usual local ports.
3. Run `supabase start` for this project. A first start applies all migrations.
4. Create `.setup` if it does not exist.
5. Save `supabase status -o json` to `.setup/supabase-status.json`. Protect this file. It includes local server keys.
6. Run `npm run test:supabase`.

The test refuses a target other than `http://127.0.0.1:55321`. It also checks the database host and refuses to overwrite a different owner. `.setup/supabase-e2e.json` keeps the synthetic owner and bootstrap secret. Both files are gitignored. The browser server runs on port `5174` and uses the isolated stack's browser-safe key.

The test opens the email verification link in the same browser that requested it. This verifies the PKCE flow, which binds the email link to that browser. It checks session persistence, owner isolation, profile privacy, event registration, separate attendance confirmation, reviewed CSV import, history claiming, sign-out, and rejection of a consumed link.

The test captures messages in local Mailpit. It sends no external email. Hosted email delivery, production redirect configuration, and a live Luma key need separate verification on the selected deployment.

To include Edge Function permission checks, serve the local `luma` function with a `.setup/luma-functions.env` containing only `COMMUNITY_ALLOWED_ORIGIN=http://127.0.0.1:5174`. Run `TEST_LUMA_EDGE=1 npm run test:supabase`. The test checks member rejection and an owner request that stops at the missing server key. It does not contact Luma.
