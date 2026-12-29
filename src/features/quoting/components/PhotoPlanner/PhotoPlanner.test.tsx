import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useJobsStore } from '@/core/store/jobs';
import { createJob, findJob } from '../../jobs/jobActions';
import { addPlannedDrawers } from '../../jobs/photoPlan';
import { workspace } from '../../workspace/workspace';
import { PhotoPlanner, type PlannerHost } from './PhotoPlanner';

vi.mock('../../jobs/photoPlan', () => ({
  addPlannedDrawers: vi.fn(() =>
    Promise.resolve([
      { id: 'd-1', name: 'A' },
      { id: 'd-new', name: 'A' },
    ])
  ),
  openPlan: vi.fn(() => Promise.resolve(null)),
  planStart: vi.fn(() => null),
  siblingsOf: vi.fn(() => []),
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
    expect(await host.add({ client: '', drawers: [planned], shown: 0, count: 2 })).toBe(true);
    expect(addPlannedDrawers).toHaveBeenCalledWith(id, null, [planned], 2);
  });

  it('finds the job of the client, or starts one, when opened on its own', async () => {
    await createJob('Known family');
    render(<PhotoPlanner target={{ jobId: null, drawerId: null }} />);
    const host = hostOf();
    expect(host.clients).toContain('Known family');
    const planned = { name: 'A', layout: {}, photo: new Blob(), state: '{}' };
    await host.add({ client: ' New family ', drawers: [planned], shown: 0, count: 1 });
    host.close();
    const { jobId } = useJobsStore.getState();
    expect(findJob(jobId ?? '')?.client).toBe('New family');
  });

  it('goes on to the layout tool with the drawer just added, or to the job when that fails', async () => {
    const { id } = await createJob('Example family');
    const target = { jobId: id, drawerId: null };
    useJobsStore.getState().openPlanner(target);
    render(<PhotoPlanner target={target} />);
    await hostOf().add({ client: '', drawers: [], shown: 1, count: 2 });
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

  it('goes to another drawer of the same size, at the same step', () => {
    render(<PhotoPlanner target={{ jobId: 'job-1', drawerId: 'd1' }} />);
    hostOf().openSibling('d2', 'mockup');
    const { planner } = useJobsStore.getState();
    expect(planner).toEqual({ jobId: 'job-1', drawerId: 'd2', step: 'mockup' });
    render(<PhotoPlanner key="d2" target={{ jobId: 'job-1', drawerId: 'd2', step: 'mockup' }} />);
    expect(screen.getAllByTitle('Plan a drawer from a photo')[1]).toHaveAttribute(
      'src',
      '/planner/index.html#mockup'
    );
  });
});
