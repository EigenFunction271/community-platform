# Agent quickstart

Each community lead forks this repo and operates a separate site, backend, and sign-in setup. Do not add a shared tenant service or require registration with the repo owner.

The goal is a working local community site, followed by an explicitly selected backend connection. The default preset is Supabase. The default mode is local preview.

## Local preview

1. Read `AGENTS.md` and inspect `git status --short`.
2. Verify Node 24 or later.
3. Run `npm ci`.
4. Run `npm run setup -- --preset=supabase --environment=development --plan`.
5. Run `npm run setup -- --preset=supabase --environment=development --apply`.
6. Run `npm run doctor -- --json`.
7. Run `npm run check` and `npm test`.
8. Run `npm run dev` and open its local address.
9. Choose a visual style and a community structure. Edit the name, save a draft, and reload. Confirm that the selected style and image remain.
10. Save a local preview. Confirm that the interface says no site was deployed.

Expected diagnostics include `state: "preview_ready"`, `preset: "supabase"`, and `liveConnectionVerified: false`.

## Connected backend

1. Choose an empty development project. Record its exact identifier.
2. Follow `supabase.md` or `convex-clerk.md` in this directory.
3. Put only the selected provider's browser-safe values in `.env.local`.
4. Run `npm run setup -- --mode=connected --apply`.
5. Run `npm run doctor -- --json`.
6. Deploy the backend schema and functions through the provider's supported tools.
7. Configure verified sign-in and allowed frontend URLs.
8. Run `npm run bootstrap:secret`.
9. Apply the backend hash on the exact selected target.
10. Sign in, enter the secret from `.bootstrap-secret`, and claim owner access.
11. Save a draft. Verify that an anonymous browser cannot read it.
12. Publish settings. Verify that a separate anonymous browser can see the published version.
13. Edit and save a new draft. Verify that the anonymous browser still sees the published copy.

`configuration_ready` means the required frontend variables pass local checks. It does not mean a schema was deployed or sign-in was tested.

## Resuming and reporting

The helper preserves existing environment lines and reuses a matching preset. A repeated run does not create external resources. `.setup/state.json` records local steps and pending provider steps. It does not claim those provider steps completed automatically.

Do not switch a configured checkout to another preset. Use a new checkout for comparison. Live switching needs a migration procedure.

When login or access is missing, report `needs_user_action`, the target, the exact missing step, and the work already done. Do not guess credentials or create a second project to bypass a failed login.

A completion report must distinguish local checks from live checks. Include the app URL, preset, mode, template, enabled modules, and remaining steps. Never include tokens, key values, or the bootstrap secret.

Provider MCP tools are optional. Scope them to the selected development project. The app's member profile connectors are separate from developer MCP access.

## Member and event verification

1. Publish settings with Profiles and Events enabled.
2. Sign in from a separate browser as a synthetic member.
3. Join under the configured admission rule.
4. Save a private profile. Confirm that anonymous reads exclude it.
5. Publish selected fields. Confirm that private answers remain absent.
6. Create a published event as owner. Register and check in as the member.
7. Confirm attendance as owner. A check-in alone must not confirm it.
8. Preview a synthetic Luma CSV. Confirm that the roster is unchanged.
9. Apply the preview twice. Confirm that no duplicate records appear.
10. Follow [local verification](../testing.md) for automated Supabase sign-in checks.

The Luma API needs separate server configuration. AISEA and Malaysian.AI file exchange requires the export update on each source installation. See [portable profiles](../portable-profiles.md). Do not report a source update as deployed because its code exists.

## Event template and space verification

1. Follow [event spaces](../event-spaces.md) to review the six templates and module dependencies.
2. In setup, select the event templates available to organizers.
3. Enable Events and the optional Projects, Linked sessions, Readings, or Feedback modules needed for the test.
4. Publish the settings on a synthetic development installation.
5. Create an event with **Event template** and **Apply template defaults**.
6. Verify that applying defaults preserves edited metadata and enables only tools permitted by community settings.
7. Save explicit related-session links. Verify the 12-link limit, duplicate rejection, self-link rejection, and each target's access rules.
8. Use **Open event space** and **Save event entry** to create synthetic projects, readings, and feedback.
9. Verify Private, Organizers, Members, and Public reads from separate sessions. The owner must not read another member's Private entry.
10. Verify author editing and removal. Verify owner reading curation and permitted public moderation.
11. Verify that entries remain after the event ends and add no registration, check-in, or attendance confirmation.
12. Disable a relevant module. Verify backend enforcement as well as the displayed controls.

Related-session links are directional. They do not create a global program, shared registration, or a cross-community connector. Existing settings and events without the new template fields must remain readable. Run `npm run check`, `npm test`, `npm run build`, and the relevant SQL and browser checks. Report the selected preset and target. Do not use real rosters for these checks.

## Verify an independent profile exchange

1. Enable Profiles and Profile exchange, then publish settings on two test installations.
2. Export selected fields from one synthetic member.
3. Join the other community with its own account and admission rules.
4. Read the snapshot locally and choose a subset of its fields.
5. Review the selected payload and apply it to a private draft.
6. Verify that unselected fields never enter the import request.
7. Verify that the source profile and target membership stay unchanged.
8. Verify that an anonymous session cannot read the imported draft or receipt.

There is no shared account identifier, required central endpoint, or cross-community service key in this flow.
