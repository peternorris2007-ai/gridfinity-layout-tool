# Private hosting on Cloudflare

Serves the static build from Cloudflare Workers behind one shared password. The quote dialog shows costs and markups, so the site must never be open.

- `privateSite.ts`: password page, signed one-year session cookie, security headers, app-route fallback
- `workspace.ts`: storage for jobs, given quotes and rates, a Durable Object behind the same password
- `backup.ts`: read-only access for the nightly backup, with a key of its own
- `photoReading.ts`: lists a drawer's contents from its photo, with Claude
- `worker.ts`: the entry point
- `wrangler.jsonc` (repo root): build command, files, login rate limit, storage binding and its migration

## Setup

1. In Cloudflare, create a Worker by importing this repository. Keep the suggested deploy command, `npx wrangler deploy`; the config runs the build itself. Keep the suggested build command, `pnpm run build`, too: it is the one that type-checks. `build:hosted` leaves that out, because Cloudflare's build machine ran out of memory doing it twice (exit code 137).
2. Under the Worker's settings, add a secret named `SITE_PASSWORD`, at least 10 characters. Until then every page answers 503.

The deploy creates the storage itself, on the free plan. Never remove or rename the `Workspace` class or its migration: a migration that deletes the class deletes every job.

Photo reading is off, and its button hidden, until the Worker has a secret named `ANTHROPIC_API_KEY`: a key from the Claude Console, which bills each reading (about $0.05) to that account. Opus 5.6 needs the organization's 30-day data retention on.

Backups: Jobs, then Backups, gives the owner a script to paste into Google Apps Script. It saves a file and the new photos to their Google Drive every night, and holds a key that can only read. Changing the site password does not end that key; setting the backup up again does.

Changing `SITE_PASSWORD` signs every device out. Each push to the connected branch deploys again.

The site installs as an app from Chrome's menu, "Install app". It opens on the photo page. Name, icon and header wording: `scripts/privateApp.ts`, which stops the build when upstream has moved what it replaces. Colors and fonts: `src/shell/styles/private-app.css`. The licence (AGPL) requires the credits and the source link in Settings to stay.

Cloud features (sharing, sign-in, community) have no backend here, as with the Docker image. Jobs, rates and business details are the same on every device; layouts outside a job stay in each browser.
