/**
 * Drawers planned from a photo in `public/planner`. The photo is a document of
 * its own, so a job stays small enough to send at every edit.
 */
import { generateUUID } from '@/shared/utils/uuid';
import { clientProjectName } from '../utils/clientContents';
import { workspace } from '../workspace/workspace';
import { layoutOf } from './drawerLayout';
import { newPhotoId, type JobDrawer } from './job';
import { findJob, putDrawer } from './jobActions';
import { fingerprint } from './links';

/** What the planner hands over. */
export interface PlannedDrawer {
  readonly name: string;
  readonly layout: Readonly<Record<string, unknown>>;
  readonly photo: Blob;
  /** The planner's own state, to go on from later. Opaque here. */
  readonly state: string;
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
  await putDrawer(jobId, saved);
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

/** The drawer was edited in the layout tool after it came from the planner. */
export const changedSincePlan = (drawer: JobDrawer): boolean =>
  drawer.plan !== undefined && drawer.plan.mark !== fingerprint(drawer);
