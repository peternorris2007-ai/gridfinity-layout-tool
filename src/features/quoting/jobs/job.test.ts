import { describe, expect, it } from 'vitest';
import { jobsFrom, newJob, nextQuoteReference, quotesFor } from './job';

const quote = (jobId: string, ref: string, date: string) => ({
  jobId,
  ref,
  date,
  total: 100,
  currencySymbol: 'R',
  html: '<p>',
});

describe('jobs from documents', () => {
  it('reads jobs newest first, skips what it cannot read and keeps unknown fields', () => {
    const jobs = jobsFrom({
      settings: {},
      'job-a': { client: 'A', createdAt: '2026-01-01', drawers: [{ id: 'd', layout: {} }, 7] },
      'job-b': { client: 'B', createdAt: '2026-02-01', channel: 'trade', later: 1 },
      'job-c': null,
    });
    expect(jobs.map((j) => j.client)).toEqual(['B', 'A']);
    expect(jobs[0]).toMatchObject({ channel: 'trade', delivery: true, drawers: [], later: 1 });
    expect(jobs[1]?.drawers).toEqual([{ id: 'd', name: '', layout: {}, figures: {} }]);
  });

  it('lists the quotes of one job, newest first', () => {
    const docs = {
      'quote-1': quote('job-a', 'Q1', '2026-01-01'),
      'quote-2': quote('job-a', 'Q2-2', '2026-01-02'),
      'quote-3': quote('job-a', 'Q2-10', '2026-01-02'),
      'quote-4': quote('job-b', 'Q3', '2026-01-03'),
    };
    expect(quotesFor(docs, 'job-a').map((q) => q.ref)).toEqual(['Q2-10', 'Q2-2', 'Q1']);
  });

  it('starts a job empty', () => {
    expect(newJob('A', new Date(0))).toMatchObject({ client: 'A', drawers: [], delivery: true });
  });

  it('numbers further quotes of the same day', () => {
    expect(nextQuoteReference('Q1', [])).toBe('Q1');
    expect(nextQuoteReference('Q1', ['Q1', 'Q1-2'])).toBe('Q1-3');
  });
});
