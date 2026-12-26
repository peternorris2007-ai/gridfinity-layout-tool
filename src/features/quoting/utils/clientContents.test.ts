import { describe, expect, it } from 'vitest';
import { createDefaultLayout, STAGING_ID } from '@/core/constants';
import type { Bin, Layout } from '@/core/types';
import { clientContents, clientProjectName } from './clientContents';

function layout(bins: Partial<Bin>[]): Layout {
  const base = createDefaultLayout();
  return {
    ...base,
    bins: bins.map(
      (b, i) =>
        ({ id: `b${i}`, layerId: 'l', x: 0, y: 0, width: 1, depth: 1, label: '', ...b }) as Bin
    ),
  };
}

describe('clientContents', () => {
  it('lists labels back row first, counts repeats and puts unlabelled bins last', () => {
    const l = layout([
      {},
      { label: 'Knives', y: 0 } as Partial<Bin>,
      { label: 'Forks', y: 4 } as Partial<Bin>,
      { label: 'Forks', y: 4 } as Partial<Bin>,
      { label: 'Stashed', layerId: STAGING_ID },
    ]);
    expect(clientContents(l, 'Open storage')).toEqual([
      { name: 'Forks', count: 2 },
      { name: 'Knives', count: 1 },
      { name: 'Open storage', count: 1 },
    ]);
  });
});

describe('clientProjectName', () => {
  it('drops the suffix saving a shared layout adds', () => {
    expect(clientProjectName('Main drawer (imported)')).toBe('Main drawer');
  });
});
