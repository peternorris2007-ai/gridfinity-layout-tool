/**
 * Drawers planned from a photo in `public/planner`. The photo is a document of
 * its own, so a job stays small enough to send at every edit.
 */
import { generateUUID } from '@/shared/utils/uuid';
import { QUOTING_TEXT } from '../text';
import { clientProjectName } from '../utils/clientContents';
import { drawerSizeMm } from '../utils/clientScene';
import { workspace } from '../workspace/workspace';
import { layoutOf } from './drawerLayout';
import { isToFill, newPhotoId, type JobDrawer } from './job';
import { findJob, updateJob } from './jobActions';
import { fingerprint } from './links';
import { layoutToCopy, sameSizeDrawers, sameSizeSet } from './sameSize';

/** What the planner hands over. */
export interface PlannedDrawer {
  readonly name: string;
  readonly layout: Readonly<Record<string, unknown>>;
  readonly photo: Blob;
  /** The planner's own state, to go on from later. Opaque here. */
  readonly state: string;
}

/** What is known of a drawer before its photo is taken. */
export interface PlanStart {
  readonly name: string;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** A drawer of the same size, to take the bins from. */
  readonly like: { readonly id: string; readonly name: string; readonly state: string } | null;
}

export interface SavedPlan {
  readonly photo: Blob;
  readonly state: string;
}

const toDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsDataURL(blob);
  });

function fromDataUrl(url: string): Blob {
  const [, base64 = ''] = url.split(',');
  return new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
}

/** The drawer as the job keeps it, before its photo is saved. Null when it cannot be used. */
function toDrawer(planned: PlannedDrawer, before: JobDrawer | undefined): JobDrawer | null {
  const name = clientProjectName(planned.name);
  // The planner is a page of its own: nothing of it may live on in the job.
  const layout = JSON.parse(JSON.stringify({ ...planned.layout, name })) as JobDrawer['layout'];
  const drawer: JobDrawer = {
    ...before,
    id: before?.id ?? generateUUID(),
    name,
    layout,
    figures: before?.figures ?? {},
  };
  return layoutOf(drawer) && drawer;
}

/**
 * Adds drawers of one size to the job, or puts a single one in the place of
 * `drawerId`. `count` above their number adds the rest, still empty. Null when
 * one of them cannot be used; then nothing is added.
 */
export async function addPlannedDrawers(
  jobId: string,
  drawerId: string | null,
  planned: readonly PlannedDrawer[],
  count = planned.length
): Promise<readonly JobDrawer[] | null> {
  const jpegs = await Promise.all(planned.map((p) => toDataUrl(p.photo)));
  const job = findJob(jobId);
  if (!job) return null;
  const before = job.drawers.find((d) => d.id === drawerId);
  const made = planned.flatMap((p) => toDrawer(p, before) ?? []);
  const [first] = made;
  if (!first || made.length < planned.length) return null;
  const saved: JobDrawer[] = [];
  for (const [i, drawer] of made.entries()) {
    const photoId = newPhotoId();
    await workspace.save(photoId, { kind: 'photo', jpeg: jpegs[i] });
    const plan = { photoId, state: planned[i]?.state ?? '', mark: fingerprint(drawer) };
    saved.push({ ...drawer, plan, ...(i > 0 ? { sameSizeAs: first.id } : {}) });
  }
  await updateJob(jobId, ({ drawers }) => {
    const at = drawers.findIndex((d) => d.id === first.id);
    if (at >= 0) return { drawers: drawers.with(at, saved[0] ?? first) };
    const empty = sameSizeDrawers(first, before ? 0 : count - saved.length, [...drawers, ...saved]);
    return { drawers: [...drawers, ...saved, ...empty] };
  });
  if (before?.plan) await workspace.save(before.plan.photoId, null);
  return saved;
}

/** Null when the photo cannot be fetched now. */
export async function openPlan(jobId: string, drawerId: string): Promise<SavedPlan | null> {
  const plan = findJob(jobId)?.drawers.find((d) => d.id === drawerId)?.plan;
  const body = plan && (await workspace.read(plan.photoId));
  const jpeg = (body as { jpeg?: unknown } | null | undefined)?.jpeg;
  return plan && typeof jpeg === 'string' ? { photo: fromDataUrl(jpeg), state: plan.state } : null;
}

/** For a drawer that was only counted so far. */
export function planStart(jobId: string, drawerId: string): PlanStart | null {
  const drawers = findJob(jobId)?.drawers ?? [];
  const drawer = drawers.find((d) => d.id === drawerId);
  const layout = drawer && isToFill(drawer) ? layoutOf(drawer) : null;
  if (!drawer || !layout) return null;
  const like = layoutToCopy(drawer, drawers);
  const size = drawerSizeMm(layout);
  return {
    name: drawer.name,
    ...size,
    height: layout.drawer.measuredMm?.height ?? size.height,
    // After a change in the layout tool the planner's own state is out of date.
    like:
      like?.plan && !changedSincePlan(like)
        ? { id: like.id, name: like.name, state: like.plan.state }
        : null,
  };
}

/** The drawer was edited in the layout tool after it came from the planner. */
export const changedSincePlan = (drawer: JobDrawer): boolean =>
  drawer.plan !== undefined && drawer.plan.mark !== fingerprint(drawer);

/** Drawers of the same size to switch between. One with newer changes elsewhere is opened from the job. */
export function siblingsOf(jobId: string, drawerId: string) {
  const drawers = findJob(jobId)?.drawers ?? [];
  const drawer = drawers.find((d) => d.id === drawerId);
  if (!drawer) return [];
  return sameSizeSet(drawer, drawers)
    .filter((d) => d.id === drawerId || isToFill(d) || (d.plan && !changedSincePlan(d)))
    .map((d) => ({
      id: d.id,
      name: d.name || QUOTING_TEXT.jobs.untitled,
      here: d.id === drawerId,
    }));
}
