import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useJobsStore } from '@/core/store/jobs';
import { createJob, findJob } from '../../jobs/jobActions';
import { addPlannedDrawer } from '../../jobs/photoPlan';
import { workspace } from '../../workspace/workspace';
import { PhotoPlanner, type PlannerHost } from './PhotoPlanner';

vi.mock('../../jobs/photoPlan', () => ({
  addPlannedDrawer: vi.fn(() => Promise.resolve({ id: 'd-new', name: 'A' })),
  openPlan: vi.fn(() => Promise.resolve(null)),
  planStart: vi.fn(() => null),
}));

const hostOf = (): PlannerHost =>
  (screen.getByTitle('Plan a drawer from a photo') as unknown as { plannerHost: PlannerHost })
    .plannerHost;

const openDrawer = vi.fn(() => Promise.resolve(true));
vi.mock('../../hooks/useOpenDrawer', () => ({ useOpenDrawer: () => openDrawer }));

beforeEach(() => workspace.load());

describe('PhotoPlanner', () => {
  it('gives the page what it needs to add a drawer to the job', async () => {
    const { id } = await createJob('Example family');
    render(<PhotoPlanner target={{ jobId: id, drawerId: null }} />);
    const host = hostOf();
    expect(host).toMatchObject({ key: id, addLabel: 'Add to Example family' });
    const planned = { name: 'A', layout: {}, photo: new Blob(), state: '{}' };
    expect(host.clients).toBeNull();
    expect(await host.add({ ...planned, client: '' })).toBe(true);
    expect(addPlannedDrawer).toHaveBeenCalledWith(id, null, planned);
  });

  it('finds the job of the client, or starts one, when opened on its own', async () => {
    await createJob('Known family');
    render(<PhotoPlanner target={{ jobId: null, drawerId: null }} />);
    const host = hostOf();
    expect(host.clients).toContain('Known family');
    const planned = { name: 'A', layout: {}, photo: new Blob(), state: '{}' };
    await host.add({ ...planned, client: ' New family ' });
    host.close();
    const { jobId } = useJobsStore.getState();
    expect(findJob(jobId ?? '')?.client).toBe('New family');
  });

  it('goes on to the layout tool with the drawer just added, or to the job when that fails', async () => {
    const { id } = await createJob('Example family');
    const target = { jobId: id, drawerId: null };
    useJobsStore.getState().openPlanner(target);
    render(<PhotoPlanner target={target} />);
    await hostOf().add({ name: 'A', layout: {}, photo: new Blob(), state: '{}', client: '' });
    await hostOf().openInTool();
    expect(openDrawer).toHaveBeenCalledWith(id, { id: 'd-new', name: 'A' });
    expect(useJobsStore.getState()).toMatchObject({ open: false, planner: null });
    openDrawer.mockResolvedValueOnce(false);
    await hostOf().openInTool();
    expect(useJobsStore.getState()).toMatchObject({ open: true, jobId: id });
  });

  it('goes back to the job when closed', () => {
    const target = { jobId: 'job-1', drawerId: 'd1' };
    useJobsStore.getState().openPlanner(target);
    render(<PhotoPlanner target={target} />);
    expect(hostOf()).toMatchObject({ key: 'd1', addLabel: 'Update this drawer' });
    hostOf().close();
    expect(useJobsStore.getState()).toMatchObject({ open: true, jobId: 'job-1', planner: null });
  });
});
