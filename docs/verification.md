# Verification record

Date: 2026-12-04. All member and guest records used in these checks were synthetic. No hosted community database or live Luma roster was used.

| Check              | Result         | Scope                                                                                                                   |
| ------------------ | -------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Production build   | Passed         | `npm run build`                                                                                                         |
| TypeScript         | Passed         | `npm run check`                                                                                                         |
| Unit tests         | 21 passed      | Settings, setup CLI, CSV and API parsing, Convex permissions, privacy, email changes, source uniqueness, and attendance |
| Postgres           | Passed         | Both migrations on a temporary database, with simulated Auth claims                                                     |
| Preview browser    | 3 passed       | Wizard, mobile overflow, and answers after a profile form change                                                        |
| Supabase browser   | Passed         | Actual isolated local Auth, PostgREST, Mailpit, and browser sessions                                                    |
| Luma Edge Function | Passed locally | Bundling, origin restriction, anonymous denial, member denial, and owner preflight that stops at a missing key          |
| Convex deployment  | Passed locally | Schema, indexes, queries, mutations, and Node action compilation on the anonymous local backend                         |

The Supabase browser check completed email sign-in with PKCE, session persistence after reload, owner isolation, membership, private drafts, selected public fields, event registration, local check-in, separate organizer confirmation, reviewed CSV import, explicit history claim, sign-out, and consumed-link rejection. It also checked anonymous responses for private email and biography fields. A server-role call staged a synthetic API snapshot. Anonymous access to that staging function failed. Desktop and mobile screenshots showed no page overflow.

The local CLI 2.75.0 gateway rejected asymmetric session tokens before running the Edge Function. The checked-in function configuration now uses `Auth.getUser()` inside the function to verify the bearer token. The owner and module checks run after that verification. The local browser test passed with this configuration.

Hosted SMTP delivery and redirects, a real Clerk session, live Luma API responses, backup and restore, and retention automation were not checked. API parsing uses synthetic fixtures based on Luma's documented current response shape. A real Luma key is still required to verify the selected calendar on a deployment.
