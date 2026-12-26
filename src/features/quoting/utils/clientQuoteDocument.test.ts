import { describe, it, expect } from 'vitest';
import { createDefaultLayout, STAGING_ID } from '@/core/constants';
import { gridUnits as g, type Bin, type Layout } from '@/core/types';
import { DEFAULT_PRINT_SETTINGS } from '@/shared/printSettings';
import { buildQuote } from '../engine/pricing';
import { DEFAULT_PRICING_RATES } from '../engine/rates';
import { DEFAULT_BUSINESS_DETAILS } from '../store/quotingStore';
import { clientProjectName } from './clientContents';
import { buildQuoteInput } from './quoteInput';
import {
  clientQuoteHtml,
  drawerPlanSvg,
  formatDate,
  keysInPlanOrder,
  quoteReference,
} from './clientQuoteDocument';

function layoutWith(bins: Partial<Bin>[], name = 'Norris kitchen'): Layout {
  const base = createDefaultLayout();
  const layerId = base.layers[0]?.id ?? STAGING_ID;
  return {
    ...base,
    name,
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
          category: base.categories[0]?.id,
          label: '',
          notes: '',
          ...b,
        }) as Bin
    ),
  };
}

function html(layout: Layout, business = DEFAULT_BUSINESS_DETAILS): string {
  const rates = DEFAULT_PRICING_RATES;
  const source = buildQuoteInput(layout, DEFAULT_PRINT_SETTINGS, rates, {}, true);
  const quote = buildQuote(source.input, rates);
  return clientQuoteHtml({
    quote,
    rates,
    drawers: [{ name: layout.name, layout, items: quote.items, baseplate: quote.baseplate }],
    ref: quoteReference(layout.name, '2026-11-30'),
    project: clientProjectName(layout.name),
    business,
    date: '2026-11-30',
    channel: 'direct',
  });
}

describe('drawerPlanSvg for a client', () => {
  it('has labels and the measured size but no item numbers', () => {
    const base = layoutWith([{ label: 'Spoons' }]);
    const layout = {
      ...base,
      drawer: { ...base.drawer, measuredMm: { width: 520, depth: 470 } },
    } as Layout;
    const svg = drawerPlanSvg(layout, { numbers: false });
    expect(svg).toContain('Spoons');
    expect(svg).toContain('520 mm');
    expect(svg).not.toContain('class="num"');
  });
});

describe('a quote for several drawers', () => {
  it('has a plan and a subtotal per drawer and one setup line', () => {
    const rates = DEFAULT_PRICING_RATES;
    const layouts = [layoutWith([{ label: 'Forks' }]), layoutWith([{ label: 'Jars' }])];
    const inputs = layouts.map((l) => buildQuoteInput(l, DEFAULT_PRINT_SETTINGS, rates, {}, true));
    const [one, two] = inputs.map((r) => r.input);
    if (!one?.baseplate || !two?.baseplate) throw new Error('no baseplates');
    const quote = buildQuote(
      {
        ...one,
        items: [...one.items, ...two.items],
        furtherBaseplates: [two.baseplate],
        drawers: 2,
      },
      rates
    );
    const doc = clientQuoteHtml({
      quote,
      rates,
      drawers: layouts.map((layout, i) => ({
        name: `Drawer ${i + 1}`,
        layout,
        items: quote.items.slice(i, i + 1),
        baseplate: i === 0 ? quote.baseplate : (quote.furtherBaseplates[0] ?? null),
      })),
      ref: 'Q1',
      project: 'A client',
      business: DEFAULT_BUSINESS_DETAILS,
      date: '2026-11-30',
      channel: 'direct',
    });
    expect(doc.match(/<svg/g)).toHaveLength(2);
    expect(doc).toContain('<h2>Drawer 2</h2>');
    expect(doc.match(/This drawer/g)).toHaveLength(2);
    expect(doc.indexOf('class="grand"')).toBeLessThan(doc.indexOf('<h2>Drawer 1</h2>'));
    expect(quote.setupBreakdown.setupFees).toBe(rates.setupFeePerDrawer * 2);
    const parts = [...quote.items, quote.baseplate, ...quote.furtherBaseplates];
    expect(quote.componentsTotal).toBeCloseTo(
      parts.reduce((s, l) => s + (l?.linePrice ?? 0), 0),
      2
    );
  });
});

describe('clientQuoteHtml', () => {
  it('leaves the import suffix off the project name', () => {
    expect(html({ ...layoutWith([{}]), name: 'Main drawer (imported)' })).not.toContain('imported');
  });

  it('lists every quote line with prices and a total', () => {
    const doc = html(layoutWith([{}, {}, { x: g(2), label: 'Spoons' }]));
    expect(doc).toContain('Spoons (84 × 84 mm, 42 mm high)');
    expect(doc).toContain('Custom-fitted drawer baseplate');
    expect(doc).toContain('Packaging and courier delivery');
    expect(doc).toMatch(/class="grand"><td>Total<\/td><td class="r">R[\d,]+\.\d\d/);
  });

  it('never names the system or the material, even from user text', () => {
    const doc = html(layoutWith([{ label: 'Gridfinity PETG' }], 'My Gridfinity drawer'), {
      ...DEFAULT_BUSINESS_DETAILS,
      name: 'Gridfinity Co',
      terms: 'Printed in PETG',
    });
    expect(doc).not.toMatch(/gridfinity|petg/i);
  });

  it('escapes user text', () => {
    const doc = html(layoutWith([{ label: '<b>x</b>' }]), {
      ...DEFAULT_BUSINESS_DETAILS,
      name: 'A & B <Ltd>',
    });
    expect(doc).toContain('A &amp; B &lt;Ltd&gt;');
    expect(doc).not.toContain('<b>x</b>');
  });

  it('shows a valid-until date and the business details', () => {
    const doc = html(layoutWith([{}]), {
      name: 'Calmer Storage',
      contact: '082 000 0000\nhello@example.com',
      terms: '',
      validityDays: 30,
    });
    expect(doc).toContain('30 December 2026');
    expect(doc).toContain('082 000 0000<br>hello@example.com');
    expect(doc).not.toContain('class="terms"');
  });
});

describe('drawerPlanSvg', () => {
  it('flips grid rows so y = 0 is the bottom of the picture', () => {
    const layout = layoutWith([{ y: g(0), depth: g(1) }]);
    const depthMm = layout.drawer.depth * layout.gridUnitMm;
    const svg = drawerPlanSvg(layout);
    expect(svg).toContain(`y="${depthMm - layout.gridUnitMm + 1.5}"`);
  });

  it('numbers bins to match the quote rows and skips staged bins', () => {
    const svg = drawerPlanSvg(
      layoutWith([
        { width: g(1) },
        { x: g(2), width: g(3) },
        { x: g(5), width: g(1) },
        { layerId: STAGING_ID },
      ])
    );
    expect((svg.match(/class="bin"/g) ?? []).length).toBe(3);
    expect((svg.match(/class="num">1</g) ?? []).length).toBe(2);
    expect(svg).toContain('class="num">2<');
    expect(svg).not.toMatch(/NaN|Infinity/);
  });
});

describe('helpers', () => {
  it('formats dates and stable references', () => {
    expect(formatDate('2026-11-30')).toBe('30 November 2026');
    expect(quoteReference('Kitchen', '2026-11-30')).toBe(quoteReference('Kitchen', '2026-11-30'));
    expect(quoteReference('Kitchen', '2026-11-30')).toMatch(/^Q20261130-[0-9A-Z]{3}$/);
  });
});

describe('keysInPlanOrder', () => {
  it('orders rows back to front, then left to right', () => {
    const layout = layoutWith([
      { x: g(0), y: g(0), width: g(1), depth: g(1), label: 'front' },
      { x: g(3), y: g(2), width: g(1), depth: g(1), label: 'back right' },
      { x: g(1), y: g(2), width: g(1), depth: g(1), label: 'back left' },
    ]);
    expect(keysInPlanOrder(layout).map((k) => k.split('|')[1])).toEqual([
      'back left',
      'back right',
      'front',
    ]);
    const doc = html(layout);
    expect(doc.indexOf('back left (')).toBeLessThan(doc.indexOf('back right ('));
    expect(doc.indexOf('back right (')).toBeLessThan(doc.indexOf('front ('));
  });
});
