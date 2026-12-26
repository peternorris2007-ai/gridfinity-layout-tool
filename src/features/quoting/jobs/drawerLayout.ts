/** Moving a drawer between a job and the layout editor. */
import { isErr } from '@/core/result';
import type { DesignId, Layout } from '@/core/types';
import { designId } from '@/core/types';
import { collectLinkedDesigns, restoreSharedDesigns } from '@/core/storage';
import { validateImport } from '@/shared/utils/validation';
import type { PrintSettings } from '@/shared/printSettings';
import type { DesignEstimates } from '@/shared/hooks/useLinkedDesignEstimates';
import {
  estimateEmbeddedDesign,
  type DesignPrintEstimate,
} from '@/shared/utils/designPrintEstimate';
import type { JobDrawer } from './job';

/** A design's id in the job, to its id on this device. */
export type DesignIds = Readonly<Record<string, string>>;

interface EmbeddedDesign {
  readonly id: string;
  readonly name: string;
  readonly params?: unknown;
}

const isDesign = (v: unknown): v is EmbeddedDesign =>
  typeof v === 'object' &&
  v !== null &&
  typeof (v as EmbeddedDesign).id === 'string' &&
  typeof (v as EmbeddedDesign).name === 'string';

const embeddedDesigns = (drawer: JobDrawer): EmbeddedDesign[] => {
  const designs = drawer.layout.linkedDesigns;
  return Array.isArray(designs) ? designs.filter(isDesign) : [];
};

const parsed = new WeakMap<object, Layout | null>();

/** Null when the stored layout cannot be read. */
export function layoutOf(drawer: JobDrawer): Layout | null {
  const seen = parsed.get(drawer.layout);
  if (seen !== undefined) return seen && { ...seen, name: drawer.name };
  // The check fills in and fixes fields, so it gets a copy of its own.
  const result = validateImport(structuredClone(drawer.layout));
  const layout = result.valid ? result.layout : null;
  parsed.set(drawer.layout, layout);
  return layout && { ...layout, name: drawer.name };
}

export function estimatesOf(drawer: JobDrawer, settings: PrintSettings): DesignEstimates {
  const low = drawer.layout.lowProfileBase === true;
  const out = new Map<DesignId, DesignPrintEstimate | null>();
  for (const { linkedDesignId: id } of layoutOf(drawer)?.bins ?? []) if (id) out.set(id, null);
  for (const { id, params } of embeddedDesigns(drawer)) {
    out.set(designId(id), estimateEmbeddedDesign(params, settings, low));
  }
  return out;
}

/** The layout as a job keeps it. Null when one of its imported shapes is missing here. */
export async function captureLayout(
  layout: Layout,
  ids: DesignIds
): Promise<JobDrawer['layout'] | null> {
  const collected = await collectLinkedDesigns(layout);
  if (isErr(collected)) return null;
  const inJob = new Map(Object.entries(ids).map(([jobId, localId]) => [localId, jobId]));
  const jobIdOf = (id: string): string => inJob.get(id) ?? id;
  const full = {
    ...layout,
    // Points into this device's own baseplate library. The settings travel in `baseplateParams`.
    activeBaseplateId: undefined,
    bins: layout.bins.map((b) =>
      b.linkedDesignId ? { ...b, linkedDesignId: jobIdOf(b.linkedDesignId) } : b
    ),
    ...(collected.value.length > 0
      ? { linkedDesigns: collected.value.map((d) => ({ ...d, id: jobIdOf(d.id) })) }
      : {}),
  };
  // As it will come back from storage: no undefined fields, nothing shared with the editor.
  return JSON.parse(JSON.stringify(full)) as JobDrawer['layout'];
}

/** The drawer as an editor layout, with its bin designs saved on this device. */
export async function restoreLayout(
  drawer: JobDrawer
): Promise<{ readonly layout: Layout; readonly designIds: DesignIds } | null> {
  const layout = layoutOf(drawer);
  return layout && restoreSharedDesigns(drawer.id, layout, embeddedDesigns(drawer));
}
