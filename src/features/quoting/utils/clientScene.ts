/**
 * The drawer as `public/planner/view.js` draws it. That page is shared with the
 * photo planner, so this follows the planner's model: 7 mm height units, levels
 * counted from the bottom, one square grid pitch.
 */
import type { Bin, Layout } from '@/core/types';
import { STAGING_ID } from '@/core/constants';
import type { DesignEstimates } from '@/shared/hooks/useLinkedDesignEstimates';
import type { DesignFeatures } from '@/shared/utils/designPrintEstimate';
import { clientSafe } from '../engine/formatQuote';

const PLANNER_HEIGHT_UNIT_MM = 7;
const FALLBACK_COLOR = '#b39a83';

interface SceneFeatures {
  readonly c: number;
  readonly r: number;
  readonly cells: readonly number[];
  readonly scoop: boolean;
  readonly tab: boolean;
  readonly dip: boolean;
  readonly hex: boolean;
  readonly lid: boolean;
}

export interface ClientScene {
  readonly W: number;
  readonly D: number;
  readonly H: number;
  readonly nx: number;
  readonly ny: number;
  readonly slackX: number;
  readonly slackY: number;
  readonly grid: number;
  readonly bins: readonly {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly d: number;
    readonly h: number;
    /** Level, counted from the bottom. */
    readonly lv: number;
    readonly color: string;
    readonly label: string;
    readonly o: SceneFeatures | Record<string, never>;
  }[];
  readonly palette: readonly { readonly id: string; readonly color: string }[];
  readonly liner: string;
  readonly label: string;
}

function sceneFeatures(f: DesignFeatures): SceneFeatures {
  return {
    c: f.cols,
    r: f.rows,
    cells: f.cells,
    scoop: f.scoop,
    tab: f.labelShelf,
    dip: f.fingerDips,
    hex: f.patternedWalls,
    lid: f.lid,
  };
}

/** Inside size of the drawer: as measured when known, otherwise the grid. */
export function drawerSizeMm(layout: Layout): {
  width: number;
  depth: number;
  height: number;
} {
  const { drawer } = layout;
  return {
    width: drawer.measuredMm?.width ?? drawer.width * layout.gridUnitMm,
    depth: drawer.measuredMm?.depth ?? drawer.depth * (layout.gridUnitMmY ?? layout.gridUnitMm),
    height: drawer.height * layout.heightUnitMm,
  };
}

export function buildClientScene(
  layout: Layout,
  designs: DesignEstimates,
  label: string
): ClientScene {
  const grid = layout.gridUnitMm;
  const stretchY = (layout.gridUnitMmY ?? grid) / grid;
  const size = drawerSizeMm(layout);
  const nx = layout.drawer.width;
  const ny = layout.drawer.depth * stretchY;
  const levels = new Map(layout.layers.map((l, i) => [l.id, i]));
  const features = (bin: Bin) => {
    const design = bin.linkedDesignId ? designs.get(bin.linkedDesignId) : null;
    return design ? sceneFeatures(design.features) : {};
  };

  return {
    W: Math.max(size.width, nx * grid),
    D: Math.max(size.depth, ny * grid),
    H: size.height,
    nx,
    ny,
    slackX: Math.max(0, size.width - nx * grid),
    slackY: Math.max(0, size.depth - ny * grid),
    grid,
    bins: layout.bins
      .filter((b) => b.layerId !== STAGING_ID)
      .map((b) => ({
        id: b.id,
        x: b.x,
        y: b.y * stretchY,
        w: b.width,
        d: b.depth * stretchY,
        h: (b.height * layout.heightUnitMm) / PLANNER_HEIGHT_UNIT_MM,
        lv: levels.get(b.layerId) ?? 0,
        color: b.category,
        label: clientSafe(b.label.trim()),
        o: features(b),
      })),
    palette: [
      { id: 'charcoal', color: FALLBACK_COLOR },
      ...layout.categories.map((c) => ({ id: c.id, color: c.color })),
    ],
    liner: 'Oak',
    label,
  };
}
