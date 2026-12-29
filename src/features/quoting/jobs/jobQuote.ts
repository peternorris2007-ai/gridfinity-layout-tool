import type { PrintSettings } from '@/shared/printSettings';
import type { DesignEstimates } from '@/shared/hooks/useLinkedDesignEstimates';
import type { Layout } from '@/core/types';
import { buildQuote, type Quote } from '../engine/pricing';
import type { PricingRates } from '../engine/rates';
import type { QuotedDrawer } from '../utils/clientQuoteDocument';
import { buildQuoteInput, quoteItems, warmUpShare } from '../utils/quoteInput';
import { estimatesOf, layoutOf } from './drawerLayout';
import { isToFill, type Job } from './job';

export interface JobQuoteDrawer extends QuotedDrawer {
  readonly id: string;
  readonly designs: DesignEstimates;
  /** Bins and baseplate, before setup and delivery. */
  readonly total: number;
  /** Some bins need a look on the Internal breakdown tab. */
  readonly needsCheck: boolean;
}

export interface JobQuote {
  readonly quote: Quote;
  readonly drawers: readonly JobQuoteDrawer[];
  /** Names of drawers that could not be read, and so are not in the quote. */
  readonly unreadable: readonly string[];
  /** Names of drawers with nothing in them yet, which are not in the quote either. */
  readonly toFill: readonly string[];
}

/** One quote over all drawers: setup per drawer, delivery and any minimum once. */
export function buildJobQuote(job: Job, rates: PricingRates, settings: PrintSettings): JobQuote {
  const readable = job.drawers.flatMap((drawer) => {
    if (isToFill(drawer)) return [];
    const layout: Layout | null = layoutOf(drawer);
    if (!layout) return [];
    const designs = estimatesOf(drawer, settings);
    const source = buildQuoteInput(layout, settings, rates, drawer.figures, job.delivery, designs);
    return [{ drawer, layout, designs, source }];
  });
  const warmUp = warmUpShare(
    readable.map(({ source }) => ({ rows: source.rows, plates: source.input.plates }))
  );
  const inputs = readable.map(({ source }) => ({
    ...source.input,
    items: quoteItems(source.rows, warmUp),
  }));
  const plates = inputs.flatMap((i) => (i.baseplate ? [i.baseplate] : []));
  const quote = buildQuote(
    {
      items: inputs.flatMap((i) => i.items),
      baseplate: plates[0],
      furtherBaseplates: plates.slice(1),
      drawers: inputs.length,
      plates: inputs.reduce((sum, i) => sum + i.plates, 0),
      delivery: job.delivery && inputs.length > 0,
      channel: job.channel,
    },
    rates
  );

  const baseplates = [quote.baseplate, ...quote.furtherBaseplates];
  let at = 0;
  const drawers = readable.map(({ drawer, layout, designs, source }, i) => {
    const items = quote.items.slice(at, (at += source.input.items.length));
    const baseplate = baseplates[i] ?? null;
    return {
      id: drawer.id,
      name: drawer.name,
      layout,
      designs,
      items,
      baseplate,
      total: items.reduce((sum, l) => sum + l.linePrice, baseplate?.linePrice ?? 0),
      needsCheck: source.rows.some((r) => r.warning !== null && !r.slicer),
    };
  });
  const read = new Set(drawers.map((d) => d.id));
  return {
    quote,
    drawers,
    unreadable: job.drawers.filter((d) => !read.has(d.id) && !isToFill(d)).map((d) => d.name),
    toFill: job.drawers.filter(isToFill).map((d) => d.name),
  };
}
