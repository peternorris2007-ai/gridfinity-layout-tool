import { expect, it } from 'vitest';
import { useJobsStore } from './jobs';

it('opens and closes the jobs window', () => {
  useJobsStore.getState().setOpen(true);
  expect(useJobsStore.getState().open).toBe(true);
  useJobsStore.getState().setOpen(false);
  expect(useJobsStore.getState().open).toBe(false);
});
