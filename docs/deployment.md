# Deployment

This repo starts with a local development setup. There is no automated provider provisioning yet.

1. Select the backend and create empty, community-owned provider projects.
2. Apply that backend's schema and authentication setup.
3. Deploy the frontend using `npm ci` and `npm run build`. The static output is `dist/`.
4. Set only the selected preset's browser-safe frontend variables on the host.
5. Configure the real site origin in the authentication provider.
6. Bootstrap the owner using the one-use secret.
7. Publish `community.config.json` with `npm run config:apply`. It needs the project's secret key, kept out of every `VITE_` variable. Check the published copy from an anonymous session.

Do not use preview mode for a real community. It has browser-only storage and no owner enforcement.

Do not run this against the existing AISEA or Malaysian.AI deployments. The new app needs its own empty targets. No live source data is required to test setup.

The source repository uses the MIT license. Before accepting real member data, establish a security reporting route for your installation, write and test backup and restore procedures, and complete hosted admission and privacy checks. `community.config.json` is not a database backup.
