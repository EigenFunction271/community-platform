# Architecture

The shared app uses a small Platform contract for access, settings reads, draft and publish writes, owner setup, and sign-in. Provider SDKs stay in `src/platform/`. The selected connected client loads through a separate browser bundle.

`shared/community.ts` owns template defaults, module dependencies, and frontend/Convex settings validation. Supabase repeats the database trust boundary in SQL. Tests must keep these rules aligned.

Draft and published configurations are separate copies. An owner can read the current draft. A public request sees only the published copy. Every save checks a revision to prevent overwriting another tab's changes.

Modules are currently configuration and site-section controls. There are no scheduled jobs or external side effects. Before adding a module command or worker, require current server authorization and current module state. Hiding navigation is not permission enforcement.

The preview implementation uses separate browser storage for each preset. It has no real authentication. Connected implementations never fall back to preview when a request fails.

The current owner model has one owner. Additional roles and provider-account handover are later work. Backend identity IDs do not belong in future portable profiles.
