# Supabase setup

Supabase is the only backend. This app uses Supabase Auth and protected Postgres functions.

## Configure an empty development project

1. Create an empty Supabase project or use a separate local Supabase stack.
2. Record the target project identifier before running a migration.
3. Apply every file in `supabase/migrations/` in filename order to that target.
4. Put its URL and publishable key in `.env.local`.
5. Set `VITE_PLATFORM_PRESET=supabase` and `VITE_PLATFORM_MODE=connected`.
6. Configure the Supabase Auth site URL and allowed redirect URL to your frontend origin.
7. Enable email sign-in. Configure production SMTP before accepting real members.
8. Run `npm run doctor -- --json`.

Example frontend configuration:

```dotenv
VITE_PLATFORM_PRESET=supabase
VITE_PLATFORM_MODE=connected
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

Only browser-safe publishable keys belong here. A legacy local anon key is accepted by diagnostics for local testing. Secret and service-role keys must never enter frontend variables.

Use the provider SQL editor or the matching CLI migration workflow. Inspect `supabase --version` and `supabase db push --help` first. Supabase CLI v3 changed hosted targeting. This repo's initial `config.toml` was generated with CLI 2.75.0. Do not assume that old flags apply to a newer CLI.

Do not reset an existing database. This migration uses its own private schema and narrow public function names. Review name conflicts before applying it to any nonempty project.

## Establish the owner

1. Run `npm run bootstrap:secret`.
2. Run the contents of `.setup/bootstrap-supabase.sql` in the exact development project.
3. Start the app and sign in through email.
4. Open the verification link in the same browser that requested it. The app updates access after sign-in.
5. Enter the value from `.bootstrap-secret` in the owner setup form.
6. Set `SUPABASE_SECRET_KEY` outside any `VITE_` variable and run `npm run config:apply`. Test anonymous access to the published settings.

The server checks the verified Auth account and the secret hash. Owner claiming is atomic and consumes the stored hash. Another account cannot claim it again.

Privileged helper functions live in the private schema. The public wrappers use invoker permissions. Anonymous users can read only a published configuration. They cannot read private tables or bootstrap an owner.

See the [official React quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/reactjs), [passwordless sign-in guide](https://supabase.com/docs/guides/auth/auth-email-passwordless), and [API access guide](https://supabase.com/docs/guides/api/securing-your-api).

## Member tools and Luma

Publish settings before accepting members. The saved membership rule controls open, approval, or invitation-only admission. Members keep private drafts and choose their public fields. Owners manage events and confirm attendance.

Follow the [Luma guide](../luma.md) for CSV import and server API configuration. Follow [local verification](../testing.md) to test actual Supabase email sign-in. The isolated local stack uses ports `55321` onward. Hosted SMTP and a live Luma key remain separate checks.

## Portable profiles

Apply the portable member profiles migration with the other migrations. Enable Profiles and Profile exchange, then publish settings. The two authenticated RPCs import only into the current member and return only that member's receipt history. No central connector key or additional Edge Function is needed. Follow [portable profiles](../portable-profiles.md).
