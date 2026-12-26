import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import en from '../src/i18n/locales/en';
import { privateHead, privateWords } from './privateApp';

it('replaces the original name and icons in the page head', () => {
  const head = privateHead(readFileSync('index.html', 'utf8')).split('<!-- Structured Data')[0];
  expect(head).toContain('<title>Drawer mockup</title>');
  expect(head).toContain('<html lang="en" data-private-app>');
  expect(head).not.toMatch(/icons\/(?!drawer-)/);
});

it('replaces the original name in the header and the page titles', () => {
  const words = JSON.parse(privateWords(JSON.stringify(en))) as Record<string, string>;
  expect(words['toolSwitcher.gridfinityLayoutTool']).toBe('Layout tool');
  expect(words['seo.title']).toBe('Drawer mockup');
  expect(words['sidebar.gridfinityBy']).toBe(en['sidebar.gridfinityBy']);
});

it('stops the build when upstream has moved something', () => {
  expect(() => privateHead('<html>')).toThrow('nothing matches');
  expect(() => privateWords('{}')).toThrow('no wording');
});
