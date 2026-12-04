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

## Next build steps

1. Add a versioned member snapshot format and selected-field exchange.
2. Add AISEA one-time profile fetch and source-side export.
3. Add Malaysian.AI member export and compatible snapshot import.
4. Add project administration and contribution evidence.
5. Add optional email with subscription, suppression, and delivery recovery.
6. Add preview retention, member deletion, and owner handover.
7. Test hosted provider deployment, packaged installation, backup, and restore.

Preserve source IDs and distinguish registration, check-in, and confirmed contributions. No import can automatically publish a member profile, subscribe a guest, or grant a local role.

Publishing the repo also needs a name, repository owner, and distribution license. No public release is made by this implementation step.
