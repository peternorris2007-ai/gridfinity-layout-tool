import type { Layout } from '@/core/types';
import { STAGING_ID } from '@/core/constants';
import type { CostedLine, Quote } from '../engine/pricing';
import type { PriceChannel, PricingRates } from '../engine/rates';
import { QUOTE_HEADINGS, clientSafe, formatMoney } from '../engine/formatQuote';
import type { BusinessDetails } from '../store/quotingStore';
import { clientProjectName } from './clientContents';
import { drawerSizeMm } from './clientScene';
import { quoteRowKey } from './quoteInput';

/** One drawer with its own lines of the quote. */
export interface QuotedDrawer {
  readonly name: string;
  readonly layout: Layout;
  readonly items: readonly CostedLine[];
  readonly baseplate: CostedLine | null;
}

export interface ClientQuoteDocumentInput {
  readonly quote: Quote;
  readonly rates: PricingRates;
  readonly drawers: readonly QuotedDrawer[];
  readonly ref: string;
  /** What the quote is for: the drawer, or the client. */
  readonly project: string;
  readonly business: BusinessDetails;
  /** YYYY-MM-DD */
  readonly date: string;
  readonly channel: PriceChannel;
}

const BIN_GAP_MM = 1.5;
const FALLBACK_COLOR = '#9ca3af';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Escaped, client-safe text with line breaks kept. */
function multiline(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => esc(clientSafe(line)))
    .join('<br>');
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return formatDate(d.toISOString().slice(0, 10));
}

/** 30 November 2026: unambiguous for clients in any locale. */
export function formatDate(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Stable per layout and day, so a reprint of the same quote keeps its number. */
export function quoteReference(layoutName: string, date: string): string {
  let hash = 0;
  for (const ch of layoutName) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  const suffix = (hash % 46656).toString(36).toUpperCase().padStart(3, '0');
  return `Q${date.replace(/-/g, '')}-${suffix}`;
}

function safeColor(color: string | undefined): string {
  return color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : FALLBACK_COLOR;
}

function isLight(color: string): boolean {
  const hex = color.length < 6 ? [...color.slice(1, 4)].map((c) => c + c).join('') : color.slice(1);
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 140;
}

/** Quote rows follow sorted key order; this is that order. */
function quoteKeys(layout: Layout): string[] {
  return [...new Set(layout.bins.filter((b) => b.layerId !== STAGING_ID).map(quoteRowKey))].sort(
    (a, b) => a.localeCompare(b)
  );
}

/**
 * Quote row keys in reading order of the plan (back row first, then left to
 * right), so item numbers in the picture run in a findable order.
 */
export function keysInPlanOrder(layout: Layout): string[] {
  const first = new Map<string, readonly [number, number]>();
  for (const bin of layout.bins) {
    if (bin.layerId === STAGING_ID) continue;
    const key = quoteRowKey(bin);
    const pos = [-(bin.y + bin.depth), bin.x] as const;
    const seen = first.get(key);
    if (!seen || pos[0] < seen[0] || (pos[0] === seen[0] && pos[1] < seen[1])) first.set(key, pos);
  }
  const at = (key: string) => first.get(key) ?? ([0, 0] as const);
  return quoteKeys(layout).sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1]);
}

function itemNumbers(layout: Layout): Map<string, number> {
  return new Map(keysInPlanOrder(layout).map((key, i) => [key, i + 1]));
}

/**
 * Top-down drawer plan in millimetres. Grid y runs up from the bottom edge,
 * SVG y runs down, so rows are flipped.
 *
 * `numbers` ties each bin to its line on the quote. Without them the bins are
 * drawn solid, for a client looking at the drawer alone.
 */
export function drawerPlanSvg(layout: Layout, { numbers: numbered = true } = {}): string {
  const gx = layout.gridUnitMm;
  const gy = layout.gridUnitMmY ?? layout.gridUnitMm;
  const gridWidth = layout.drawer.width * gx;
  const gridDepth = layout.drawer.depth * gy;
  const width = Math.max(gridWidth, layout.drawer.measuredMm?.width ?? 0);
  const depth = Math.max(gridDepth, layout.drawer.measuredMm?.depth ?? 0);
  // The grid sits in the middle of the measured drawer.
  const left = (width - gridWidth) / 2;
  const front = (depth - gridDepth) / 2;
  const pad = Math.max(width, depth) * 0.08;
  const colors = new Map(layout.categories.map((c) => [c.id, safeColor(c.color)]));
  const numbers = itemNumbers(layout);
  const layerOrder = new Map(layout.layers.map((l, i) => [l.id, i]));
  const bins = layout.bins
    .filter((b) => b.layerId !== STAGING_ID)
    .sort((a, b) => (layerOrder.get(a.layerId) ?? 0) - (layerOrder.get(b.layerId) ?? 0));

  const font = Math.max(width, depth) / 45;
  const parts: string[] = [`<rect x="0" y="0" width="${width}" height="${depth}" class="drawer"/>`];
  for (const bin of bins) {
    const x = left + bin.x * gx + BIN_GAP_MM;
    const y = depth - front - (bin.y + bin.depth) * gy + BIN_GAP_MM;
    const w = bin.width * gx - BIN_GAP_MM * 2;
    const h = bin.depth * gy - BIN_GAP_MM * 2;
    const color = colors.get(bin.category) ?? FALLBACK_COLOR;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const num = numbers.get(quoteRowKey(bin)) ?? 0;
    const label = clientSafe(bin.label.trim());
    const vertical = h > w * 1.4;
    const span = (vertical ? h : w) - font;
    const labelSize = label ? Math.min(font, span / (label.length * 0.6)) : 0;
    const showLabel = labelSize >= font * (numbered ? 0.45 : 0.7);
    if (!numbered) {
      const ink = isLight(color) ? '#241c1c' : '#f6efeb';
      parts.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${color}"/>`,
        showLabel
          ? `<text x="${cx}" y="${cy}" font-size="${labelSize}" class="label" style="fill:${ink}"${vertical ? ` transform="rotate(-90 ${cx} ${cy})"` : ''}>${esc(label)}</text>`
          : ''
      );
      continue;
    }
    const badgeR = Math.min(font * 0.8, w / 2.5, h / 2.5);
    const badgeY = showLabel && !vertical ? cy - font * 0.7 : cy;
    const badgeX = showLabel && vertical ? cx - font * 0.7 : cx;

    parts.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(4, w / 6)}" fill="${color}" fill-opacity="0.22" stroke="${color}" class="bin"/>`,
      `<circle cx="${badgeX}" cy="${badgeY}" r="${badgeR}" class="badge"/>`,
      `<text x="${badgeX}" y="${badgeY}" font-size="${badgeR * 1.15}" class="num">${num}</text>`
    );
    if (showLabel) {
      const tx = vertical ? cx + font * 0.7 : cx;
      const ty = vertical ? cy : cy + font * 0.7;
      const rotate = vertical ? ` transform="rotate(-90 ${tx} ${ty})"` : '';
      parts.push(
        `<text x="${tx}" y="${ty}" font-size="${labelSize}" class="label"${rotate}>${esc(label)}</text>`
      );
    }
  }

  const dimY = depth + pad * 0.45;
  const dimX = -pad * 0.45;
  parts.push(
    `<line x1="0" y1="${dimY}" x2="${width}" y2="${dimY}" class="dim"/>`,
    `<text x="${width / 2}" y="${dimY + font * 1.1}" font-size="${font}" class="dimtext">${Math.round(width)} mm</text>`,
    `<line x1="${dimX}" y1="0" x2="${dimX}" y2="${depth}" class="dim"/>`,
    `<text x="${dimX - font * 0.9}" y="${depth / 2}" font-size="${font}" class="dimtext" transform="rotate(-90 ${dimX - font * 0.9} ${depth / 2})">${Math.round(depth)} mm</text>`
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad * 0.2} ${width + pad * 1.2} ${depth + pad * 1.2}" role="img" aria-label="Drawer plan">${parts.join('')}</svg>`;
}

/** The bordeaux and stone look of the client screens, on white paper. */
const STYLES = `
@font-face { font-family: Marcellus; src: url(/planner/fonts/marcellus-latin-400-normal.woff2) format("woff2"); }
@font-face { font-family: "Hanken Grotesk"; font-weight: 400; src: url(/planner/fonts/hanken-grotesk-latin-400-normal.woff2) format("woff2"); }
@font-face { font-family: "Hanken Grotesk"; font-weight: 500 600; src: url(/planner/fonts/hanken-grotesk-latin-500-normal.woff2) format("woff2"); }
@page { size: A4 portrait; margin: 18mm 18mm 20mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: "Hanken Grotesk", Helvetica, Arial, sans-serif; color: #241c1c; font-size: 10pt; line-height: 1.5; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12mm; padding-bottom: 8mm; border-bottom: 1px solid #4a1620; }
.biz-name, .doc-title, .project, .totals .grand td { font-family: Marcellus, Georgia, serif; font-weight: 400; }
.biz-name { font-size: 21pt; line-height: 1.15; color: #4a1620; }
.biz-contact { color: #6b5f5c; font-size: 9pt; margin-top: 2mm; }
.doc { text-align: right; }
.doc-title { font-size: 21pt; line-height: 1.15; }
.doc dl { display: grid; grid-template-columns: auto auto; gap: 0.5mm 5mm; margin: 2.5mm 0 0; font-size: 9pt; }
.doc dt { color: #6b5f5c; } .doc dd { margin: 0; }
.for { margin: 9mm 0 6mm; }
.project { font-size: 17pt; line-height: 1.25; }
.subtitle { color: #6b5f5c; }
figure { margin: 0 0 9mm; break-inside: avoid; }
figure svg { display: block; width: 100%; max-height: 88mm; }
figcaption { font-size: 8.5pt; color: #6b5f5c; margin-top: 2mm; text-align: center; }
.drawer { fill: #f5f2ef; stroke: #b9aea8; stroke-width: 1; }
.bin { stroke-width: 1; }
.badge { fill: #4a1620; }
.num { fill: #fff; font-weight: 500; text-anchor: middle; dominant-baseline: central; }
.label { fill: #241c1c; text-anchor: middle; dominant-baseline: central; font-weight: 500; }
.dim { stroke: #b9aea8; stroke-width: 0.8; }
.dimtext { fill: #6b5f5c; text-anchor: middle; dominant-baseline: central; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 9pt; color: #6b5f5c; font-weight: 400; padding: 2mm; border-bottom: 1px solid #4a1620; }
td { padding: 1.8mm 2mm; border-bottom: 1px solid #e6dfda; vertical-align: top; }
tr { break-inside: avoid; }
.n { width: 8mm; color: #6b5f5c; }
.r { text-align: right; white-space: nowrap; font-variant-numeric: lining-nums tabular-nums; }
.part { break-before: page; }
.part figure { margin-bottom: 5mm; }
.part figure svg { max-height: 70mm; }
.part td { padding: 1mm 2mm; }
.part h2 { font-family: Marcellus, Georgia, serif; font-weight: 400; font-size: 15pt; margin: 0 0 4mm; }
.sum td { border-bottom: 0; font-weight: 500; }
.totals { margin: 6mm 0 0 auto; width: 92mm; break-inside: avoid; }
.totals td { border: 0; padding: 1.2mm 2mm; }
.totals .grand td { border-top: 1px solid #4a1620; border-bottom: 0; padding-top: 3mm; font-size: 15pt; color: #4a1620; }
.totals.brief { width: 100%; }
.brief td { border-bottom: 1px solid #e6dfda; padding: 2.6mm 2mm; }
.note { margin-top: 9mm; color: #6b5f5c; font-size: 9pt; break-inside: avoid; }
.terms { margin-top: 5mm; font-size: 9pt; break-inside: avoid; }
.terms h3 { font-size: 9pt; font-weight: 500; margin: 0 0 1mm; }
.foot { margin-top: 10mm; padding-top: 4mm; border-top: 1px solid #e6dfda; text-align: center; font-size: 8.5pt; color: #6b5f5c; }
`;

/** The drawer's lines in the order its plan is numbered. */
function planOrder({ layout, items }: QuotedDrawer): readonly CostedLine[] {
  const sortedKeys = quoteKeys(layout);
  // Keys and quote items come from the same layout, so they line up one to one.
  return sortedKeys.length === items.length
    ? keysInPlanOrder(layout).flatMap((key) => items.slice(sortedKeys.indexOf(key)).slice(0, 1))
    : items;
}

type Money = (n: number) => string;

const lineRow = (n: string, name: string, quantity: number, unit: string, total: string): string =>
  `<tr><td class="n">${n}</td><td>${name}</td><td class="r">${quantity}</td><td class="r">${unit}</td><td class="r">${total}</td></tr>`;

const itemTable = (rows: readonly string[]): string => `<table>
  <thead><tr><th class="n">#</th><th>Item</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr></thead>
  <tbody>${rows.join('')}</tbody>
</table>`;

function drawerFigure(layout: Layout): string {
  const { width, depth } = drawerSizeMm(layout);
  const size = `${Math.round(width)} × ${Math.round(depth)} mm`;
  const caption = layout.drawer.measuredMm
    ? `Top view. Drawer interior measured at ${size}. Numbers match the items below.`
    : `Top view, ${size}. Numbers match the items below.`;
  return `<figure>${drawerPlanSvg(layout)}<figcaption>${esc(caption)}</figcaption></figure>`;
}

function drawerRows(drawer: QuotedDrawer, m: Money): string[] {
  const rows = planOrder(drawer).map((line, i) =>
    lineRow(
      String(i + 1),
      esc(clientSafe(line.description)),
      line.quantity,
      m(line.unitPrice),
      m(line.linePrice)
    )
  );
  if (drawer.baseplate) {
    const price = m(drawer.baseplate.linePrice);
    rows.push(lineRow('', 'Custom-fitted drawer baseplate', 1, price, price));
  }
  return rows;
}

function drawerTotal({ items, baseplate }: QuotedDrawer): number {
  return items.reduce((sum, l) => sum + l.linePrice, baseplate?.linePrice ?? 0);
}

/** A standalone, printable HTML client quote. Every client-visible string passes `clientSafe`. */
export function clientQuoteHtml({
  quote,
  rates,
  drawers,
  ref,
  project,
  business,
  date,
  channel,
}: ClientQuoteDocumentInput): string {
  const m = (n: number) => esc(formatMoney(n, rates.currencySymbol).replace('−', '-'));
  const heading = esc(QUOTE_HEADINGS[channel]);
  const title = channel === 'trade' ? 'Trade quote' : 'Quote';

  const setupRow = lineRow(
    '',
    'Drawer measurement, layout design and setup',
    1,
    m(quote.setupLine),
    m(quote.setupLine)
  );
  const single = drawers.length === 1;
  const sections = drawers.map((drawer) => {
    const rows = drawerRows(drawer, m);
    const figure = drawerFigure(drawer.layout);
    if (single) return `${figure}\n${itemTable([...rows, setupRow])}`;
    rows.push(
      `<tr class="sum"><td></td><td colspan="3">This drawer</td><td class="r">${m(drawerTotal(drawer))}</td></tr>`
    );
    return `<section class="part"><h2>${esc(clientProjectName(drawer.name))}</h2>${figure}\n${itemTable(rows)}</section>`;
  });

  // Several drawers: the first page has it all in brief, then a page for each.
  const components = single
    ? [['Storage components', quote.componentsTotal] as const]
    : drawers.map((d) => [clientProjectName(d.name), drawerTotal(d)] as const);
  const totals: string[] = [
    ...components.map(
      ([name, price]) => `<tr><td>${esc(name)}</td><td class="r">${m(price)}</td></tr>`
    ),
    `<tr><td>Design, layout and setup</td><td class="r">${m(quote.setupLine)}</td></tr>`,
    `<tr><td>${quote.deliveryLine > 0 ? 'Packaging and courier delivery' : 'Collection'}</td><td class="r">${m(quote.deliveryLine)}</td></tr>`,
  ];
  if (quote.paymentFee > 0)
    totals.push(`<tr><td>Card payment fee</td><td class="r">${m(quote.paymentFee)}</td></tr>`);
  if (rates.vatEnabled) {
    totals.push(
      `<tr><td>Subtotal (excl. VAT)</td><td class="r">${m(quote.subtotalExVat)}</td></tr>`,
      `<tr><td>VAT (${Math.round(rates.vatRate * 100)}%)</td><td class="r">${m(quote.vat)}</td></tr>`
    );
  }
  totals.push(
    `<tr class="grand"><td>Total${rates.vatEnabled ? ' (incl. VAT)' : ''}</td><td class="r">${m(quote.total)}</td></tr>`
  );

  const validity =
    business.validityDays > 0
      ? `<dt>Valid until</dt><dd>${esc(addDays(date, business.validityDays))}</dd>`
      : '';
  const bizName = business.name.trim();
  const contactLine = business.contact
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => esc(clientSafe(l)))
    .join(' · ');
  const terms = business.terms.trim()
    ? `<section class="terms"><h3>Terms</h3>${multiline(business.terms)}</section>`
    : '';
  const foot = bizName
    ? `<footer class="foot">${esc(clientSafe(bizName))}${contactLine ? ` · ${contactLine}` : ''}</footer>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(`${title} ${ref} - ${project}`)}</title>
<style>${STYLES}</style>
</head>
<body>
<header class="top">
  <div>
    ${bizName ? `<div class="biz-name">${esc(clientSafe(bizName))}</div>` : ''}
    ${business.contact.trim() ? `<div class="biz-contact">${multiline(business.contact)}</div>` : ''}
  </div>
  <div class="doc">
    <div class="doc-title">${title}</div>
    <dl><dt>Reference</dt><dd>${ref}</dd><dt>Date</dt><dd>${esc(formatDate(date))}</dd>${validity}</dl>
  </div>
</header>
<section class="for">
  <div class="project">${esc(clientSafe(project))}</div>
  <div class="subtitle">${heading.replace(/^[^:]*:\s*/, '')}</div>
</section>
${single ? sections.join('') : ''}
<table class="totals${single ? '' : ' brief'}"><tbody>${totals.join('')}</tbody></table>
<p class="note">All components are custom-made to your exact drawer dimensions in a high-durability material engineered for daily kitchen use.</p>
${terms}
${foot}
${single ? '' : sections.join('\n')}
</body>
</html>`;
}
