// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestBin, createTestLayout } from '@/test/testUtils';
import { workspace } from '../workspace/workspace';
import { createJob, deleteJob, findJob, putDrawer, removeDrawer } from './jobActions';
import { addPlannedDrawer, changedSincePlan, openPlan } from './photoPlan';

const planned = (label: string, photo = 'jpeg') => ({
  name: 'Cutlery',
  layout: { ...createTestLayout({ bins: [createTestBin({ label })] }) },
  photo: new Blob([photo], { type: 'image/jpeg' }),
  state: `{"label":"${label}"}`,
});
const photos = () =>
  Object.keys(workspace.store.getState().docs).filter((id) => id.startsWith('photo-'));

let jobId = '';
const drawers = () => findJob(jobId)?.drawers ?? [];

beforeEach(async () => {
  await workspace.load();
  for (const id of Object.keys(workspace.store.getState().docs)) await workspace.save(id, null);
  jobId = (await createJob('Example family')).id;
});

describe('drawers planned from a photo', () => {
  it('adds one with its photo and opens it again', async () => {
    expect(await addPlannedDrawer(jobId, null, planned('Forks'))).toEqual(drawers()[0]);
    const [drawer] = drawers();
    expect(drawer).toMatchObject({ name: 'Cutlery', figures: {} });
    const plan = await openPlan(jobId, drawer?.id ?? '');
    expect(plan?.state).toBe('{"label":"Forks"}');
    expect(plan?.photo.size).toBe(4);
  });

  it('updates in place, and keeps only the newest photo', async () => {
    await addPlannedDrawer(jobId, null, planned('Forks'));
    const id = drawers()[0]?.id ?? '';
    await addPlannedDrawer(jobId, id, planned('Knives', 'newer photo'));
    expect(drawers()).toHaveLength(1);
    expect(drawers()[0]?.id).toBe(id);
    expect(JSON.stringify(drawers()[0]?.layout)).toContain('Knives');
    expect(photos()).toEqual([drawers()[0]?.plan?.photoId]);
  });

  it('refuses a layout that cannot be read, and keeps no photo of it', async () => {
    expect(
      await addPlannedDrawer(jobId, null, { ...planned('x'), layout: { bins: 1 } })
    ).toBeNull();
    expect(drawers()).toEqual([]);
    expect(photos()).toEqual([]);
  });

  it('notices an edit made in the layout tool', async () => {
    await addPlannedDrawer(jobId, null, planned('Forks'));
    const [drawer] = drawers();
    if (!drawer) throw new Error('no drawer');
    expect(changedSincePlan(drawer)).toBe(false);
    await putDrawer(jobId, { ...drawer, layout: { ...drawer.layout, name: 'x', bins: [] } });
    expect(changedSincePlan(drawers()[0] ?? drawer)).toBe(true);
  });

  it('deletes the photo with the drawer, but not while another drawer uses it', async () => {
    await addPlannedDrawer(jobId, null, planned('Forks'));
    const [drawer] = drawers();
    if (!drawer) throw new Error('no drawer');
    await putDrawer(jobId, { ...drawer, id: 'copy' });
    await removeDrawer(jobId, drawer.id);
    expect(photos()).toHaveLength(1);
    await deleteJob(jobId);
    expect(photos()).toEqual([]);
  });
});
