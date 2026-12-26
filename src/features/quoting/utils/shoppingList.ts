import { STAGING_ID } from '@/core/constants';
import type { Layout } from '@/core/types';
import type { Quote } from '../engine/pricing';
import type { PricingRates } from '../engine/rates';
import { quoteRowKey, type QuoteInputResult } from './quoteInput';

export const BASEPLATE_GROUP_KEY = '__baseplate__';

/** Magnets in a standard baseplate cell, one per corner. */
const MAGNETS_PER_CELL = 4;

/** Filament for one colour: the layout's categories stand in for colours. */
export interface FilamentGroup {
  readonly key: string;
  /** Category name, or empty for the baseplate. */
  readonly name: string;
  /** Hex colour, or null for the baseplate. */
  readonly color: string | null;
  /** Bins in this colour; 0 for the baseplate. */
  readonly bins: number;
  /** Calibrated, before waste. */
  readonly grams: number;
  readonly gramsWithWaste: number;
  readonly rolls: number;
  /** Left on the last roll once this colour is printed. */
  readonly spareGrams: number;
}

export interface ShoppingList {
  readonly filament: readonly FilamentGroup[];
  readonly totalGrams: number;
  readonly totalGramsWithWaste: number;
  /** Summed per colour: a roll of one colour cannot cover another. */
  readonly totalRolls: number;
  readonly rollGrams: number;
  readonly rollPrice: number;
  readonly filamentSpend: number;
  readonly wastePercent: number;
  readonly plates: number;
  readonly printHours: number;
  /** Null when the baseplate has no magnet holes, or no baseplate is quoted. */
  readonly magnets: number | null;
  readonly delivery: boolean;
  readonly courierCost: number;
  readonly usesEstimates: boolean;
}

function group(
  key: string,
  name: string,
  color: string | null,
  bins: number,
  grams: number,
  rates: PricingRates
): FilamentGroup {
  const gramsWithWaste = grams * (1 + rates.scrapBuffer);
  // Tolerance stops 1000.0000001 g from buying a second roll.
  const rolls = gramsWithWaste > 0 ? Math.ceil(gramsWithWaste / rates.filamentRollGrams - 1e-9) : 0;
  return {
    key,
    name,
    color,
    bins,
    grams,
    gramsWithWaste,
    rolls,
    spareGrams: rolls * rates.filamentRollGrams - gramsWithWaste,
  };
}

/**
 * What to buy for a quote: filament per colour in whole rolls, magnets for the
 * baseplate, and courier packaging. Grams come from the quote's own lines, so
 * slicer figures and calibration carry through.
 */
export function buildShoppingList(
  layout: Layout,
  source: QuoteInputResult,
  quote: Quote,
  rates: PricingRates
): ShoppingList {
  const gramsPerUnit = new Map<string, number>();
  source.rows.forEach((row, idx) => {
    const line = quote.items.at(idx);
    if (line) gramsPerUnit.set(row.key, line.grams);
  });

  const byCategory = new Map<string, { bins: number; grams: number }>();
  for (const bin of layout.bins) {
    if (bin.layerId === STAGING_ID) continue;
    const grams = gramsPerUnit.get(quoteRowKey(bin)) ?? 0;
    const g = byCategory.get(bin.category);
    if (g) {
      g.bins += 1;
      g.grams += grams;
    } else byCategory.set(bin.category, { bins: 1, grams });
  }

  const filament: FilamentGroup[] = [...byCategory.entries()]
    .map(([id, g]) => {
      const category = layout.categories.find((c) => c.id === id);
      return group(id, category?.name ?? '', category?.color ?? null, g.bins, g.grams, rates);
    })
    .sort((a, b) => b.grams - a.grams);
  if (quote.baseplate) {
    filament.push(group(BASEPLATE_GROUP_KEY, '', null, 0, quote.baseplate.grams, rates));
  }

  const totalGrams = filament.reduce((s, g) => s + g.grams, 0);
  const totalRolls = filament.reduce((s, g) => s + g.rolls, 0);
  const rollPrice = (rates.filamentRollGrams / 1000) * rates.filamentCostPerKg;
  const wholeCells = Math.floor(layout.drawer.width) * Math.floor(layout.drawer.depth);

  return {
    filament,
    totalGrams,
    totalGramsWithWaste: totalGrams * (1 + rates.scrapBuffer),
    totalRolls,
    rollGrams: rates.filamentRollGrams,
    rollPrice,
    filamentSpend: totalRolls * rollPrice,
    wastePercent: rates.scrapBuffer * 100,
    plates: source.input.plates,
    printHours: quote.internal.printHours,
    magnets:
      quote.baseplate && layout.baseplateParams?.magnetHoles === true
        ? wholeCells * MAGNETS_PER_CELL
        : null,
    delivery: quote.deliveryLine > 0,
    courierCost: quote.internal.deliveryCost,
    usesEstimates: quote.internal.usesCalibratedEstimates,
  };
}

const kg = (grams: number): string => `${(grams / 1000).toFixed(2)} kg`;

/** Plain-text list for pasting into a note or a supplier order. */
export function shoppingListMarkdown(
  list: ShoppingList,
  layoutName: string,
  date: string,
  money: (n: number) => string,
  baseplateName: string
): string {
  const rows = list.filament.map((g) => {
    const name = g.key === BASEPLATE_GROUP_KEY ? baseplateName : g.name || '—';
    return `| ${name} | ${Math.round(g.gramsWithWaste)} g | ${g.rolls} | ${Math.round(g.spareGrams)} g |`;
  });
  const lines = [
    `# Shopping list: ${layoutName}`,
    '',
    `Date: ${date}. Internal, not for the client.`,
    '',
    `## Filament (${list.rollGrams} g rolls, ${list.wastePercent.toFixed(0)}% waste included)`,
    '',
    '| Colour | Needed | Rolls | Spare |',
    '| --- | ---: | ---: | ---: |',
    ...rows,
    `| **Total** | **${Math.round(list.totalGramsWithWaste)} g (${kg(list.totalGramsWithWaste)})** | **${list.totalRolls}** | |`,
    '',
    `Rolls cost about ${money(list.filamentSpend)} (${money(list.rollPrice)} each).`,
    '',
    '## Other',
    '',
  ];
  if (list.magnets !== null) lines.push(`- Baseplate magnets: ${list.magnets}`);
  if (list.delivery) {
    lines.push(
      `- Courier box and packaging: 1${list.courierCost > 0 ? ` (${money(list.courierCost)} with courier)` : ''}`
    );
  }
  lines.push(`- Print plates: ${list.plates}`, `- Print time: ${list.printHours.toFixed(1)} h`);
  return lines.join('\n');
}
