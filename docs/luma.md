# Luma connector

The connector reads event details and private guest records. It does not send email or change a Luma event. An owner must preview and then apply each import.

## Import a CSV

1. Enable the Events module and publish the community settings.
2. Open Events and create a local event.
3. Select **Guest roster and Luma import** on that event.
4. Enter its stable Luma event ID, starting with `evt-`.
5. Set the event registration URL to the public Luma link in the event editor.
6. Upload or paste a CSV with the columns below.
7. Select the complete-roster option only if the file includes every guest.
8. Select **Preview CSV import** and review the guest records.
9. Select **Apply reviewed import**.

```csv
guest_id,name,email,status,checked_in
guest-example,Example builder,builder@example.test,approved,false
```

`guest_id` and `name` are required. Keep the original guest ID across imports. The parser also accepts `api_id` or `id`, `user_name`, `user_email`, `approval_status`, and `checked_in_at`. Column names are case insensitive. Quoted commas and multiline fields are supported. Extra columns are discarded.

An email is optional. Status defaults to `approved`. Allowed values are `approved`, `session`, `pending_approval`, `invited`, `declined`, `waitlist`, and `cancelled`. Check-in accepts a boolean or a date. A source check-in does not confirm local attendance.

The current limit is 200 guests and 300 KB per CSV. Split larger files into partial imports. Do not mark a split file as complete. An API event with more than 200 guests fails before staging any roster.

## Configure API reads

Keep credentials on the backend. Never use a `VITE_` variable for a Luma key.

For Supabase:

1. Apply all migrations in order to the selected development project.
2. Set `LUMA_API_KEY`, `LUMA_CALENDAR_ID`, and `COMMUNITY_ALLOWED_ORIGIN` as Edge Function secrets.
3. Set the origin to the exact frontend origin, including scheme and port.
4. Deploy `supabase/functions/luma` to that same project using its checked-in function configuration.
5. Open Events and enter a Luma event ID.
6. Select **Preview from Luma API**.
7. Review and apply the result.

The function verifies the bearer token through `Auth.getUser()` and then checks owner access. Its configuration disables the legacy gateway JWT check because CLI 2.x rejects asymmetric session tokens before the function runs. Anonymous requests still fail inside the function. See [Supabase's 401 troubleshooting guide](https://supabase.com/kb/troubleshooting/edge-function-401-error-response).

For local development, create a gitignored `.setup/luma-functions.env` with those server values. Run `supabase functions serve luma --env-file .setup/luma-functions.env`. For a hosted project, inspect the installed CLI help for `secrets set` and `functions deploy` before selecting a target.

For Convex, set `LUMA_API_KEY` and `LUMA_CALENDAR_ID` on the selected deployment. Deploy the functions. The authenticated `lumaApi.previewEvent` action reads those values. It repeats owner and module checks before saving the preview.

The API connector checks the key's calendar and the event's calendar and management access. It follows guest pagination. A network error, unexpected response, repeated cursor, or limit breach cancels the preview. The fetch uses the fixed Luma API origin. It does not follow redirects.

Select a local event to attach a source. Clear the event selection to create a new event from the API. New API events are unpublished and visible only to members when published. The import does not copy private location details. Repeated imports update the source snapshot and roster. They preserve local event edits.

See the official [guest list endpoint](https://docs.luma.com/reference/get_v1-events-guests-list) and [API key identity endpoint](https://docs.luma.com/reference/get_v1-api-keys-get-self).

## Import rules

- Previews expire after 15 minutes. Changes to settings or the selected event require a new preview.
- Applying the same preview twice returns the same receipt.
- Guest IDs identify source records. Names never identify member accounts.
- Members can explicitly claim unlinked records for their current verified email. Ambiguous emails need organizer review.
- Imported email addresses remain private. An import does not create membership, publish profiles, subscribe guests, or send messages.
- A partial import preserves missing records. A complete roster marks missing imported records as removed. Native registrations stay intact.
- A changed guest email clears its member link and local attendance confirmation.
- An organizer must separately confirm attendance. A member must also choose to publish attendance on their profile. Public profiles include only confirmed participation at published public events.

This is a manual connector. It has no scheduled sync, webhook, backfill service, deletion workflow, or retention scheduler yet. Applied batches discard their private snapshot. Expired unapplied batches still need an owner-managed retention process before production use.

Convex reconciliation currently supports at most 1,000 retained registrations for one event. Public attendance inspects the latest 100 confirmed, nonremoved registrations. Larger histories need a separate paginated view.
