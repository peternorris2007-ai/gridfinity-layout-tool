import { describe, expect, it } from 'vitest';
import type { BinParams } from '@/shared/types/bin';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants/defaults';
import { DEFAULT_PRINT_SETTINGS } from '@/shared/printSettings';
import { designFeatures, estimateDesignPrint } from './designPrintEstimate';

const params = (over: Partial<BinParams> = {}): BinParams => ({ ...DEFAULT_BIN_PARAMS, ...over });
const estimate = (over: Partial<BinParams> = {}) =>
  estimateDesignPrint(params(over), DEFAULT_PRINT_SETTINGS);

const divided = { ...DEFAULT_BIN_PARAMS.compartments, cols: 2, rows: 2 };

describe('estimateDesignPrint', () => {
  it('charges for dividers and for a lid', () => {
    const plain = estimate();
    const walls = estimate({ compartments: { ...divided, cells: [0, 1, 2, 3] } });
    const lidded = estimate({ lid: { ...DEFAULT_BIN_PARAMS.lid, enabled: true } });
    expect(plain.grams).toBeGreaterThan(0);
    expect(walls.grams).toBeGreaterThan(plain.grams);
    expect(lidded.grams).toBeGreaterThan(plain.grams);
    expect(lidded.hours).toBeGreaterThan(plain.hours);
  });

  it('flags the bins it is weak on', () => {
    expect(estimate().rough).toBe(false);
    expect(estimate({ base: { ...DEFAULT_BIN_PARAMS.base, solid: true } }).rough).toBe(true);
    const stackable = { ...DEFAULT_BIN_PARAMS.lid, enabled: true, stackableTop: true };
    expect(estimate({ lid: stackable }).rough).toBe(true);
  });
});

describe('designFeatures', () => {
  it('counts merged cells as one compartment', () => {
    const merged = params({ compartments: { ...divided, cells: [0, 0, 1, 2] } });
    expect(designFeatures(merged)).toMatchObject({ cols: 2, rows: 2, compartments: 3 });
  });
});
