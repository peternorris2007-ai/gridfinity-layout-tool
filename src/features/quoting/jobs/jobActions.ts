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

export const removeDrawer = (jobId: string, drawerId: string): Promise<void> =>
  updateJob(jobId, ({ drawers }) => ({ drawers: drawers.filter((d) => d.id !== drawerId) }));

/** Its quotes go with it. Layouts opened from it stay on this device. */
export async function deleteJob(jobId: string): Promise<void> {
  for (const quote of quotesFor(docs(), jobId)) await workspace.save(quote.id, null);
  await workspace.save(jobId, null);
}

export async function keepQuote(quote: Omit<SentQuote, 'id'>): Promise<void> {
  await workspace.save(newQuoteId(), { kind: 'quote', ...quote });
}
