/**
 * Print estimates for the saved designs a layout's bins link to. The registry
 * carries sizes only, so full params are loaded from IndexedDB and cached by
 * design id and `updatedAt`, like `useLinkedDesignDividers`.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Bin, DesignId } from '@/core/types';
import { isOk } from '@/core/result';
import { loadDesign, useCustomBins, type BinParams } from '@/features/bin-designer';
import type { PrintSettings } from '@/shared/printSettings';
import { estimateDesignPrint, type DesignPrintEstimate } from '@/shared/utils/designPrintEstimate';

/** `null`: the design is gone or is not a parametric bin, so it cannot be estimated. */
export type DesignEstimates = ReadonlyMap<DesignId, DesignPrintEstimate | null>;

const MAX_CACHE_SIZE = 200;
const paramsCache = new Map<string, BinParams | null>();

function remember(key: string, params: BinParams | null): void {
  if (paramsCache.size >= MAX_CACHE_SIZE) {
    const oldest = paramsCache.keys().next().value;
    if (oldest !== undefined) paramsCache.delete(oldest);
  }
  paramsCache.set(key, params);
}

/** Reset the module cache. @internal For tests only. */
export function clearLinkedDesignEstimateCache(): void {
  paramsCache.clear();
}

export function useLinkedDesignEstimates(
  bins: readonly Bin[],
  settings: PrintSettings,
  lowProfileBase = false
): { readonly estimates: DesignEstimates; readonly loading: boolean } {
  const registry = useCustomBins();
  const [loadTick, setLoadTick] = useState(0);

  const keys = useMemo(() => {
    const updated = new Map(registry.map((ref) => [ref.id, ref.updatedAt]));
    const out = new Map<DesignId, string>();
    for (const { linkedDesignId: id } of bins) {
      if (id !== undefined) out.set(id, `${id}:${updated.get(id) ?? ''}`);
    }
    return out;
  }, [bins, registry]);

  useEffect(() => {
    const missing = [...keys].filter(([, key]) => !paramsCache.has(key));
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(
      missing.map(async ([id, key]) => {
        const result = await loadDesign(id);
        remember(key, isOk(result) ? (result.value.params ?? null) : null);
      })
    ).then(() => {
      if (!cancelled) setLoadTick((tick) => tick + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [keys]);

  return useMemo(() => {
    void loadTick;
    const estimates = new Map<DesignId, DesignPrintEstimate | null>();
    let loading = false;
    for (const [id, key] of keys) {
      const params = paramsCache.get(key);
      if (params === undefined) loading = true;
      else {
        estimates.set(id, params ? estimateDesignPrint(params, settings, lowProfileBase) : null);
      }
    }
    return { estimates, loading };
  }, [keys, loadTick, settings, lowProfileBase]);
}
