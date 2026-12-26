import type { Plugin } from 'vite';
import type { ManifestOptions } from 'vite-plugin-pwa';

const NAME = 'Drawer mockup';

/** The privately hosted copy installs as an app of its own, which opens on the photo page. */
export const PRIVATE_APP_MANIFEST: Partial<ManifestOptions> = {
  id: '/photo-app',
  name: NAME,
  short_name: 'Drawers',
  description: 'Plan a drawer from a photo, show it to the client and price it.',
  theme_color: '#081e22',
  background_color: '#0c2a2f',
  start_url: '/?photo',
  screenshots: [],
  shortcuts: [
    { name: 'Jobs', url: '/?jobs' },
    { name: 'Layout tool', url: '/' },
  ],
  icons: [
    { src: '/icons/drawer-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/drawer-512.png', sizes: '512x512', type: 'image/png' },
    {
      src: '/icons/drawer-maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};

/** What the page itself says. Chrome uses these for a plain shortcut, the tab and the app switcher. */
const HEAD: readonly [RegExp, string][] = [
  // Switches on src/shell/styles/private-app.css.
  [/(<html lang="en")/, ' data-private-app'],
  [/(<title>)[^<]*/, NAME],
  [/(<meta name="application-name" content=")[^"]*/, NAME],
  [/(<meta name="apple-mobile-web-app-title" content=")[^"]*/, 'Drawers'],
  [/(<meta name="theme-color" content=")[^"]*/, '#081e22'],
  [/(<link rel="apple-touch-icon" href=")[^"]*/, '/icons/drawer-maskable-512.png'],
  [
    /(<link rel="icon" type=")image\/svg\+xml" href="[^"]*/,
    'image/png" sizes="512x512" href="/icons/drawer-512.png',
  ],
  [/(<link rel="icon" type="image\/png" sizes="192x192" href=")[^"]*/, '/icons/drawer-192.png'],
  [
    /(<link rel="icon" type="image\/png" sizes=")48x48" href="[^"]*/,
    '192x192" href="/icons/drawer-192.png',
  ],
];

/** English wording a client could read over a shoulder. The credits keep the original name. */
const WORDS: Readonly<Record<string, string>> = {
  'seo.title': NAME,
  'seo.designer.title': 'Bin designer',
  'seo.baseplate.title': 'Baseplate',
  'header.starOnGithubLong': 'Source code',
  'sidebar.github': 'Source code',
  'toolSwitcher.gridfinityLayoutTool': 'Layout tool',
};

/** Throws when upstream has moved something, so that the old name can't come back unnoticed. */
function replaceAfter(text: string, pattern: RegExp, value: string): string {
  if (!pattern.test(text)) throw new Error(`privateApp: nothing matches ${String(pattern)}`);
  return text.replace(pattern, (_, before: string) => before + value);
}

export const privateHead = (html: string): string =>
  HEAD.reduce((text, [pattern, value]) => replaceAfter(text, pattern, value), html);

export function privateWords(json: string): string {
  const words = JSON.parse(json) as Record<string, string>;
  for (const key of Object.keys(WORDS)) {
    if (!(key in words)) throw new Error(`privateApp: no wording called ${key}`);
  }
  return JSON.stringify({ ...words, ...WORDS });
}

/** Gives the privately hosted copy its own name and icon wherever the original's would show. */
export function privateApp(): Plugin {
  return {
    name: 'private-app',
    enforce: 'pre',
    transformIndexHtml: { order: 'pre', handler: privateHead },
    transform: (code, id) =>
      id.endsWith('/src/i18n/locales/en.json') ? { code: privateWords(code), map: null } : null,
  };
}
