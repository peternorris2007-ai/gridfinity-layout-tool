import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useJobsStore } from '@/core/store/jobs';
import { useLayoutStore } from '@/core/store/layout';
import { layoutId } from '@/core/types';
import { createJob, putDrawer } from '../../jobs/jobActions';
import type { JobDrawer } from '../../jobs/job';
import { fingerprint, writeLink } from '../../jobs/links';
import { workspace } from '../../workspace/workspace';
import { PhotoReturn } from './PhotoReturn';

const LAYOUT = layoutId('00000000-0000-4000-8000-000000000001');

async function openDrawer(changed: boolean) {
  const { id: jobId } = await createJob('Example family');
  const drawer: JobDrawer = { id: 'd1', name: 'Forks', layout: {}, figures: {} };
  const mark = changed ? 'older' : fingerprint(drawer);
  await putDrawer(jobId, { ...drawer, plan: { photoId: 'photo-1', state: '{}', mark } });
  useLayoutStore.setState({ activeLayoutId: LAYOUT });
  writeLink(LAYOUT, { jobId, drawerId: 'd1', designIds: {}, inJob: '', here: '' });
  return jobId;
}

describe('PhotoReturn', () => {
  beforeEach(async () => {
    localStorage.clear();
    await workspace.load();
    useJobsStore.setState({ planner: null, photoAsked: true });
  });

  it('starts a new photo when the open layout did not come from one', () => {
    useLayoutStore.setState({ activeLayoutId: LAYOUT });
    render(<PhotoReturn />);
    expect(useJobsStore.getState().planner).toEqual({ jobId: null, drawerId: null });
  });

  it('goes back to the photo of the open drawer', async () => {
    const jobId = await openDrawer(false);
    render(<PhotoReturn />);
    expect(useJobsStore.getState()).toMatchObject({
      planner: { jobId, drawerId: 'd1' },
      photoAsked: false,
    });
  });

  it('asks first when the drawer was changed since', async () => {
    const jobId = await openDrawer(true);
    render(<PhotoReturn />);
    expect(useJobsStore.getState().planner).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open the photo' }));
    expect(useJobsStore.getState().planner).toEqual({ jobId, drawerId: 'd1' });
  });
});
