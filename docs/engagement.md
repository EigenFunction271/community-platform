# Engagement and chat connectors

Engagement answers one question for members: who is working on what, and who is working on something close to my work. Members post short updates on **Working on** (`/engagement`). Optional chat connectors add updates from Telegram, Discord and WhatsApp.

## Modules

| Module                 | ID                 | Needs                                                   | What it does                                                                       |
| ---------------------- | ------------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Engagement             | `engagement`       | Profiles                                                | Activity log, the Working on page, and the "people working on similar things" list |
| Telegram               | `telegram`         | Engagement, a bot token, the `telegram` function        | Group bot. Reads linked members' group messages, takes `/working_on` and `/link`   |
| Discord                | `discord`          | Engagement, a Discord app, the `discord` function       | `/working-on` and `/link` slash commands over HTTP. Does not read messages         |
| WhatsApp check-in      | `whatsapp-checkin` | Engagement, a Cloud API number, the `whatsapp` function | Weekly template message to linked numbers. Replies become updates                  |
| WhatsApp export import | `whatsapp-export`  | Engagement                                              | Organizers upload a group's `.txt` export                                          |

Turning a connector on in setup also turns on Engagement. Code lives in `packages/engagement` (`@openforum/engagement`), the migration `20261206140000_engagement.sql`, and four Edge Functions.

## Consent and provenance

- Every activity row records its **source** (`web`, `telegram`, `discord`, `whatsapp`, `whatsapp-export`) and **kind**:
  - `self_reported`: the member wrote it.
  - `inferred`: an LLM summarised it from chat.
  - `verified`: reserved for platform events such as attendance.
- A member links a chat account with a one-time code from the Working on page. Codes have 40 random bits, last 15 minutes, work once, and are stored hashed. Getting a new code replaces the previous one. Unlinking also invalidates pending codes.
- Messages from unlinked senders, opted-out members or inactive members are dropped when they arrive. They are never stored.
- Group messages wait in a private inbox only until an organizer selects **Summarise chat now**. They are then deleted. A receipt containing only the source and message reference prevents a late webhook retry from restoring the same message. No message body is kept in that receipt.
- Summaries are `inferred` and **private to the member**. Other members see them only if the member selects **Share with members**.
- Unlinking an account deletes that source's waiting messages. **Remove** on an update replaces its text with "Retracted" and hides it everywhere. The row stays, so the log remains append-only.
- WhatsApp exports carry display names, not phone numbers. Members opt in by entering their name in the group. The organizer sees each claimed name at import, and unclaimed senders are dropped in the browser before upload. Check the claims: a member could claim someone else's name. Unique claims stop two members from holding the same name.

## Server secrets

Set these as Edge Function secrets. Never use a `VITE_` variable for them.

| Secret                                                 | Used by                        | Notes                                                                                                         |
| ------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `COMMUNITY_ALLOWED_ORIGIN`                             | `engagement-admin`             | Exact frontend origin, as for Luma                                                                            |
| `ENGAGEMENT_LLM_PROVIDER`                              | `engagement-admin`             | `anthropic` (default) or `openai`                                                                             |
| `ENGAGEMENT_LLM_API_KEY`                               | `engagement-admin`             | The install's own key                                                                                         |
| `ENGAGEMENT_LLM_MODEL`                                 | `engagement-admin`             | Optional for Anthropic (default `claude-opus-5-5`); required for OpenAI                                       |
| `TELEGRAM_CHAT_IDS`                                    | `telegram`                     | Comma-separated numeric group IDs. Other groups are ignored. Private linking and explicit updates still work. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`        | `telegram`                     | The secret is any random string you also pass to `setWebhook`                                                 |
| `DISCORD_PUBLIC_KEY`                                   | `discord`                      | From the Discord developer portal                                                                             |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`         | `whatsapp`                     | App secret signs webhooks; you choose the verify token                                                        |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`    | `whatsapp`, `engagement-admin` | From the Meta app's WhatsApp setup                                                                            |
| `WHATSAPP_CHECKIN_TEMPLATE`                            | `engagement-admin`             | Name of an approved template, e.g. `weekly_checkin`                                                           |
| `WHATSAPP_TEMPLATE_LANGUAGE`, `WHATSAPP_GRAPH_VERSION` | both                           | Optional; default `en` and `v27.0`                                                                            |

Summaries are sent to the chosen LLM provider. Tell members which provider before you turn on group reading.

## Setup

Apply the migrations first, then deploy each function you need with the checked-in `supabase/config.toml`. The webhooks set `verify_jwt = false` because they authenticate with the platform's signature or secret. Check the installed CLI help for `secrets set` and `functions deploy` before choosing a target.

### Telegram

1. Create a bot with @BotFather and copy the token.
2. In @BotFather, run `/setprivacy` and choose **Disable** so the bot sees group messages. Add the bot to the group.
3. Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`, then deploy `telegram`.
4. Register the webhook: `https://api.telegram.org/bot<token>/setWebhook?url=<functions-url>/telegram&secret_token=<secret>`.
5. Set `TELEGRAM_CHAT_IDS` to the community group IDs, separated by commas. No group reading is enabled without this allowlist. Turn on Telegram in `community.config.json` and apply the file. Each member gets a code on Working on and sends `/link CODE` to the bot in a private chat.

### Discord

1. Create an application in the Discord developer portal. Copy the public key, application ID and bot token.
2. Set `DISCORD_PUBLIC_KEY` and deploy `discord`.
3. Set **Interactions Endpoint URL** to `<functions-url>/discord`. Discord sends a signed PING to check it.
4. Register the commands: `DISCORD_APPLICATION_ID=… DISCORD_BOT_TOKEN=… node scripts/discord-commands.ts`.
5. Invite the app with the `applications.commands` scope. Members run `/link` with their code, then `/working-on`. The function sends an immediate private acknowledgment and edits that reply after database work. Signatures older than five minutes are rejected.

Reading ordinary Discord messages needs a Gateway worker. That is out of scope here.

### WhatsApp check-in

1. In a Meta business app, add WhatsApp and a phone number. Copy the phone number ID, a permanent access token and the app secret.
2. Create and get approval for a utility template, for example "What are you working on this week? Reply here and we'll share it with the community."
3. Set the WhatsApp secrets and deploy `whatsapp` and `engagement-admin`.
4. Set the webhook callback URL to `<functions-url>/whatsapp` with your verify token. Subscribe to `messages`.
5. Members send `LINK CODE` to the number. Organizers select **Send WhatsApp check-in** on Working on. Replies within the conversation window become updates.

### WhatsApp export import

1. Members enter their name as it appears in the group under **WhatsApp group** on Working on.
2. An organizer exports the group (**Export chat**, **Without media**), uploads the `.txt`, checks the sender table and selects **Import claimed messages**.
3. Select **Summarise chat now** to turn the messages into private updates for each member.

## Preview mode

Preview seeds synthetic updates and never contacts a provider:

- Link codes are shown but never redeemed.
- **Summarise chat now** uses a keyword stand-in instead of an LLM.
- **Send WhatsApp check-in** reports what it would send.

None of this proves a deployed connection.

## Review guards and operating limits

Apply `20261210101536_engagement_review_guards.sql` after the original engagement and config-file migrations. It preserves those applied files. It invalidates codes on opt-out, keeps processed-message receipts, prevents duplicate inferred updates, and rechecks active membership, source modules, and account links before storing summaries. The summary reader excludes disabled connectors and inactive members. The function rechecks the pending batch before each provider call. Data already sent to a provider cannot be recalled by a later opt-out.

Telegram and WhatsApp return a retryable error on temporary database failures. Webhook bodies and provider calls have limits. WhatsApp events must match this installation's configured phone number. Explicit working-on commands and WhatsApp text replies create member-visible self-reports; ordinary allowed-group Telegram messages become private inferred suggestions. The member linking screen states that distinction.

Check-ins are manual. There is no weekly scheduler. Each linked active member gets at most one send attempt in a UTC week, including across concurrent clicks or retries. A request reads up to 100 eligible recipients. A later request can process the remainder. An uncertain or failed provider attempt is not retried automatically that week. Delivery recovery and provider delivery-status tracking remain future work.

Each summary request processes at most three member/source groups. Repeat the action for remaining groups. Raw messages remain pending until summary or unlink; there is no automated age-based purge yet. Write an installation retention policy before accepting real chat data.

Exports are limited to 10 MB in the browser and 5,000 claimed messages per import. Larger selections fail before upload rather than silently dropping the tail. Export names are self-claimed; the organizer must review the member mapping. They are not verified phone identities. Similar-member suggestions use keyword overlap, grouped by an opaque install-local member key rather than a possibly shared display name. They do not grant roles or confirm contribution.

## Checks

- `npm test` checks parsing, matching, settings, and the draft protocol vectors.
- `npm run test:connectors` uses Deno with synthetic signed payloads and mocked network calls. It sends no messages and makes no LLM calls.
- `npm run test:sql` checks roles, opt-out, replay handling, private summaries, send claims, and concurrent config publication in temporary Postgres.
- `npm run test:browser` checks the preview. `npm run test:supabase` checks actual isolated local email sign-in and private engagement state across reload and sign-out.

Provider credentials, webhook registration, live chat delivery, live LLM responses, and hosted migrations require separate checks on an explicitly chosen installation.
