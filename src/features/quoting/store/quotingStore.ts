import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { isRealLayoutId } from '@/core/constants';
import type { LayoutId } from '@/core/types';
import {
  DEFAULT_PRICING_RATES,
  sanitizeRates,
  type PriceChannel,
  type PricingRates,
} from '../engine/rates';

export const QUOTING_STORAGE_KEY = 'gridfinity-quoting-v1';

/** Exact Bambu Studio figures for one print-list row, per unit. */
export interface SlicerFigures {
  readonly grams: number;
  readonly hours: number;
}

/** Shown on the client quote PDF. Stored per browser, like the rates. */
export interface BusinessDetails {
  readonly name: string;
  /** Free text, one line each: phone, email, address, registration numbers. */
  readonly contact: string;
  /** Payment terms, lead time, anything the client should agree to. */
  readonly terms: string;
  readonly validityDays: number;
}

export const DEFAULT_BUSINESS_DETAILS: BusinessDetails = {
  name: '',
  contact: '',
  terms: '',
  validityDays: 30,
};

const BUSINESS_TEXT_MAX = 1000;

export function sanitizeBusiness(value: unknown): BusinessDetails {
  const src = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const text = (key: 'name' | 'contact' | 'terms'): string => {
    const v = src[key];
    return typeof v === 'string' ? v.slice(0, BUSINESS_TEXT_MAX) : DEFAULT_BUSINESS_DETAILS[key];
  };
  const days = src.validityDays;
  return {
    name: text('name'),
    contact: text('contact'),
    terms: text('terms'),
    validityDays:
      typeof days === 'number' && Number.isFinite(days) && days >= 0 && days <= 365
        ? Math.round(days)
        : DEFAULT_BUSINESS_DETAILS.validityDays,
  };
}

export type LayoutFigures = Readonly<Record<string, SlicerFigures>>;

export interface FiguresOwner {
  readonly id: LayoutId | null;
  readonly name: string;
}

const NO_FIGURES: LayoutFigures = {};

/** An unsaved layout has no id of its own yet. */
const figuresKey = ({ id, name }: FiguresOwner): string =>
  id !== null && isRealLayoutId(id) ? id : name;

/** Renaming keeps them, because they are stored by id. */
export function slicerFiguresFor(
  stored: Partial<Record<string, LayoutFigures>>,
  layout: FiguresOwner
): LayoutFigures {
  return (
    stored[figuresKey(layout)] ??
    stored[layout.name] ??
    stored[layout.name.replace(/ \(imported\)$/, '')] ??
    NO_FIGURES
  );
}

interface QuotingState {
  rates: PricingRates;
  business: BusinessDetails;
  delivery: boolean;
  channel: PriceChannel;
  /**
   * Keyed by layout id, then by row key. Figures from before that sit under the
   * layout's name: read through `slicerFiguresFor`.
   */
  slicerOverrides: Partial<Record<string, Record<string, SlicerFigures>>>;
  setBusiness: (patch: Partial<BusinessDetails>) => void;
  setRate: <K extends keyof PricingRates>(key: K, value: PricingRates[K]) => void;
  resetRates: () => void;
  setDelivery: (delivery: boolean) => void;
  setChannel: (channel: PriceChannel) => void;
  setSlicerFigures: (layout: FiguresOwner, rowKey: string, figures: SlicerFigures | null) => void;
  /** Replaces all of a layout's figures. */
  setLayoutFigures: (layout: FiguresOwner, figures: LayoutFigures) => void;
}

const noopStorage = {
  getItem: () => null,
  setItem: () => undefined,
  removeItem: () => undefined,
};

function sanitizeFigures(value: unknown): SlicerFigures | null {
  if (typeof value !== 'object' || value === null) return null;
  const { grams, hours } = value as Record<string, unknown>;
  return typeof grams === 'number' && typeof hours === 'number' && grams >= 0 && hours >= 0
    ? { grams, hours }
    : null;
}

/** Drops anything that is not a pair of usable figures. */
export function sanitizeFiguresByRow(rows: unknown): Record<string, SlicerFigures> {
  const clean: Record<string, SlicerFigures> = {};
  if (typeof rows !== 'object' || rows === null) return clean;
  for (const [rowKey, figures] of Object.entries(rows as Record<string, unknown>)) {
    const f = sanitizeFigures(figures);
    if (f) clean[rowKey] = f;
  }
  return clean;
}

function sanitizeOverrides(value: unknown): Record<string, Record<string, SlicerFigures>> {
  if (typeof value !== 'object' || value === null) return {};
  const out: Record<string, Record<string, SlicerFigures>> = {};
  for (const [layoutKey, rows] of Object.entries(value as Record<string, unknown>)) {
    out[layoutKey] = sanitizeFiguresByRow(rows);
  }
  return out;
}

export const useQuotingStore = create<QuotingState>()(
  persist(
    (set) => ({
      rates: DEFAULT_PRICING_RATES,
      business: DEFAULT_BUSINESS_DETAILS,
      delivery: true,
      channel: 'direct',
      slicerOverrides: {},
      setBusiness: (patch) =>
        set((state) => ({ business: sanitizeBusiness({ ...state.business, ...patch }) })),
      setRate: (key, value) =>
        set((state) => ({ rates: sanitizeRates({ ...state.rates, [key]: value }) })),
      resetRates: () => set({ rates: DEFAULT_PRICING_RATES }),
      setDelivery: (delivery) => set({ delivery }),
      setChannel: (channel) => set({ channel }),
      setLayoutFigures: (layout, figures) =>
        set((state) => ({
          slicerOverrides: { ...state.slicerOverrides, [figuresKey(layout)]: { ...figures } },
        })),
      setSlicerFigures: (layout, rowKey, figures) =>
        set((state) => {
          const kept = Object.entries(slicerFiguresFor(state.slicerOverrides, layout)).filter(
            ([key]) => key !== rowKey
          );
          const rows = Object.fromEntries(figures ? [...kept, [rowKey, figures]] : kept);
          return { slicerOverrides: { ...state.slicerOverrides, [figuresKey(layout)]: rows } };
        }),
    }),
    {
      name: QUOTING_STORAGE_KEY,
      storage: createJSONStorage(() =>
        typeof localStorage !== 'undefined' ? localStorage : noopStorage
      ),
      partialize: (state) => ({
        rates: state.rates,
        business: state.business,
        delivery: state.delivery,
        channel: state.channel,
        slicerOverrides: state.slicerOverrides,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Record<string, unknown>;
        return {
          ...current,
          rates: sanitizeRates(p.rates),
          business: sanitizeBusiness(p.business),
          delivery: typeof p.delivery === 'boolean' ? p.delivery : current.delivery,
          channel: p.channel === 'trade' ? 'trade' : 'direct',
          slicerOverrides: sanitizeOverrides(p.slicerOverrides),
        };
      },
    }
  )
);
