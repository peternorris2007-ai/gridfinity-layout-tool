# Private hosting on Cloudflare

Serves the static build from Cloudflare Workers behind one shared password. The quote dialog shows costs and markups, so the site must never be open.

- `privateSite.ts`: password page, signed one-year session cookie, security headers, app-route fallback
- `worker.ts`: the entry point
- `wrangler.jsonc` (repo root): build command, files, login rate limit

## Setup

1. In Cloudflare, create a Worker by importing this repository. Keep the suggested deploy command, `npx wrangler deploy`; the config runs the build itself.
2. Under the Worker's settings, add a secret named `SITE_PASSWORD`, at least 10 characters. Until then every page answers 503.

Changing the secret signs every device out. Each push to the connected branch deploys again.

Cloud features (sharing, sign-in, community) have no backend here, as with the Docker image. Layouts, rates and business details stay in each browser.
