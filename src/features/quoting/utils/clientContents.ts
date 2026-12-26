import type { Layout } from '@/core/types';
import { STAGING_ID } from '@/core/constants';
import { clientSafe } from '../engine/formatQuote';

export interface ClientContent {
  readonly name: string;
  readonly count: number;
}

/** What the drawer is made to hold, by label, back row first. Unlabelled bins share one line at the end. */
export function clientContents(layout: Layout, unnamed: string): ClientContent[] {
  const counts = new Map<string, number>();
  let plain = 0;
  const placed = layout.bins
    .filter((b) => b.layerId !== STAGING_ID)
    .sort((a, b) => b.y + b.depth - (a.y + a.depth) || a.x - b.x);
  for (const bin of placed) {
    const name = clientSafe(bin.label.trim());
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    else plain += 1;
  }
  const out = [...counts].map(([name, count]) => ({ name, count }));
  return plain > 0 ? [...out, { name: unnamed, count: plain }] : out;
}

/** A layout opened from a link is saved with a suffix the client has no use for. */
export function clientProjectName(layoutName: string): string {
  return clientSafe(layoutName.replace(/\s*\((?:imported|copy)\)/gi, '').trim());
}
