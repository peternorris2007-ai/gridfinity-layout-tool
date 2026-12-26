import { describe, expect, it } from 'vitest';
import { createDefaultLayout, STAGING_ID } from '@/core/constants';
import {
  categoryId,
  gridUnits,
  heightUnits,
  type Bin,
  type Layout,
  type StoredBaseplateParams,
} from '@/core/types';
import { DEFAULT_PRINT_SETTINGS } from '@/shared/printSettings';
import { buildQuote } from '../engine/pricing';
import { DEFAULT_PRICING_RATES, type PricingRates } from '../engine/rates';
import { buildQuoteInput, quoteRowKey } from './quoteInput';
import { BASEPLATE_GROUP_KEY, buildShoppingList, shoppingListMarkdown } from './shoppingList';

const RED = categoryId('red');
const BLUE = categoryId('blue');

function layoutWith(bins: Partial<Bin>[], extra: Partial<Layout> = {}): Layout {
  const base = createDefaultLayout();
  const layerId = base.layers[0]?.id ?? STAGING_ID;
  return {
    ...base,
    categories: [
      { id: RED, name: 'Red', color: '#ff0000' },
      { id: BLUE, name: 'Blue', color: '#0000ff' },
    ],
    bins: bins.map(
      (b, i) =>
        ({
          id: `b${i}`,
          layerId,
          x: 0,
          y: 0,
          width: 2,
          depth: 2,
          height: 6,
          category: RED,
          label: '',
          notes: '',
          ...b,
        }) as Bin
    ),
    ...extra,
  };
}

function listFor(layout: Layout, rates: PricingRates = DEFAULT_PRICING_RATES, overrides = {}) {
  const source = buildQuoteInput(layout, DEFAULT_PRINT_SETTINGS, rates, overrides, true);
  const quote = buildQuote(source.input, rates);
  return { list: buildShoppingList(layout, source, quote, rates), quote };
}

describe('buildShoppingList', () => {
  it('splits filament by category colour, skipping staged bins, with the baseplate on its own', () => {
    const { list } = listFor(
      layoutWith([{}, {}, { category: BLUE }, { layerId: STAGING_ID, category: BLUE }])
    );
    const [red, blue, baseplate] = list.filament;
    expect(red).toMatchObject({ name: 'Red', color: '#ff0000', bins: 2 });
    expect(blue).toMatchObject({ name: 'Blue', bins: 1 });
    expect(red?.grams).toBeCloseTo((blue?.grams ?? 0) * 2);
    expect(baseplate?.key).toBe(BASEPLATE_GROUP_KEY);
  });

  it('adds waste and rounds each colour up to whole rolls', () => {
    const layout = layoutWith([{}]);
    const key = quoteRowKey({
      width: gridUnits(2),
      depth: gridUnits(2),
      height: heightUnits(6),
      label: '',
    });
    const { list } = listFor(layout, DEFAULT_PRICING_RATES, {
      [key]: { grams: 960, hours: 1 },
      __baseplate__: { grams: 100, hours: 1 },
    });
    const [bins, baseplate] = list.filament;
    expect(bins?.gramsWithWaste).toBeCloseTo(1008);
    expect(bins?.rolls).toBe(2);
    expect(bins?.spareGrams).toBeCloseTo(992);
    expect(baseplate?.rolls).toBe(1);
    expect(list.totalRolls).toBe(3);
    expect(list.filamentSpend).toBeCloseTo(3 * 350);
  });

  it('uses the roll size from the rates', () => {
    const rates = { ...DEFAULT_PRICING_RATES, filamentRollGrams: 250 };
    const key = quoteRowKey({
      width: gridUnits(2),
      depth: gridUnits(2),
      height: heightUnits(6),
      label: '',
    });
    const { list } = listFor(layoutWith([{}]), rates, { [key]: { grams: 400, hours: 1 } });
    expect(list.filament[0]?.rolls).toBe(2);
    expect(list.rollPrice).toBeCloseTo(87.5);
  });

  it('counts baseplate magnets only when the baseplate has magnet holes', () => {
    expect(listFor(layoutWith([{}])).list.magnets).toBeNull();
    const withMagnets = layoutWith([{}], {
      baseplateParams: { magnetHoles: true } as unknown as StoredBaseplateParams,
    });
    const { list } = listFor(withMagnets);
    expect(list.magnets).toBe(
      Math.floor(withMagnets.drawer.width) * Math.floor(withMagnets.drawer.depth) * 4
    );
  });

  it('lists courier packaging when the quote includes delivery', () => {
    const { list } = listFor(layoutWith([{}]));
    expect(list.delivery).toBe(true);
  });

  it('copies as text with the material names left in', () => {
    const { list } = listFor(layoutWith([{}]));
    const text = shoppingListMarkdown(list, 'Kitchen', '2026-12-04', (n) => `R${n}`, 'Baseplate');
    expect(text).toContain('# Shopping list: Kitchen');
    expect(text).toContain('| Red |');
    expect(text).toContain('| Baseplate |');
    expect(text).toContain('Courier box');
  });
});
