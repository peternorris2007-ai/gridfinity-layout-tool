/** Changes to jobs. Each one is saved on this device at once and online soon after. */
import { workspace } from '../workspace/workspace';
import {
  jobsFrom,
  newJob,
  newQuoteId,
  quotesFor,
  type Job,
  type JobDrawer,
  type SentQuote,
} from './job';

const docs = (): Readonly<Record<string, unknown>> => workspace.store.getState().docs;

export function findJob(jobId: string): Job | null {
  return jobsFrom(docs()).find((job) => job.id === jobId) ?? null;
}

export async function createJob(client: string): Promise<Job> {
  const job = newJob(client, new Date());
  const { id, ...body } = job;
  await workspace.save(id, { kind: 'job', ...body });
  return job;
}

/** The newest job for this client, or a new one. */
export async function jobForClient(client: string): Promise<Job> {
  const wanted = client.trim().toLowerCase();
  const known = jobsFrom(docs()).find((job) => job.client.trim().toLowerCase() === wanted);
  return known ?? createJob(client.trim());
}

/** Reads the job afresh, so an edit that came in meanwhile is kept. */
export async function updateJob(jobId: string, change: (job: Job) => Partial<Job>): Promise<void> {
  const job = findJob(jobId);
  if (!job) return;
  const { id, ...body } = { ...job, ...change(job) };
  await workspace.save(id, { kind: 'job', ...body });
}

export const putDrawer = (jobId: string, drawer: JobDrawer): Promise<void> =>
  updateJob(jobId, ({ drawers }) => ({
    drawers: drawers.some((d) => d.id === drawer.id)
      ? drawers.map((d) => (d.id === drawer.id ? drawer : d))
      : [...drawers, drawer],
  }));

/** Photos that no drawer of the job uses any more. */
async function dropPhotos(removed: readonly JobDrawer[], kept: readonly JobDrawer[]) {
  const used = new Set(kept.map((d) => d.plan?.photoId));
  for (const { plan } of removed) {
    if (plan && !used.has(plan.photoId)) await workspace.save(plan.photoId, null);
  }
}

export async function removeDrawer(jobId: string, drawerId: string): Promise<void> {
  const drawers = findJob(jobId)?.drawers ?? [];
  const kept = drawers.filter((d) => d.id !== drawerId);
  await updateJob(jobId, () => ({ drawers: kept }));
  await dropPhotos(
    drawers.filter((d) => d.id === drawerId),
    kept
  );
}

/** Its quotes and photos go with it. Layouts opened from it stay on this device. */
export async function deleteJob(jobId: string): Promise<void> {
  for (const quote of quotesFor(docs(), jobId)) await workspace.save(quote.id, null);
  const drawers = findJob(jobId)?.drawers ?? [];
  await workspace.save(jobId, null);
  await dropPhotos(drawers, []);
}

export async function keepQuote(quote: Omit<SentQuote, 'id'>): Promise<void> {
  await workspace.save(newQuoteId(), { kind: 'quote', ...quote });
}
