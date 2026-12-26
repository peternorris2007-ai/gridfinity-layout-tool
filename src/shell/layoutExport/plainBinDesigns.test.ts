import { describe, expect, it } from 'vitest';
import { STAGING_ID } from '@/core/constants';
import { binId, designId, gridUnits, heightUnits, mm } from '@/core/types';
import { createTestBin, createTestLayout } from '@/test/testUtils';
import { PLAIN_BIN_NAME, withPlainBinDesigns } from './plainBinDesigns';

const at = (id: string, x: number, width = 1) =>
  createTestBin({
    id: binId(id),
    x: gridUnits(x),
    width: gridUnits(width),
    depth: gridUnits(2),
    height: heightUnits(5),
  });

describe('withPlainBinDesigns', () => {
  it('gives every plain bin in the drawer a standard bin of its size and the layout units', () => {
    const layout = createTestLayout({
      bins: [at('a', 0), at('b', 1), at('c', 2, 2)],
      gridUnitMm: mm(40),
    });
    const { bins, designs } = withPlainBinDesigns(layout);
    expect(designs).toHaveLength(2);
    expect(designs.map((d) => d.design?.params?.width)).toEqual([1, 2]);
    expect(designs[0].design).toMatchObject({
      name: PLAIN_BIN_NAME,
      params: { depth: 2, height: 5, gridUnitMm: 40 },
    });
    expect(bins.map((b) => b.linkedDesignId)).toEqual([
      designs[0].id,
      designs[0].id,
      designs[1].id,
    ]);
    expect(layout.bins.every((b) => b.linkedDesignId === undefined)).toBe(true);
  });

  it('leaves linked and stashed bins alone', () => {
    const linked = { ...at('a', 0), linkedDesignId: designId('d1') };
    const stashed = { ...at('b', 1), layerId: STAGING_ID };
    const { bins, designs } = withPlainBinDesigns(createTestLayout({ bins: [linked, stashed] }));
    expect(bins).toEqual([linked, stashed]);
    expect(designs).toEqual([]);
  });

  it('puts the half cell of a fractional bin where the baseplate has it', () => {
    const layout = createTestLayout({ bins: [at('a', 0, 1.5), at('b', 1.5, 1.5)] });
    const { designs } = withPlainBinDesigns(layout);
    expect(designs.map((d) => d.design?.params?.fractionalEdgeX)).toEqual(['end', 'start']);
  });
});
