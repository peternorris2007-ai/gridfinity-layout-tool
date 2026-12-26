/**
 * Bins that were drawn or imported without a saved design still have to be
 * printed, so the export gives each a standard bin of its own size. The design
 * exists for the export only; nothing is saved or linked.
 */

import { STAGING_ID } from '@/core/constants';
import { isOk } from '@/core/result';
import { designId, effectiveGridUnitMmY } from '@/core/types';
import type { Bin, Layout } from '@/core/types';
import { validateBinParams } from '@/features/bin-designer';
import { DEFAULT_BIN_PARAMS } from '@/shared/constants/bin';
import type { BinParams } from '@/shared/types/bin';
import { computeMatchedEdges, computeMatchedFootLattice } from '@/shared/utils/fractionalEdge';
import type { LoadedDesign } from './planLayoutBinExport';

export const PLAIN_BIN_NAME = 'Plain bin';

function plainParams(bin: Bin, layout: Layout): BinParams | null {
  const size = { width: bin.width, depth: bin.depth };
  const at = [{ x: bin.x, y: bin.y }];
  const result = validateBinParams({
    ...DEFAULT_BIN_PARAMS,
    ...size,
    ...computeMatchedEdges(size, layout.drawer, at),
    height: bin.height,
    gridUnitMm: layout.gridUnitMm,
    gridUnitMmY: effectiveGridUnitMmY(layout),
    heightUnitMm: layout.heightUnitMm,
    base: { ...DEFAULT_BIN_PARAMS.base, ...computeMatchedFootLattice(size, layout.drawer, at) },
  });
  return isOk(result) ? result.value : null;
}

/** Whether the export makes a standard bin for this one. Stashed bins are not in the drawer. */
export const isPlainBin = (bin: Bin): boolean =>
  bin.linkedDesignId === undefined && bin.layerId !== STAGING_ID && bin.pairRole !== 'rest';

export function withPlainBinDesigns(layout: Layout): {
  readonly bins: Bin[];
  readonly designs: readonly LoadedDesign[];
} {
  const designs = new Map<string, LoadedDesign>();
  const bins = layout.bins.map((bin) => {
    const params = isPlainBin(bin) ? plainParams(bin, layout) : null;
    if (!params) return bin;
    // Equal bins share one file; a half cell on the other side makes them different.
    const id = designId(`plain-${JSON.stringify(params)}`);
    designs.set(id, {
      id,
      design: {
        id,
        name: PLAIN_BIN_NAME,
        params,
        thumbnail: null,
        createdAt: '',
        updatedAt: '',
        exportFileNameConfig: null,
      },
    });
    return { ...bin, linkedDesignId: id };
  });
  return { bins, designs: [...designs.values()] };
}
