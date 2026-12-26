/** Which layout on this device is which drawer of which job. */
import type { LayoutId } from '@/core/types';
import type { DesignIds } from './drawerLayout';
import type { JobDrawer } from './job';

const KEY = 'quoting-job-links';

export interface DrawerLink {
  readonly jobId: string;
  readonly drawerId: string;
  readonly designIds: DesignIds;
  /** Fingerprints at the moment both sides agreed. They differ, because opening a layout can add fields. */
  readonly inJob: string;
  readonly here: string;
}

type Links = Record<string, DrawerLink>;

export function readLinks(): Links {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof value === 'object' && value !== null ? (value as Links) : {};
  } catch {
    return {};
  }
}

export function writeLink(layoutId: LayoutId, link: DrawerLink | null): void {
  const links = readLinks();
  const next = Object.fromEntries(Object.entries(links).filter(([id]) => id !== layoutId));
  if (link) next[layoutId] = link;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Without the link the drawer opens as a new layout next time.
  }
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? 'null';
  return `{${Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`)
    .join(',')}}`;
}

/** Two different drawers sharing a 53-bit hash is not a practical concern. */
export function fingerprint(drawer: Pick<JobDrawer, 'name' | 'layout' | 'figures'>): string {
  const text = stable([drawer.name, { ...drawer.layout, name: drawer.name }, drawer.figures]);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export type LinkStep = 'none' | 'agree' | 'send' | 'fetch' | 'split';

/** `agree`: both hold the same already. `split`: both changed, so the job keeps both versions. */
export function nextStep(link: DrawerLink, inJob: string, here: string): LinkStep {
  const jobChanged = link.inJob !== inJob;
  const hereChanged = link.here !== here;
  if (!jobChanged) return hereChanged ? 'send' : 'none';
  if (inJob === here) return 'agree';
  return hereChanged ? 'split' : 'fetch';
}
