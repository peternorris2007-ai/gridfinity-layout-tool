import { beforeEach, describe, expect, it } from 'vitest';
import { layoutId } from '@/core/types';
import { DEFAULT_PRICING_RATES } from '../engine/rates';
import {
  DEFAULT_BUSINESS_DETAILS,
  sanitizeBusiness,
  slicerFiguresFor,
  useQuotingStore,
  type FiguresOwner,
} from './quotingStore';

const initial = useQuotingStore.getState();
const kitchen = { id: layoutId('l1'), name: 'Kitchen' };
const figures = { grams: 10, hours: 0.5 };
const stored = (owner: FiguresOwner) =>
  slicerFiguresFor(useQuotingStore.getState().slicerOverrides, owner);

beforeEach(() => {
  localStorage.clear();
  useQuotingStore.setState(initial, true);
});

describe('quotingStore', () => {
  it('edits a rate, rejecting out-of-range values', () => {
    useQuotingStore.getState().setRate('binMarkup', 1.8);
    expect(useQuotingStore.getState().rates.binMarkup).toBe(1.8);
    useQuotingStore.getState().setRate('binMarkup', -2);
    expect(useQuotingStore.getState().rates.binMarkup).toBe(DEFAULT_PRICING_RATES.binMarkup);
  });

  it('stores and clears slicer figures per layout', () => {
    const { setSlicerFigures } = useQuotingStore.getState();
    setSlicerFigures(kitchen, 'row', figures);
    expect(stored(kitchen)).toEqual({ row: figures });
    setSlicerFigures(kitchen, 'row', null);
    expect(stored(kitchen)).toEqual({});
  });

  it('keeps slicer figures when the layout is renamed', () => {
    useQuotingStore.getState().setSlicerFigures(kitchen, 'row', figures);
    expect(stored({ ...kitchen, name: 'Pantry' })).toEqual({ row: figures });
  });

  it('still finds figures stored under the name, also after the layout is saved', () => {
    useQuotingStore.setState({ slicerOverrides: { Kitchen: { row: figures } } });
    expect(stored(kitchen)).toEqual({ row: figures });
    expect(stored({ ...kitchen, name: 'Kitchen (imported)' })).toEqual({ row: figures });
    useQuotingStore.getState().setSlicerFigures(kitchen, 'row2', figures);
    expect(stored({ ...kitchen, name: 'Pantry' })).toEqual({ row: figures, row2: figures });
  });

  it('resets rates to the defaults', () => {
    useQuotingStore.getState().setRate('filamentCostPerKg', 500);
    useQuotingStore.getState().resetRates();
    expect(useQuotingStore.getState().rates).toEqual(DEFAULT_PRICING_RATES);
  });

  it('edits business details and keeps the validity in range', () => {
    useQuotingStore.getState().setBusiness({ name: 'Calmer Storage', validityDays: 14 });
    expect(useQuotingStore.getState().business).toEqual({
      ...DEFAULT_BUSINESS_DETAILS,
      name: 'Calmer Storage',
      validityDays: 14,
    });
    expect(sanitizeBusiness({ validityDays: -1, name: 42 })).toEqual(DEFAULT_BUSINESS_DETAILS);
  });
});
