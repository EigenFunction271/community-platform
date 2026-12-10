# Portable member profiles

Each community forks and operates its own installation. It owns its hosting, database, sign-in configuration, members, and module choices. Profile exchange is an optional file operation. It needs no shared account service, operator directory, central API, or federation server.

Version 1 copies selected profile fields. Each community keeps its own copy. Later edits do not sync. Removing a source profile does not remove copies that a member already imported elsewhere.

## Enable exchange on a fork

1. Set up the fork's own backend and hosting with the [agent quickstart](quickstart/agent.md).
2. Apply all Supabase migrations in order.
3. Add `profiles` and `profile-exchange` to `modules` in `community.config.json`.
4. Run `npm run config:apply`.
5. Test the member flow below with synthetic accounts.

Exchange is off in the initial templates. Owners decide whether to enable it. Every import checks the current published module settings on the backend. An owner cannot use an import request to select another member.

## Export a saved profile

1. Sign in, join the community, and open My profile.
2. Save any profile changes.
3. Open Export selected profile fields under Take your profile with you.
4. Select each field or private answer that you want to copy.
5. Select Preview export and read the JSON file preview.
6. Select Download selected profile.

All selectors start off. Public sharing choices and export choices are separate. A private field can leave the site only through an explicit export selection. Email, provider account IDs, membership status, roles, and attendance confirmation are outside this format. The export does not change the source profile.

## Import into another community

1. Sign in and join the receiving community under its admission rules.
2. Save current profile edits before starting an import.
3. Open My profile, then Import a community, AISEA, or Malaysian.AI snapshot.
4. Upload the JSON file or paste its contents.
5. Select Read snapshot.
6. Select the fields and individual answers to copy. All selectors start off.
7. Select Review selected import and read what the receiving community will get.
8. Confirm the selection, then select Import selected fields.
9. Review the private draft and choose its public fields separately.

The file is parsed in the browser. Only selected fields go to the receiving backend. Selected values replace matching local fields. Unselected fields remain. An explicitly selected empty value clears a field. Answers match by their trimmed, case-sensitive question text. A profile can contain at most 12 answers, including retained local answers. A first profile needs a display name.

An import clears publication and public-field choices for the whole profile. It grants no membership, role, event credit, or contact subscription. Pending members can import a private draft. Declined members cannot import. A revision check rejects a stale preview if another save changed the profile. Retrying the same request ID returns its original receipt. Starting a new review creates a new request ID.

The receiving database keeps the profile and a private receipt with source labels, chosen field names, question labels, and timestamps. It does not retain the uploaded file or duplicate its profile values in the receipt. Only that member can read their latest 20 receipts.

## AISEA connector

The AISEA source update adds an export selector to dashboard Settings → Builder record and connections. A session-only endpoint loads eligible fields from the signed-in member's own card. The download uses the same version 1 format.

It supports display name, biography, website, and GitHub. It excludes application answers, contact details, IDs, roles, and activity. Fields that exceed this format's limits or have invalid links are unavailable for export. The source update uses AISEA's native Cloudflare authentication.

The source installation must merge and deploy the export update before its members can download through this control. Source tests and synthetic browser checks do not prove hosted sign-in behavior. The receiving community needs no AISEA API key or OAuth registration.

## Malaysian.AI connector

The Malaysian.AI source update adds Settings → Take your profile with you. A self-only Convex query loads safe export candidates for the current verified member. The member chooses fields, reviews an editable export copy, previews the JSON, and downloads it.

The proposed biography combines the headline, current focus, and past work. A member can edit that copy to fit the 2,000-character limit. The exporter never truncates it. Contact details, application answers, reviews, access flags, and private event records are excluded.

The source installation must merge and deploy the export update. The receiving community needs no Malaysian.AI credentials. The transfer does not use bot-room access scopes.

## Format and trust

The format is `community-member-profile`, version `1`. See [the JSON Schema](../schemas/member-profile.v1.schema.json) and [synthetic source fixtures](../packages/core/tests/fixtures/). This is the repo's proposed interchange format.

```json
{
  "format": "community-member-profile",
  "version": 1,
  "snapshotId": "7b97ba40-13a4-48d9-b97e-c8bb0bfeb061",
  "exportedAt": "2026-12-05T02:00:00.000Z",
  "source": {
    "type": "community-platform",
    "name": "Penang Builders",
    "url": "https://builders.example.test"
  },
  "profile": {
    "displayName": "Example builder",
    "bio": "I build tools with my community."
  }
}
```

The source type can be `community-platform`, `aisea`, or `malaysian-ai`. The source URL is optional HTTPS metadata. No server fetches it. A source label does not prove account ownership, unchanged contents, community endorsement, or attendance. Treat every uploaded file as member-provided information. There are no signatures or verified credentials in version 1.

A file can include displayName, bio, website, github, and answers. Each answer has exactly question and value. Unknown fields and unsupported versions are rejected. Limits are 32 KB per file, 80 characters per name, 2,000 per biography, 500 per HTTPS link, and 12 answers with 160-character questions and 1,000-character values. Export times use UTC and years 2000–2100. Website and GitHub can be empty to clear them. Links cannot contain credentials. Auth provider IDs never enter the file.

This release does not include live profile fetch, share links, OAuth federation, automatic sync, project transport, or portable attendance evidence. A later protocol can add these through an explicit new version. The signed version 2 draft is in [protocol.md](protocol.md).
