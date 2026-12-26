import { useMemo } from 'react';
import { useStore } from 'zustand';
import { useSettingsStore } from '@/core/store/settings';
import { jobsFrom, quotesFor, type Job, type SentQuote } from '../jobs/job';
import { buildJobQuote, type JobQuote } from '../jobs/jobQuote';
import { useQuotingStore } from '../store/quotingStore';
import { workspace } from '../workspace/workspace';

export function useJobs(): readonly Job[] {
  const docs = useStore(workspace.store, (s) => s.docs);
  return useMemo(() => jobsFrom(docs), [docs]);
}

export function useSentQuotes(jobId: string): readonly SentQuote[] {
  const docs = useStore(workspace.store, (s) => s.docs);
  return useMemo(() => quotesFor(docs, jobId), [docs, jobId]);
}

export function useJobQuote(job: Job): JobQuote {
  const rates = useQuotingStore((s) => s.rates);
  const settings = useSettingsStore((s) => s.settings.printSettings);
  return useMemo(() => buildJobQuote(job, rates, settings), [job, rates, settings]);
}
