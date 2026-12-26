# Private hosting on Cloudflare

Serves the static build from Cloudflare Workers behind one shared password. The quote dialog shows costs and markups, so the site must never be open.

- `privateSite.ts`: password page, signed one-year session cookie, security headers, app-route fallback
- `workspace.ts`: storage for jobs, given quotes and rates, a Durable Object behind the same password
- `worker.ts`: the entry point
- `wrangler.jsonc` (repo root): build command, files, login rate limit, storage binding and its migration

## Setup

1. In Cloudflare, create a Worker by importing this repository. Keep the suggested deploy command, `npx wrangler deploy`; the config runs the build itself.
2. Under the Worker's settings, add a secret named `SITE_PASSWORD`, at least 10 characters. Until then every page answers 503.

The deploy creates the storage itself, on the free plan. Never remove or rename the `Workspace` class or its migration: a migration that deletes the class deletes every job.

Changing the secret signs every device out. Each push to the connected branch deploys again.

The site installs as an app from Chrome's menu, "Install app". It opens on the photo page. Name and icon: `scripts/privateAppManifest.ts`.

Cloud features (sharing, sign-in, community) have no backend here, as with the Docker image. Jobs, rates and business details are the same on every device; layouts outside a job stay in each browser.
