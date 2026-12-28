/**
 * Private hosting: serves the static build behind one shared password, because
 * the quote tool shows costs and markups. See cloudflare/README.md.
 */
import apiUnavailable from '../docker/self-hosted/503.json';
import { BACKUP_PATH } from './backup';
import { handlePhotoReading, PHOTO_READING_PATH } from './photoReading';
import { WORKSPACE_PATH } from './workspace';

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: Fetcher;
  SITE_PASSWORD?: string;
  ANTHROPIC_API_KEY?: string;
  WORKSPACE?: { idFromName(name: string): unknown; get(id: unknown): Fetcher };
  LOGIN_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const COOKIE = '__Host-quote_session';
const SESSION_SECONDS = 365 * 24 * 60 * 60;
const MIN_PASSWORD_LENGTH = 10;
export const LOGIN_PATH = '/__login';

// Browsers fetch the manifest and its icons without cookies, so these stay open
// for "Add to Home screen" to work.
const PUBLIC_PATH =
  /^\/(?:manifest\.webmanifest|favicon\.ico|apple-touch-icon(?:-precomposed)?\.png|icons\/[^/]+)$/;

// Browsers ask for these on their own, and an earlier install still knows the
// original icons by name.
const OLD_ICON = /^\/(?:favicon\.ico|apple-touch-icon.*\.png|icons\/(?:icon-|favicon|apple-).*)$/;
const ICON = '/icons/drawer-192.png';

const SECURITY_HEADERS: Record<string, string> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "frame-ancestors 'self'",
  'X-Robots-Tag': 'noindex, nofollow',
};

const encoder = new TextEncoder();

function hmacKey(password: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

const toHex = (bytes: ArrayBuffer): string =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function sessionCookie(password: string, nowSeconds: number): Promise<string> {
  const expires = String(nowSeconds + SESSION_SECONDS);
  const signature = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(password),
    encoder.encode(expires)
  );
  return `${COOKIE}=${expires}.${toHex(signature)}; Path=/; Max-Age=${SESSION_SECONDS}; Secure; HttpOnly; SameSite=Lax`;
}

/** Seconds left on a genuine session, or 0. */
async function sessionSecondsLeft(
  request: Request,
  password: string,
  nowSeconds: number
): Promise<number> {
  const value = (request.headers.get('Cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  const [expires = '', hex = ''] = (value ?? '').split('.');
  const signature = fromHex(hex);
  if (!signature || !/^\d+$/.test(expires)) return 0;
  const genuine = await crypto.subtle.verify(
    'HMAC',
    await hmacKey(password),
    signature,
    encoder.encode(expires)
  );
  return genuine ? Math.max(0, Number(expires) - nowSeconds) : 0;
}

/** Comparing MACs keeps the time taken independent of where the guess goes wrong. */
async function passwordMatches(guess: string, password: string): Promise<boolean> {
  const key = await hmacKey(password);
  const message = encoder.encode(password);
  return crypto.subtle.verify(
    'HMAC',
    key,
    await crypto.subtle.sign('HMAC', key, message),
    encoder.encode(guess)
  );
}

/** Keeps the redirect after sign-in on this site. */
function safeNext(next: string, origin: string): string {
  try {
    const url = new URL(next, origin);
    return url.origin === origin ? url.pathname + url.search : '/';
  } catch {
    return '/';
  }
}

const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

function page(body: string, status: number): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in</title>
<meta name="theme-color" content="#081e22">
<link rel="icon" type="image/png" href="${ICON}">
<link rel="manifest" href="/manifest.webmanifest">
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: radial-gradient(circle at 50% 30%, #143f46, #0c2a2f 45%, #081e22); color: #f7f3ea; font: 16px/1.5 system-ui, sans-serif; }
  main { width: min(20rem, calc(100vw - 3rem)); }
  img { display: block; width: 4.5rem; margin: 0 auto 1.5rem; }
  h1 { font: 600 1.75rem/1.2 'Cormorant Garamond', Georgia, serif; text-align: center; margin: 0 0 1.25rem; }
  label { display: block; margin-bottom: .35rem; color: #b9c6c4; font-size: .875rem; }
  input, button { box-sizing: border-box; width: 100%; padding: .75rem; border-radius: .5rem; font: inherit; }
  input { border: 1px solid #2c5a60; background: #081e22; color: inherit; }
  button { margin-top: .75rem; border: 0; background: linear-gradient(100deg, #ecd49a, #c9a45e 55%, #a8823f); color: #081e22; font-weight: 600; }
  p { color: #f2b8a8; margin: 0 0 .75rem; }
</style>
</head>
<body><main><img src="${ICON}" alt="">${body}</main></body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

// A URL fragment never reaches the server. Carrying it on the form action makes
// the browser keep it across the redirect, so a link that holds a layout after
// the # still opens after signing in.
const loginPage = (next: string, message: string, status: number): Response =>
  page(
    `<h1>Sign in</h1>
${message ? `<p role="alert">${escapeHtml(message)}</p>` : ''}
<form method="post" action="${LOGIN_PATH}">
<input type="hidden" name="next" value="${escapeHtml(next)}">
<label for="password">Password</label>
<input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
<button>Open</button>
</form>
<script>document.forms[0].action += location.hash</script>`,
    status
  );

async function handleLogin(request: Request, env: Env, password: string): Promise<Response> {
  const { origin } = new URL(request.url);
  if (request.method !== 'POST') return Response.redirect(`${origin}/`, 303);

  const form = new URLSearchParams(await request.text());
  const next = safeNext(form.get('next') ?? '/', origin);

  const key = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (env.LOGIN_LIMIT && !(await env.LOGIN_LIMIT.limit({ key })).success) {
    return loginPage(next, 'Too many tries. Wait a minute and try again.', 429);
  }
  if (!(await passwordMatches(form.get('password') ?? '', password))) {
    return loginPage(next, 'That password is not right.', 401);
  }
  return new Response(null, {
    status: 303,
    headers: {
      ...SECURITY_HEADERS,
      Location: next,
      'Cache-Control': 'no-store',
      'Set-Cookie': await sessionCookie(password, Math.floor(Date.now() / 1000)),
    },
  });
}

function secured(from: Response): Response {
  const response = new Response(from.body, from);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
  return response;
}

async function serveAsset(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  let asset = await env.ASSETS.fetch(request);
  // App routes such as /l/<id> have no file of their own. A missing script must
  // stay a 404, or the browser would run the page's HTML as code.
  if (asset.status === 404 && request.headers.get('Accept')?.includes('text/html')) {
    asset = await env.ASSETS.fetch(new Request(new URL('/', url), request));
  }
  const response = secured(asset);
  response.headers.set(
    'Cache-Control',
    asset.ok && url.pathname.startsWith('/assets/')
      ? 'private, max-age=31536000, immutable'
      : 'private, no-cache'
  );
  return response;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const password = env.SITE_PASSWORD ?? '';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return page(
      `<h1>Almost ready</h1><p>Add a secret named SITE_PASSWORD, at least ${MIN_PASSWORD_LENGTH} characters long, in the Cloudflare settings for this site.</p>`,
      503
    );
  }

  if (url.pathname === LOGIN_PATH) return handleLogin(request, env, password);
  if (PUBLIC_PATH.test(url.pathname)) {
    return OLD_ICON.test(url.pathname)
      ? serveAsset(new Request(new URL(ICON, url), request), env)
      : serveAsset(request, env);
  }

  const under = (path: string): boolean => `${url.pathname}/`.startsWith(`${path}/`);
  const toStorage = async (storage: NonNullable<Env['WORKSPACE']>): Promise<Response> =>
    secured(await storage.get(storage.idFromName('main')).fetch(request));
  // The backup script has a key instead of a session. The storage checks it.
  if (env.WORKSPACE && under(BACKUP_PATH) && request.headers.has('Authorization')) {
    return toStorage(env.WORKSPACE);
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const secondsLeft = await sessionSecondsLeft(request, password, nowSeconds);
  if (secondsLeft === 0) return loginPage(url.pathname + url.search, '', 401);

  if (env.WORKSPACE && (under(WORKSPACE_PATH) || under(BACKUP_PATH))) {
    return toStorage(env.WORKSPACE);
  }
  if (url.pathname === PHOTO_READING_PATH) {
    return secured(await handlePhotoReading(request, env.ANTHROPIC_API_KEY));
  }

  if (url.pathname.startsWith('/api/')) {
    return Response.json(apiUnavailable, {
      status: 503,
      headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' },
    });
  }

  const response = await serveAsset(request, env);
  if (secondsLeft < SESSION_SECONDS / 2) {
    response.headers.append('Set-Cookie', await sessionCookie(password, nowSeconds));
  }
  return response;
}
