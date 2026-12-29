/**
 * Drawers planned from a photo in `public/planner`. The photo is a document of
 * its own, so a job stays small enough to send at every edit.
 */
import { generateUUID } from '@/shared/utils/uuid';
import { clientProjectName } from '../utils/clientContents';
import { drawerSizeMm } from '../utils/clientScene';
import { workspace } from '../workspace/workspace';
import { layoutOf } from './drawerLayout';
import { isToFill, newPhotoId, type JobDrawer } from './job';
import { findJob, updateJob } from './jobActions';
import { fingerprint } from './links';
import { layoutToCopy, sameSizeDrawers } from './sameSize';

/** What the planner hands over. */
export interface PlannedDrawer {
  readonly name: string;
  readonly layout: Readonly<Record<string, unknown>>;
  readonly photo: Blob;
  /** The planner's own state, to go on from later. Opaque here. */
  readonly state: string;
  /** How many drawers of this size there are. More than one adds the others, still empty. */
  readonly count?: number;
}

/** What is known of a drawer before its photo is taken. */
export interface PlanStart {
  readonly name: string;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  /** A drawer of the same size, to take the bins from. */
  readonly like: { readonly name: string; readonly state: string } | null;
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

/** Adds the drawer to the job, or puts it in the place of `drawerId`. Null when it cannot be used. */
export async function addPlannedDrawer(
  jobId: string,
  drawerId: string | null,
  planned: PlannedDrawer
): Promise<JobDrawer | null> {
  const jpeg = await toDataUrl(planned.photo);
  const job = findJob(jobId);
  if (!job) return null;
  const before = job.drawers.find((d) => d.id === drawerId);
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
  if (!layoutOf(drawer)) return null;
  const photoId = newPhotoId();
  await workspace.save(photoId, { kind: 'photo', jpeg });
  const saved = {
    ...drawer,
    plan: { photoId, state: planned.state, mark: fingerprint(drawer) },
  };
  await updateJob(jobId, ({ drawers }) => {
    const at = drawers.findIndex((d) => d.id === saved.id);
    const more = before ? [] : sameSizeDrawers(saved, (planned.count ?? 1) - 1, drawers);
    return { drawers: at < 0 ? [...drawers, saved, ...more] : drawers.with(at, saved) };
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
      like?.plan && !changedSincePlan(like) ? { name: like.name, state: like.plan.state } : null,
  };
}

/** The drawer was edited in the layout tool after it came from the planner. */
export const changedSincePlan = (drawer: JobDrawer): boolean =>
  drawer.plan !== undefined && drawer.plan.mark !== fingerprint(drawer);
