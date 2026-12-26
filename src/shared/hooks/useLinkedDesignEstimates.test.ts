import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { createTestBin } from '@/test/testUtils';
import { designId } from '@/core/types';
import { err, ok, type StorageError } from '@/core/result';
import { loadDesign, type SavedDesign } from '@/features/bin-designer';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants/defaults';
import { DEFAULT_PRINT_SETTINGS } from '@/shared/printSettings';
import {
  clearLinkedDesignEstimateCache,
  useLinkedDesignEstimates,
} from './useLinkedDesignEstimates';

vi.mock('@/features/bin-designer', () => ({
  loadDesign: vi.fn(),
  useCustomBins: vi.fn(() => []),
}));

const mockLoad = vi.mocked(loadDesign);
const found = designId('found');
const gone = designId('gone');
const bins = [
  createTestBin({ linkedDesignId: found }),
  createTestBin({ linkedDesignId: found }),
  createTestBin({ linkedDesignId: gone }),
  createTestBin({}),
];

beforeEach(() => {
  clearLinkedDesignEstimateCache();
  mockLoad.mockReset();
  mockLoad.mockImplementation(async (id) =>
    id === found
      ? ok({ id, params: DEFAULT_BIN_PARAMS } as SavedDesign)
      : err({ code: 'STORAGE_NOT_FOUND' } as unknown as StorageError)
  );
});

describe('useLinkedDesignEstimates', () => {
  it('estimates each design once and reports the missing one as null', async () => {
    const { result } = renderHook(() => useLinkedDesignEstimates(bins, DEFAULT_PRINT_SETTINGS));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mockLoad).toHaveBeenCalledTimes(2);
    expect(result.current.estimates.get(found)?.grams).toBeGreaterThan(0);
    expect(result.current.estimates.get(gone)).toBeNull();
  });
});
