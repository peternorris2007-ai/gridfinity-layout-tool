import type { ManifestOptions } from 'vite-plugin-pwa';

/** The privately hosted copy installs as an app of its own, which opens on the photo page. */
export const PRIVATE_APP_MANIFEST: Partial<ManifestOptions> = {
  id: '/photo-app',
  name: 'Drawer mockup',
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
