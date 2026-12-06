# Implementation status

## Built

- Supabase default and Convex/Clerk alternative.
- Shared wizard, template previews, module selection, and settings validation.
- Local browser preview with no provider accounts.
- Real settings persistence, draft isolation, and owner claiming for both backends.
- Development setup helpers and agent-readable diagnostics.

- Member records with open, approval, and invitation-only admission.
- Member-controlled profile editing and selected public fields.
- Event publishing, native registration, check-in, and organizer confirmation.
- Private Luma CSV staging and repeat-safe apply.
- Server Luma API reads with calendar ownership and pagination checks.
- Actual local Supabase email sign-in and browser feature verification.
- Version 1 selected-field member exports and private snapshot imports.
- Source-side AISEA and Malaysian.AI export updates on separate branches, with generated compatibility fixtures.
- Six editable event templates with setup choices and per-event optional tools.
- Explicit directional links to at most 12 related sessions per event. Each session retains its access and registration rules.
- Event spaces with saved projects, owner-curated readings, and feedback. Entries remain after an event ends.
- Author-selected entry audiences, author editing and removal, and permitted owner moderation of public content. Private entries remain author-only.

See [event spaces](event-spaces.md) for the template choices, dependencies, and audience rules. These local implementation records do not establish a hosted deployment.

## Next build steps

1. Merge and deploy the source export updates after review.
2. Verify hosted member export from both source installations.
3. Consider optional direct fetch or share links after file exchange is proven.
4. Extend project administration beyond event entries when a community needs it. Define contribution evidence separately from self-reported notes and attendance.
5. Add optional email with subscription, suppression, and delivery recovery.
6. Add preview retention, member deletion, and owner handover.
7. Test hosted provider deployment, packaged installation, backup, and restore.

Preserve source IDs and distinguish registration, check-in, and confirmed contributions. No import can automatically publish a member profile, subscribe a guest, or grant a local role.

Creating an event entry does not confirm attendance or create contribution credit. Linked sessions are explicit event links. A global program entity and automatic cross-community programs are not part of the current implementation.

The repository is released under the MIT license. Each fork needs its own provider projects and deployment checks before accepting real members.
