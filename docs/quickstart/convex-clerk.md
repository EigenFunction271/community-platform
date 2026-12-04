# Convex and Clerk setup

This preset uses the same wizard and settings contract. Supabase variables are not needed.

1. Run `npm run setup -- --preset=convex-clerk --apply` in a fresh checkout.
2. Create a Convex development project and a Clerk development application.
3. Enable the Clerk Convex integration with audience `convex`.
4. Include signed email and boolean `email_verified` claims in the session token.
5. Set `CLERK_JWT_ISSUER_DOMAIN` on the selected Convex deployment to the Clerk issuer URL.
6. Run the installed Convex CLI against the selected development project to deploy `convex/` and refresh generated files.
7. Put `VITE_CONVEX_URL` and `VITE_CLERK_PUBLISHABLE_KEY` in `.env.local`.
8. Set `VITE_PLATFORM_MODE=connected` and run `npm run doctor -- --json`.
9. Run `npm run bootstrap:secret`.
10. Set the backend `COMMUNITY_BOOTSTRAP_HASH` from `.setup/bootstrap-convex.env`.
11. Start the app, sign in, and enter the secret from `.bootstrap-secret`.
12. Save a draft and test anonymous access before publishing settings.

The server checks the current verified identity. The first sign-in receives no owner role. Owner initialization uses an atomic internal mutation after the action hashes the installation secret.

Inspect `npx convex dev --help` and `npx convex env set --help` before using flags. Anonymous local Convex is suitable for schema and function checks. It still needs an actual configured Clerk issuer to verify real sign-ins.

Follow the [Convex and Clerk guide](https://docs.convex.dev/auth/clerk). For production, Clerk requires a domain you control. Use production keys, the production issuer, and a separate deployment. Do not publish a production site using development authentication.

Member profiles, admission, events, and reviewed Luma imports use the same interface as Supabase. Follow the [Luma guide](../luma.md) to set server credentials. Local Convex compilation and synthetic identity tests do not verify a real Clerk session.

Portable profile exchange uses the `portable` functions and `profileImports` receipt table. Deploy the schema, enable Profiles and Profile exchange, and publish settings. Each fork uses its own Convex deployment and Clerk application. No cross-community key is needed for file import. See [portable profiles](../portable-profiles.md).
