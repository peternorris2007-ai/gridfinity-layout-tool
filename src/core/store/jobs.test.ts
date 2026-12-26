// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { useJobsStore } from './jobs';

const store = () => useJobsStore.getState();

it('opens on the list and closes', () => {
  store().setOpen(true);
  store().showJob('job-1');
  store().setOpen(false);
  expect(store()).toMatchObject({ open: false, jobId: null });
});

it('goes back to the job after planning a drawer', () => {
  store().openPlanner({ jobId: 'job-1', drawerId: null });
  expect(store()).toMatchObject({ open: false, planner: { jobId: 'job-1' } });
  store().closePlanner('job-1');
  expect(store()).toMatchObject({ open: true, jobId: 'job-1', planner: null });
});

it('starts on the photo page when the installed app asks for it', async () => {
  history.replaceState(null, '', '/?photo');
  vi.resetModules();
  const fresh = await import('./jobs');
  expect(fresh.useJobsStore.getState()).toMatchObject({
    open: false,
    planner: { jobId: null, drawerId: null },
  });
  history.replaceState(null, '', '/');
});
