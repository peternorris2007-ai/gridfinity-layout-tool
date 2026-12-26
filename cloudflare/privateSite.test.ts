import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleRequest, LOGIN_PATH, type Env } from './privateSite';

const ORIGIN = 'https://quote.example';
const PASSWORD = 'a long enough password';

const files: Record<string, string> = {
  '/': '<html>app</html>',
  '/assets/app.js': 'code',
  '/manifest.webmanifest': '{}',
  '/icons/drawer-192.png': 'gold',
};

const env = (overrides: Partial<Env> = {}): Env => ({
  SITE_PASSWORD: PASSWORD,
  ASSETS: {
    fetch: async (request) => {
      const body = files[new URL(request.url).pathname];
      return new Response(body ?? 'missing', { status: body === undefined ? 404 : 200 });
    },
  },
  ...overrides,
});

const get = (path: string, headers: Record<string, string> = {}): Request =>
  new Request(ORIGIN + path, { headers });

const login = (password: string, next = '/', e = env()): Promise<Response> =>
  handleRequest(
    new Request(ORIGIN + LOGIN_PATH, {
      method: 'POST',
      body: new URLSearchParams({ password, next }),
    }),
    e
  );

const cookieFrom = (response: Response): string =>
  (response.headers.get('Set-Cookie') ?? '').split(';')[0];

afterEach(() => vi.useRealTimers());

describe('private hosting worker', () => {
  it.each([undefined, '', 'short'])('serves nothing without a real password (%s)', async (p) => {
    const response = await handleRequest(get('/'), env({ SITE_PASSWORD: p }));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('app</html>');
  });

  it('asks for the password before the app, its files and the API', async () => {
    for (const path of ['/', '/assets/app.js', '/api/share', '/version.json']) {
      const response = await handleRequest(get(path), env());
      expect(response.status).toBe(401);
      expect(await response.text()).toContain('<form');
    }
  });

  it('leaves the home-screen manifest open', async () => {
    expect((await handleRequest(get('/manifest.webmanifest'), env())).status).toBe(200);
  });

  it.each([
    '/favicon.ico',
    '/apple-touch-icon.png',
    '/icons/icon-192.png',
    '/icons/drawer-192.png',
  ])('answers %s with the app icon, signed in or not', async (path) => {
    expect(await (await handleRequest(get(path), env())).text()).toBe('gold');
  });

  it('opens the app after signing in', async () => {
    const signedIn = await login(PASSWORD, '/l/abc?x=1');
    expect(signedIn.status).toBe(303);
    expect(signedIn.headers.get('Location')).toBe('/l/abc?x=1');
    const response = await handleRequest(get('/', { Cookie: cookieFrom(signedIn) }), env());
    expect(await response.text()).toBe('<html>app</html>');
    expect(response.headers.get('X-Robots-Tag')).toContain('noindex');
  });

  it('refuses a wrong password', async () => {
    const response = await login('not the password');
    expect(response.status).toBe(401);
    expect(response.headers.get('Set-Cookie')).toBeNull();
  });

  it('refuses even the right password while rate limited', async () => {
    const limited = env({ LOGIN_LIMIT: { limit: async () => ({ success: false }) } });
    expect((await login(PASSWORD, '/', limited)).status).toBe(429);
  });

  it.each(['//evil.example/x', 'https://evil.example', '/\\evil.example'])(
    'never redirects off the site (%s)',
    async (next) => {
      const location = (await login(PASSWORD, next)).headers.get('Location') ?? '';
      expect(new URL(location, ORIGIN).origin).toBe(ORIGIN);
    }
  );

  it('escapes the return path on the sign-in page', async () => {
    const html = await (await login('wrong', '/?q="><script>x</script>')).text();
    expect(html).not.toContain('<script>x');
  });

  it('rejects tampered, expired and old-password sessions', async () => {
    const cookie = cookieFrom(await login(PASSWORD));
    const [name, value] = cookie.split('=');
    const [expires, signature] = value.split('.');
    const status = async (c: string, e = env()): Promise<number> =>
      (await handleRequest(get('/', { Cookie: c }), e)).status;

    expect(await status(cookie)).toBe(200);
    expect(await status(`${name}=${Number(expires) + 1}.${signature}`)).toBe(401);
    expect(await status(cookie, env({ SITE_PASSWORD: 'another long password' }))).toBe(401);
    vi.useFakeTimers({ now: (Number(expires) + 1) * 1000 });
    expect(await status(cookie)).toBe(401);
  });

  it('falls back to the app for pages but not for scripts', async () => {
    const Cookie = cookieFrom(await login(PASSWORD));
    const page = await handleRequest(get('/l/abc', { Cookie, Accept: 'text/html' }), env());
    expect(await page.text()).toBe('<html>app</html>');
    const script = await handleRequest(get('/assets/gone.js', { Cookie, Accept: '*/*' }), env());
    expect(script.status).toBe(404);
    expect(script.headers.get('Cache-Control')).not.toContain('immutable');
  });

  it('answers the cloud features as unavailable', async () => {
    const Cookie = cookieFrom(await login(PASSWORD));
    expect((await handleRequest(get('/api/share', { Cookie }), env())).status).toBe(503);
  });

  it('hands workspace requests to storage only after signing in', async () => {
    const seen: string[] = [];
    const e = env({
      WORKSPACE: {
        idFromName: (name) => name,
        get: () => ({
          fetch: async (request) => {
            seen.push(new URL(request.url).pathname);
            return Response.json({ ok: true });
          },
        }),
      },
    });
    expect((await handleRequest(get('/api/workspace'), e)).status).toBe(401);
    expect(seen).toEqual([]);
    const Cookie = cookieFrom(await login(PASSWORD, '/', e));
    expect((await handleRequest(get('/api/workspace', { Cookie }), e)).status).toBe(200);
    expect((await handleRequest(get('/api/workspace/job-1', { Cookie }), e)).status).toBe(200);
    expect((await handleRequest(get('/api/workspaces', { Cookie }), e)).status).toBe(503);
    expect(seen).toEqual(['/api/workspace', '/api/workspace/job-1']);
  });
});
