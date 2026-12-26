/**
 * Material and time for a saved bin design as the quote prices it: the body
 * estimate plus the lid, which `estimatePrint` leaves out, and the plain-word
 * features a client can be told about.
 */
import type { BinParams } from '@/shared/types/bin';
import { resolveLidPlateThickness } from '@/shared/types/bin';
import { migrateParams } from '@/features/bin-designer/constants/paramMigration';
import { estimatePrint } from '@/features/bin-designer/utils/printEstimates';
import { estimateMeshFilament, OVERHEAD_MINUTES, type PrintSettings } from '@/shared/printSettings';

export interface DesignFeatures {
  readonly cols: number;
  readonly rows: number;
  /** Compartment id per cell, row by row from the front. */
  readonly cells: readonly number[];
  /** Separate spaces, which merging makes fewer than `cols × rows`. */
  readonly compartments: number;
  readonly scoop: boolean;
  readonly labelShelf: boolean;
  readonly fingerDips: boolean;
  readonly patternedWalls: boolean;
  readonly lid: boolean;
  /** Pockets cut to the shape of what they hold. */
  readonly shapedPockets: boolean;
}

export interface DesignPrintEstimate {
  readonly grams: number;
  /** Plate warm-up excluded. */
  readonly hours: number;
  readonly features: DesignFeatures;
  /** The model is weak for this kind of bin, so slicer figures should replace it. */
  readonly rough: boolean;
}

const BIN_TOLERANCE_MM = 0.5;
/**
 * Lid material beyond its flat plate, mm³ per mm of outline. Fitted to generated
 * lids from 1×1 to 4×4, within 5%.
 */
const LID_RIM_MM2 = { clickRails: 15.3, other: 12.6 } as const;

function lidVolumeMm3(params: BinParams): number {
  const w = params.width * params.gridUnitMm - BIN_TOLERANCE_MM;
  const d = params.depth * (params.gridUnitMmY ?? params.gridUnitMm) - BIN_TOLERANCE_MM;
  const rim = params.lid.attachment === 'clickRails' ? LID_RIM_MM2.clickRails : LID_RIM_MM2.other;
  return w * d * resolveLidPlateThickness(params) + 2 * (w + d) * rim;
}

export function designFeatures(params: BinParams): DesignFeatures {
  const { cols, rows, cells } = params.compartments;
  const walls = params.walls;
  const divided = params.style === 'standard';
  return {
    cols: divided ? cols : 1,
    rows: divided ? rows : 1,
    cells: divided ? cells : [0],
    compartments: divided ? new Set(cells).size : 1,
    scoop: divided && params.scoop.enabled,
    labelShelf: divided && params.label.enabled,
    fingerDips:
      walls.enabled && [walls.front, walls.back, walls.left, walls.right].some((s) => s.enabled),
    patternedWalls: params.wallPattern.enabled,
    lid: params.lid.enabled,
    shapedPockets: params.base.solid && params.cutouts.length > 0,
  };
}

export function estimateDesignPrint(
  params: BinParams,
  settings: PrintSettings,
  lowProfileBase = false
): DesignPrintEstimate {
  const body = estimatePrint(
    lowProfileBase ? { ...params, base: { ...params.base, lowProfile: true } } : params,
    settings
  );
  const lid = params.lid.enabled ? estimateMeshFilament(lidVolumeMm3(params), settings) : null;
  const minutes =
    body.printTimeMinutes - OVERHEAD_MINUTES + (lid ? lid.printTimeMinutes - OVERHEAD_MINUTES : 0);
  return {
    grams: body.gramsFilament + (lid?.gramsFilament ?? 0),
    hours: Math.max(0, minutes) / 60,
    features: designFeatures(params),
    // Thick solid bodies print mostly as infill, and a stackable lid carries a
    // whole extra grid; neither is in the volume model.
    rough: params.base.solid || (params.lid.enabled && params.lid.stackableTop),
  };
}

/** For a design that travels inside a layout file, in whatever version it was saved. */
export function estimateEmbeddedDesign(
  params: unknown,
  settings: PrintSettings,
  lowProfileBase = false
): DesignPrintEstimate | null {
  if (typeof params !== 'object' || params === null || Array.isArray(params)) return null;
  try {
    return estimateDesignPrint(migrateParams(params), settings, lowProfileBase);
  } catch {
    return null;
  }
}
