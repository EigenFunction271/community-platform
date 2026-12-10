# Agent quickstart

Each community lead forks this repo and operates a separate site, backend, and sign-in setup. Do not add a shared tenant service or require registration with the repo owner.

The goal is a working local community site, followed by an explicitly selected backend connection. The default preset is Supabase. The default mode is local preview.

There is no landing page or theme to design. A community is the modules it turns on and the integrations it connects. Your job is to pick those with the organizer, configure them, and verify them.

## Start here

Ask the organizer these questions before running anything:

1. What is the community called, and what brings members together? (name and description)
2. Can anyone join, or does an organizer approve or invite members? (membership)
3. Which of the modules below do they want? Start small. Modules can be turned on later.
4. Which integrations do they already use? Each one needs an account or keys that the organizer controls.

| Module | ID | Turn on when | Guide |
| --- | --- | --- | --- |
| Member profiles | `profiles` | Almost always. Most modules need it | [portable profiles](../portable-profiles.md) |
| Events and participation | `events` | The community meets | [event spaces](../event-spaces.md) |
| Projects, Readings, Event feedback, Linked sessions | `projects`, `readings`, `feedback`, `sessions` | Events keep a record: demos, papers, feedback, series | [event spaces](../event-spaces.md) |
| Profile exchange | `profile-exchange` | Members come from or go to AISEA, Malaysian.AI or another install | [portable profiles](../portable-profiles.md), [protocol draft](../protocol.md) |
| Engagement | `engagement` | The community wants "who's working on what" | [engagement](../engagement.md) |
| Community email | `email` | Planned. Do not present it as working | |

| Integration | Module | Organizer provides | Guide |
| --- | --- | --- | --- |
| Luma | `events` | Luma API key, or CSV exports | [Luma](../luma.md) |
| Telegram | `telegram` | A bot from @BotFather | [engagement](../engagement.md#telegram) |
| Discord | `discord` | A Discord application | [engagement](../engagement.md#discord) |
| WhatsApp check-in | `whatsapp-checkin` | A Meta business number and an approved template | [engagement](../engagement.md#whatsapp-check-in) |
| WhatsApp export | `whatsapp-export` | Nothing. Organizers upload `.txt` exports | [engagement](../engagement.md#whatsapp-export-import) |
| Claude or OpenAI | `engagement` | An API key, for chat summaries | [engagement](../engagement.md#server-secrets) |

## The config file

Write the answers into `community.config.json` at the repository root. It is the community's only settings source. Site setup in the app is read-only.

| Field | Value |
| --- | --- |
| `name`, `description` | Up to 80 and 1,000 characters |
| `membership` | `open`, `approval` or `invite` |
| `template` | `meetup-show-and-tell` or `build-group`. A label for the starting structure; it does not change modules |
| `language`, `timezone` | Date language such as `en` or `ms`, and an IANA time zone such as `Asia/Kuala_Lumpur` |
| `accent` | A `#rrggbb` colour |
| `modules` | Module IDs from the table above. List every dependency too: `config:check` rejects a module whose dependency is missing |
| `profileQuestions` | Up to 12 questions, 160 characters each |
| `eventTemplates` | With Events: any of `build-demo`, `paper-club`, `creative-jam`, `workshop`, `hackathon`, `social` |

Unknown fields are rejected. Run `npm run config:check` after every edit. Preview mode shows the file as published. A connected site needs `npm run config:apply` (see below).

## Local preview

1. Read `AGENTS.md` and inspect `git status --short`.
2. Verify Node 24 or later.
3. Run `npm ci`.
4. Run `npm run setup -- --preset=supabase --environment=development --plan`.
5. Run `npm run setup -- --preset=supabase --environment=development --apply`.
6. Run `npm run doctor -- --json`.
7. Run `npm run check` and `npm test`.
8. Run `npm run dev` and open its local address.
9. Edit `community.config.json` with the organizer's answers. Run `npm run config:check`.
10. Open Site setup. Confirm every chosen module shows **On**, and that **Open community** goes to the first enabled member page. The preview banner says that no accounts or connections are created.

Expected diagnostics include `state: "preview_ready"`, `preset: "supabase"`, and `liveConnectionVerified: false`.

## Connected backend

1. Choose an empty development project. Record its exact identifier.
2. Follow `supabase.md` in this directory.
3. Put only the selected provider's browser-safe values in `.env.local`.
4. Run `npm run setup -- --mode=connected --apply`.
5. Run `npm run doctor -- --json`.
6. Deploy the backend schema and functions through the provider's supported tools.
7. Configure verified sign-in and allowed frontend URLs.
8. Run `npm run bootstrap:secret`.
9. Apply the backend hash on the exact selected target.
10. Sign in, enter the secret from `.bootstrap-secret`, and claim owner access.
11. Put the project's secret key in `SUPABASE_SECRET_KEY` (a legacy `service_role` key in `SUPABASE_SERVICE_ROLE_KEY` also works). Use the shell environment or `.env.local`. Never use a `VITE_` name for it.
12. Run `npm run config:apply`. It validates the file and publishes it in one step. Verify that a separate anonymous browser sees the published settings.
13. Deploy the frontend from the same commit. Site setup warns the owner when the deployed file and the published settings differ.

`configuration_ready` means the required frontend variables pass local checks. It does not mean a schema was deployed or sign-in was tested.

## Resuming and reporting

The helper preserves existing environment lines and reuses a matching preset. A repeated run does not create external resources. `.setup/state.json` records local steps and pending provider steps. It does not claim those provider steps completed automatically.

Do not switch a configured checkout to another preset. Use a new checkout for comparison. Live switching needs a migration procedure.

When login or access is missing, report `needs_user_action`, the target, the exact missing step, and the work already done. Do not guess credentials or create a second project to bypass a failed login.

A completion report must distinguish local checks from live checks. Include the app URL, preset, mode, template, enabled modules, and remaining steps. Never include tokens, key values, or the bootstrap secret.

Provider MCP tools are optional. Scope them to the selected development project. The app's member profile connectors are separate from developer MCP access.

## Member and event verification

1. Apply a config with `profiles` and `events` on.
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
2. In `community.config.json`, list the event templates available to organizers in `eventTemplates`.
3. Turn on `events` and the optional `projects`, `sessions`, `readings` or `feedback` modules needed for the test.
4. Apply the config on a synthetic development installation.
5. Create an event with **Event template** and **Apply template defaults**.
6. Verify that applying defaults preserves edited metadata and enables only tools permitted by community settings.
7. Save explicit related-session links. Verify the 12-link limit, duplicate rejection, self-link rejection, and each target's access rules.
8. Use **Open event space** and **Save event entry** to create synthetic projects, readings, and feedback.
9. Verify Private, Organizers, Members, and Public reads from separate sessions. The owner must not read another member's Private entry.
10. Verify author editing and removal. Verify owner reading curation and permitted public moderation.
11. Verify that entries remain after the event ends and add no registration, check-in, or attendance confirmation.
12. Remove a relevant module from the config and apply it. Verify backend enforcement as well as the displayed controls.

Related-session links are directional. They do not create a global program, shared registration, or a cross-community connector. Existing settings and events without the new template fields must remain readable. Run `npm run check`, `npm test`, `npm run build`, and the relevant SQL and browser checks. Report the selected preset and target. Do not use real rosters for these checks.

## Verify an independent profile exchange

1. Turn on `profiles` and `profile-exchange` in each of two test installations' config files, then run `npm run config:apply` for each.
2. Export selected fields from one synthetic member.
3. Join the other community with its own account and admission rules.
4. Read the snapshot locally and choose a subset of its fields.
5. Review the selected payload and apply it to a private draft.
6. Verify that unselected fields never enter the import request.
7. Verify that the source profile and target membership stay unchanged.
8. Verify that an anonymous session cannot read the imported draft or receipt.

There is no shared account identifier, required central endpoint, or cross-community service key in this flow.
