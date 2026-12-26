import { describe, expect, it } from 'vitest';
import { gridUnits, heightUnits } from '@/core/types';
import { DEFAULT_BIN_PARAMS } from '@/shared/constants/bin';
import { DEFAULT_PRINT_SETTINGS } from '@/shared/printSettings';
import { createTestBin, createTestLayout } from '@/test/testUtils';
import { DEFAULT_PRICING_RATES } from '../engine/rates';
import type { JobDrawer } from './job';
import { newJob } from './job';
import { buildJobQuote } from './jobQuote';

const plain = (id: string, bins: number): JobDrawer => ({
  id,
  name: `Drawer ${id}`,
  figures: {},
  layout: {
    ...createTestLayout({
      bins: Array.from({ length: bins }, (_, x) =>
        createTestBin({ x: gridUnits(x), height: heightUnits(6), label: 'Same' })
      ),
    }),
  },
});

const quoteOf = (drawers: JobDrawer[], extra = {}) =>
  buildJobQuote(
    { ...newJob('A', new Date(0)), drawers, ...extra },
    DEFAULT_PRICING_RATES,
    DEFAULT_PRINT_SETTINGS
  );

describe('buildJobQuote', () => {
  it('charges setup per drawer and delivery once, and adds up', () => {
    const { quote, drawers } = quoteOf([plain('1', 2), plain('2', 3)]);
    expect(quote.setupBreakdown.setupFees).toBe(DEFAULT_PRICING_RATES.setupFeePerDrawer * 2);
    expect(quote.deliveryLine).toBe(DEFAULT_PRICING_RATES.deliveryFee);
    expect(drawers.map((d) => d.items[0]?.quantity)).toEqual([2, 3]);
    expect(drawers[0]!.total + drawers[1]!.total).toBeCloseTo(quote.componentsTotal, 2);
  });

  it('prices the same bin the same in every drawer', () => {
    const { drawers } = quoteOf([plain('1', 1), plain('2', 4)]);
    expect(drawers[0]?.items[0]?.unitPrice).toBe(drawers[1]?.items[0]?.unitPrice);
  });

  it('prices a custom bin from the design that travels with the drawer', () => {
    const drawer = plain('1', 1);
    const [bin] = createTestLayout({ bins: [createTestBin({ label: 'Same' })] }).bins;
    const custom = {
      ...drawer,
      layout: {
        ...drawer.layout,
        bins: [{ ...bin, linkedDesignId: 'design_1' }],
        linkedDesigns: [{ id: 'design_1', name: 'X', params: { ...DEFAULT_BIN_PARAMS } }],
      },
    };
    expect(quoteOf([custom]).drawers[0]?.needsCheck).toBe(false);
    const missing = { ...custom, layout: { ...custom.layout, linkedDesigns: [] } };
    expect(quoteOf([missing]).drawers[0]?.needsCheck).toBe(true);
  });

  it('names drawers it cannot read and quotes the rest', () => {
    const broken = { id: 'x', name: 'Broken', layout: { bins: 7 }, figures: {} };
    const { quote, unreadable } = quoteOf([plain('1', 1), broken]);
    expect(unreadable).toEqual(['Broken']);
    expect(quote.items).toHaveLength(1);
  });

  it('is nothing for a job without drawers', () => {
    expect(quoteOf([]).quote.deliveryLine).toBe(0);
  });
});
