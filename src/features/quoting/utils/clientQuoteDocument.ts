import type { Layout } from '@/core/types';
import { STAGING_ID } from '@/core/constants';
import type { Quote } from '../engine/pricing';
import type { PriceChannel, PricingRates } from '../engine/rates';
import { QUOTE_HEADINGS, clientSafe, formatMoney } from '../engine/formatQuote';
import type { BusinessDetails } from '../store/quotingStore';
import { quoteRowKey } from './quoteInput';

export interface ClientQuoteDocumentInput {
  readonly quote: Quote;
  readonly rates: PricingRates;
  readonly layout: Layout;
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
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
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
 */
export function drawerPlanSvg(layout: Layout): string {
  const gx = layout.gridUnitMm;
  const gy = layout.gridUnitMmY ?? layout.gridUnitMm;
  const width = layout.drawer.width * gx;
  const depth = layout.drawer.depth * gy;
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
    const x = bin.x * gx + BIN_GAP_MM;
    const y = depth - (bin.y + bin.depth) * gy + BIN_GAP_MM;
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
    const showLabel = labelSize >= font * 0.45;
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

const STYLES = `
@page { size: A4 portrait; margin: 16mm 15mm 18mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; color: #1f2933; font-size: 10pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12mm; padding-bottom: 6mm; border-bottom: 2px solid #1f2933; }
.biz-name { font-size: 17pt; font-weight: 700; letter-spacing: -0.01em; }
.biz-contact { color: #52606d; font-size: 9pt; margin-top: 1.5mm; }
.doc { text-align: right; }
.doc-title { font-size: 20pt; font-weight: 300; letter-spacing: 0.12em; text-transform: uppercase; }
.doc dl { display: grid; grid-template-columns: auto auto; gap: 0.5mm 4mm; margin: 2mm 0 0; font-size: 9pt; }
.doc dt { color: #7b8794; } .doc dd { margin: 0; font-weight: 600; }
.for { margin: 6mm 0 4mm; }
.eyebrow { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.1em; color: #7b8794; }
.project { font-size: 13pt; font-weight: 600; }
.subtitle { color: #52606d; }
figure { margin: 0 0 6mm; padding: 4mm; border: 1px solid #e4e7eb; border-radius: 2mm; break-inside: avoid; }
figure svg { display: block; width: 100%; max-height: 85mm; }
figcaption { font-size: 8.5pt; color: #7b8794; margin-top: 2mm; text-align: center; }
.drawer { fill: #f5f7fa; stroke: #52606d; stroke-width: 1.2; }
.bin { stroke-width: 1; }
.badge { fill: #1f2933; }
.num { fill: #fff; font-weight: 700; text-anchor: middle; dominant-baseline: central; }
.label { fill: #1f2933; text-anchor: middle; dominant-baseline: central; font-weight: 500; }
.dim { stroke: #9aa5b1; stroke-width: 0.8; }
.dimtext { fill: #52606d; text-anchor: middle; dominant-baseline: central; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.06em; color: #7b8794; font-weight: 600; padding: 2mm 2mm; border-bottom: 1.5px solid #1f2933; }
td { padding: 1.6mm 2mm; border-bottom: 1px solid #e4e7eb; vertical-align: top; }
tr { break-inside: avoid; }
.n { width: 8mm; color: #7b8794; }
.r { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.totals { margin: 4mm 0 0 auto; width: 85mm; break-inside: avoid; }
.totals td { border: 0; padding: 1mm 2mm; }
.totals .grand td { border-top: 1.5px solid #1f2933; padding-top: 2mm; font-size: 12pt; font-weight: 700; }
.note { margin-top: 7mm; color: #52606d; font-size: 9pt; break-inside: avoid; }
.terms { margin-top: 4mm; font-size: 9pt; break-inside: avoid; }
.terms h3 { font-size: 9pt; margin: 0 0 1mm; text-transform: uppercase; letter-spacing: 0.08em; color: #7b8794; }
.foot { margin-top: 8mm; padding-top: 3mm; border-top: 1px solid #e4e7eb; text-align: center; font-size: 8.5pt; color: #7b8794; }
`;

/** A standalone, printable HTML client quote. Every client-visible string passes `clientSafe`. */
export function clientQuoteHtml({
  quote,
  rates,
  layout,
  business,
  date,
  channel,
}: ClientQuoteDocumentInput): string {
  const m = (n: number) => esc(formatMoney(n, rates.currencySymbol).replace('−', '-'));
  const ref = quoteReference(layout.name, date);
  const project = esc(clientSafe(layout.name));
  const heading = esc(QUOTE_HEADINGS[channel]);
  const title = channel === 'trade' ? 'Trade quote' : 'Quote';

  const sortedKeys = quoteKeys(layout);
  // Keys and quote items come from the same layout, so they line up one to one.
  const ordered =
    sortedKeys.length === quote.items.length
      ? keysInPlanOrder(layout).flatMap((key) =>
          quote.items.slice(sortedKeys.indexOf(key)).slice(0, 1)
        )
      : quote.items;
  const rows = ordered.map(
    (line, i) =>
      `<tr><td class="n">${i + 1}</td><td>${esc(clientSafe(line.description))}</td><td class="r">${line.quantity}</td><td class="r">${m(line.unitPrice)}</td><td class="r">${m(line.linePrice)}</td></tr>`
  );
  if (quote.baseplate) {
    rows.push(
      `<tr><td class="n"></td><td>Custom-fitted drawer baseplate</td><td class="r">1</td><td class="r">${m(quote.baseplate.linePrice)}</td><td class="r">${m(quote.baseplate.linePrice)}</td></tr>`
    );
  }
  rows.push(
    `<tr><td class="n"></td><td>Drawer measurement, layout design and setup</td><td class="r">1</td><td class="r">${m(quote.setupLine)}</td><td class="r">${m(quote.setupLine)}</td></tr>`
  );

  const totals: string[] = [
    `<tr><td>Storage components</td><td class="r">${m(quote.componentsTotal)}</td></tr>`,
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

  const gy = layout.gridUnitMmY ?? layout.gridUnitMm;
  const measured = layout.drawer.measuredMm;
  const caption = measured
    ? `Top view. Drawer interior measured at ${Math.round(measured.width)} × ${Math.round(measured.depth)} mm. Numbers match the items below.`
    : `Top view, ${Math.round(layout.drawer.width * layout.gridUnitMm)} × ${Math.round(layout.drawer.depth * gy)} mm. Numbers match the items below.`;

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
<title>${esc(`${title} ${ref} - ${clientSafe(layout.name)}`)}</title>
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
  <div class="eyebrow">Project</div>
  <div class="project">${project}</div>
  <div class="subtitle">${heading.replace(/^[^:]*:\s*/, '')}</div>
</section>
<figure>${drawerPlanSvg(layout)}<figcaption>${esc(caption)}</figcaption></figure>
<table>
  <thead><tr><th class="n">#</th><th>Item</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr></thead>
  <tbody>${rows.join('')}</tbody>
</table>
<table class="totals"><tbody>${totals.join('')}</tbody></table>
<p class="note">All components are custom-made to your exact drawer dimensions in a high-durability material engineered for daily kitchen use.</p>
${terms}
${foot}
</body>
</html>`;
}
