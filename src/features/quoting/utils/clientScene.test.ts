import { describe, expect, it } from 'vitest';
import { createDefaultLayout, STAGING_ID } from '@/core/constants';
import type { Bin, Layout } from '@/core/types';
import { buildClientScene, drawerSizeMm } from './clientScene';

function layout(over: Partial<Layout> = {}): Layout {
  const base = createDefaultLayout();
  const bin = {
    id: 'b1',
    layerId: base.layers[0]?.id,
    x: 1,
    y: 2,
    width: 2,
    depth: 3,
    height: 6,
    category: base.categories[0]?.id,
    label: 'Gridfinity forks',
    notes: '',
  } as Bin;
  return { ...base, bins: [bin, { ...bin, layerId: STAGING_ID } as Bin], ...over };
}

describe('buildClientScene', () => {
  it('places the placed bins and centres the grid in the measured drawer', () => {
    const base = layout();
    const measured = {
      ...base,
      drawer: { ...base.drawer, measuredMm: { width: 450, depth: 340 } },
    } as Layout;
    const scene = buildClientScene(measured, new Map(), 'Drawer');
    expect(scene.bins).toHaveLength(1);
    expect(scene.bins[0]).toMatchObject({ x: 1, y: 2, w: 2, d: 3, h: 6, lv: 0 });
    expect(scene.bins[0]?.label).not.toMatch(/gridfinity/i);
    expect(scene.W).toBe(450);
    expect(scene.slackX).toBe(450 - base.drawer.width * base.gridUnitMm);
  });

  it('keeps millimetres right on a grid with a different pitch each way', () => {
    const scene = buildClientScene({ ...layout(), gridUnitMmY: 21 } as Layout, new Map(), '');
    const bin = scene.bins[0];
    expect((bin?.y ?? 0) * scene.grid).toBe(2 * 21);
    expect((bin?.d ?? 0) * scene.grid).toBe(3 * 21);
  });
});

describe('drawerSizeMm', () => {
  it('falls back to the grid when the drawer was not measured', () => {
    const l = layout();
    expect(drawerSizeMm(l).width).toBe(l.drawer.width * l.gridUnitMm);
  });
});
