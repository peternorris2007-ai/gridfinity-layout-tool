/**
 * A job: one client, their drawers, and the quotes sent for them. Jobs and
 * quotes are workspace documents, so they reach every signed-in device.
 */
import { generateUUID } from '@/shared/utils/uuid';
import type { PriceChannel } from '../engine/rates';
import { sanitizeFiguresByRow, type LayoutFigures } from '../store/quotingStore';

export interface JobDrawer {
  readonly id: string;
  readonly name: string;
  /** The layout as its export file has it, `linkedDesigns` included. */
  readonly layout: Readonly<Record<string, unknown>>;
  readonly figures: LayoutFigures;
  /** For a drawer planned from a photo. */
  readonly plan?: DrawerPlan;
  /** For one that was only counted so far: the drawer it has the size of. */
  readonly sameSizeAs?: string;
}

export interface DrawerPlan {
  readonly photoId: string;
  /** The planner's own state. */
  readonly state: string;
  /** Fingerprint of the drawer as the planner made it. */
  readonly mark: string;
}

export interface Job {
  readonly id: string;
  readonly client: string;
  /** Address, phone, anything worth keeping. Never on the quote. */
  readonly notes: string;
  readonly createdAt: string;
  readonly delivery: boolean;
  readonly channel: PriceChannel;
  readonly drawers: readonly JobDrawer[];
}

/** A quote exactly as the client got it. Never changed afterwards. */
export interface SentQuote {
  readonly id: string;
  readonly jobId: string;
  readonly ref: string;
  /** YYYY-MM-DD */
  readonly date: string;
  readonly total: number;
  readonly currencySymbol: string;
  readonly html: string;
}

type Docs = Readonly<Record<string, unknown>>;
type Fields = Record<string, unknown>;

const JOB_ID = /^job-/;
const QUOTE_ID = /^quote-/;

export const newJobId = (): string => `job-${generateUUID()}`;
export const newPhotoId = (): string => `photo-${generateUUID()}`;
export const newQuoteId = (): string => `quote-${generateUUID()}`;

const isFields = (v: unknown): v is Fields =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');

function readPlan(value: unknown): DrawerPlan | undefined {
  if (!isFields(value) || typeof value.photoId !== 'string' || typeof value.state !== 'string') {
    return undefined;
  }
  return { photoId: value.photoId, state: value.state, mark: text(value.mark) };
}

function readDrawer(value: unknown): JobDrawer[] {
  if (!isFields(value) || typeof value.id !== 'string' || !isFields(value.layout)) return [];
  const { plan: rawPlan, sameSizeAs, ...rest } = value;
  const plan = readPlan(rawPlan);
  // Fields written by a newer version of the tool stay.
  return [
    {
      ...rest,
      id: value.id,
      name: text(value.name),
      layout: value.layout,
      figures: sanitizeFiguresByRow(value.figures),
      ...(plan ? { plan } : {}),
      ...(typeof sameSizeAs === 'string' ? { sameSizeAs } : {}),
    },
  ];
}

/** Counted, but with nothing in it yet, so there is nothing to price. */
export const isToFill = (drawer: JobDrawer): boolean =>
  drawer.sameSizeAs !== undefined &&
  Array.isArray(drawer.layout.bins) &&
  drawer.layout.bins.length === 0;

function readJob(id: string, value: unknown): Job[] {
  if (!isFields(value)) return [];
  return [
    {
      ...value,
      id,
      client: text(value.client),
      notes: text(value.notes),
      createdAt: text(value.createdAt),
      delivery: value.delivery !== false,
      channel: value.channel === 'trade' ? 'trade' : 'direct',
      drawers: Array.isArray(value.drawers) ? value.drawers.flatMap(readDrawer) : [],
    },
  ];
}

/** Newest first. */
export function jobsFrom(docs: Docs): Job[] {
  return Object.entries(docs)
    .filter(([id]) => JOB_ID.test(id))
    .flatMap(([id, body]) => readJob(id, body))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Newest first. */
export function quotesFor(docs: Docs, jobId: string): SentQuote[] {
  return Object.entries(docs)
    .flatMap(([id, q]): SentQuote[] =>
      QUOTE_ID.test(id) &&
      isFields(q) &&
      q.jobId === jobId &&
      typeof q.html === 'string' &&
      typeof q.total === 'number'
        ? [
            {
              id,
              jobId,
              ref: text(q.ref),
              date: text(q.date),
              total: q.total,
              currencySymbol: text(q.currencySymbol),
              html: q.html,
            },
          ]
        : []
    )
    .sort(
      (a, b) => b.date.localeCompare(a.date) || b.ref.localeCompare(a.ref, 'en', { numeric: true })
    );
}

export function newJob(client: string, now: Date): Job {
  return {
    id: newJobId(),
    client,
    notes: '',
    createdAt: now.toISOString(),
    delivery: true,
    channel: 'direct',
    drawers: [],
  };
}

/** Q20261226-K3F, then Q20261226-K3F-2 for a second one that day. */
export function nextQuoteReference(first: string, taken: readonly string[]): string {
  if (!taken.includes(first)) return first;
  let n = 2;
  while (taken.includes(`${first}-${n}`)) n += 1;
  return `${first}-${n}`;
}
