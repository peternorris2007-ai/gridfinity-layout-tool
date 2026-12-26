import type { Layout } from '@/core/types';
import { STAGING_ID, calcMaxGridUnits } from '@/core/constants';
import {
  OVERHEAD_MINUTES,
  estimateStandardBinFilament,
  type PrintSettings,
} from '@/shared/printSettings';
import type { QuoteInput, QuoteItemInput } from '../engine/pricing';
import type { PricingRates } from '../engine/rates';
import type { DesignEstimates } from '@/shared/hooks/useLinkedDesignEstimates';
import type { DesignFeatures } from '@/shared/utils/designPrintEstimate';
import type { SlicerFigures } from '../store/quotingStore';

export const BASEPLATE_ROW_KEY = '__baseplate__';

/** Mirrors the print list's bed packing allowance. */
const BED_PACKING_EFFICIENCY = 0.85;

export interface QuoteRow {
  readonly key: string;
  readonly description: string;
  readonly detail: string;
  readonly quantity: number;
  /** Tool estimate per unit, before calibration, plate warm-up excluded. */
  readonly estimate: SlicerFigures;
  readonly slicer: SlicerFigures | null;
  /** Where `slicer` was stored: figures typed before custom bins had their own rows sit under the plain key. */
  readonly slicerKey: string;
  /**
   * `missing`: the custom design could not be read, so this is priced as a plain bin.
   * `rough`: the estimate is weak for this design. Slicer figures settle both.
   */
  readonly warning: 'missing' | 'rough' | null;
}

export interface QuoteInputResult {
  readonly rows: readonly QuoteRow[];
  readonly baseplateCells: number;
  readonly baseplateSlicer: SlicerFigures | null;
  readonly input: QuoteInput;
}

type RowBin = Pick<
  Layout['bins'][number],
  'width' | 'depth' | 'height' | 'label' | 'linkedDesignId'
>;

const plainRowKey = (bin: RowBin): string =>
  `${bin.width}x${bin.depth}x${bin.height}|${bin.label.trim()}`;

/** Groups identical bins into one quote row; rows are sorted by this key. */
export function quoteRowKey(bin: RowBin): string {
  return bin.linkedDesignId ? `${plainRowKey(bin)}|${bin.linkedDesignId}` : plainRowKey(bin);
}

/** What a custom bin has inside, in a client's words. */
export function describeFeatures(f: DesignFeatures): string[] {
  const out: string[] = [];
  if (f.compartments > 1) out.push(`${f.compartments} compartments`);
  if (f.shapedPockets) out.push('shaped pockets');
  if (f.scoop) out.push('scoop front');
  if (f.labelShelf) out.push('label shelf');
  if (f.fingerDips) out.push('finger dips');
  if (f.patternedWalls) out.push('patterned walls');
  if (f.lid) out.push('lid');
  return out;
}

/** Client-facing size in millimetres: nominal footprint and body height. */
export function describeBin(
  widthMm: number,
  depthMm: number,
  heightMm: number,
  label: string,
  features: readonly string[] = []
): string {
  const size = [
    `${Math.round(widthMm)} × ${Math.round(depthMm)} mm`,
    `${Math.round(heightMm)} mm high`,
    ...features,
  ].join(', ');
  return label.trim() ? `${label.trim()} (${size})` : `Storage bin ${size}`;
}

/** Internal-only grid size, e.g. "2×3 grid, 6u". */
export function gridSize(width: number, depth: number, height: number): string {
  return `${width}×${depth} grid, ${height}u`;
}

/**
 * Plate warm-up is per plate, not per bin: this is what it adds to every hour
 * of the estimated rows. Slicer figures already include it. Worked out over all
 * drawers of a quote together, or equal bins in two drawers differ by cents.
 */
export function warmUpShare(
  drawers: readonly { readonly rows: readonly QuoteRow[]; readonly plates: number }[]
): number {
  const hours = drawers
    .flatMap((d) => d.rows)
    .filter((r) => !r.slicer)
    .reduce((s, r) => s + r.estimate.hours * r.quantity, 0);
  const plates = drawers.reduce((s, d) => s + d.plates, 0);
  return hours > 0 ? (plates * OVERHEAD_MINUTES) / 60 / hours : 0;
}

export function quoteItems(rows: readonly QuoteRow[], warmUp: number): QuoteItemInput[] {
  return rows.map(({ description, detail, quantity, slicer, estimate }) => ({
    description,
    detail,
    quantity,
    ...(slicer
      ? { ...slicer, source: 'slicer' }
      : { grams: estimate.grams, hours: estimate.hours * (1 + warmUp), source: 'estimate' }),
  }));
}

/**
 * Turn a layout into quote lines: placed bins grouped by size and label, a
 * plate count from the bed size, and baseplate figures from the drawer area.
 */
export function buildQuoteInput(
  layout: Layout,
  printSettings: PrintSettings,
  rates: PricingRates,
  overrides: Readonly<Partial<Record<string, SlicerFigures>>>,
  delivery: boolean,
  designs: DesignEstimates = new Map()
): QuoteInputResult {
  const gridUnitMmY = layout.gridUnitMmY ?? layout.gridUnitMm;
  const groups = new Map<
    string,
    {
      width: number;
      depth: number;
      height: number;
      label: string;
      quantity: number;
      designId: Layout['bins'][number]['linkedDesignId'];
      plainKey: string;
    }
  >();
  let footprint = 0;
  for (const bin of layout.bins) {
    if (bin.layerId === STAGING_ID) continue;
    const label = bin.label.trim();
    const key = quoteRowKey(bin);
    const g = groups.get(key);
    if (g) g.quantity += 1;
    else
      groups.set(key, {
        width: bin.width,
        depth: bin.depth,
        height: bin.height,
        label,
        quantity: 1,
        designId: bin.linkedDesignId,
        plainKey: plainRowKey(bin),
      });
    footprint += bin.width * bin.depth;
  }

  const bed = calcMaxGridUnits(
    layout.printBedSize,
    layout.gridUnitMm,
    layout.printBedDepth,
    gridUnitMmY
  );
  const usable = bed.width * bed.depth * BED_PACKING_EFFICIENCY;
  const plates = footprint <= 0 ? 0 : Math.max(1, Math.ceil(footprint / Math.max(usable, 1)));

  const rows: QuoteRow[] = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, g]) => {
      const est = estimateStandardBinFilament(
        g.width,
        g.depth,
        g.height,
        printSettings,
        layout.gridUnitMm,
        layout.heightUnitMm,
        gridUnitMmY,
        layout.lowProfileBase === true
      );
      const design = g.designId ? designs.get(g.designId) : undefined;
      const slicerKey = overrides[key] || groups.has(g.plainKey) ? key : g.plainKey;
      return {
        key,
        description: describeBin(
          g.width * layout.gridUnitMm,
          g.depth * gridUnitMmY,
          g.height * layout.heightUnitMm,
          g.label,
          design ? describeFeatures(design.features) : []
        ),
        detail: gridSize(g.width, g.depth, g.height),
        quantity: g.quantity,
        estimate: design
          ? { grams: design.grams, hours: design.hours }
          : {
              grams: est.gramsFilament,
              hours: Math.max(0, est.printTimeMinutes - OVERHEAD_MINUTES) / 60,
            },
        slicer: overrides[slicerKey] ?? null,
        slicerKey,
        warning: design === null ? 'missing' : design?.rough ? 'rough' : null,
      };
    });

  const items = quoteItems(rows, warmUpShare([{ rows, plates }]));

  const baseplateCells = layout.drawer.width * layout.drawer.depth;
  const baseplateSlicer = overrides[BASEPLATE_ROW_KEY] ?? null;
  const baseplate = baseplateSlicer
    ? { ...baseplateSlicer, source: 'slicer' as const }
    : {
        grams: baseplateCells * rates.baseplateGramsPerCell,
        hours: baseplateCells * rates.baseplateHoursPerCell,
        source: 'rate' as const,
      };

  return {
    rows,
    baseplateCells,
    baseplateSlicer,
    input: { items, baseplate, drawers: 1, plates, delivery },
  };
}
