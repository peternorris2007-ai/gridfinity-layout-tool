// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestBin, createTestLayout } from '@/test/testUtils';
import { workspace } from '../workspace/workspace';
import { DEFAULT_PRINT_SETTINGS } from '@/shared/printSettings';
import { DEFAULT_PRICING_RATES } from '../engine/rates';
import { layoutOf } from './drawerLayout';
import { buildJobQuote } from './jobQuote';
import { addSameSize, copyLayout } from './sameSize';
import { createJob, deleteJob, findJob, putDrawer, removeDrawer } from './jobActions';
import { addPlannedDrawers, changedSincePlan, openPlan, planStart, siblingsOf } from './photoPlan';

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
    expect(await addPlannedDrawers(jobId, null, [planned('Forks')])).toEqual(drawers());
    const [drawer] = drawers();
    expect(drawer).toMatchObject({ name: 'Cutlery', figures: {} });
    const plan = await openPlan(jobId, drawer?.id ?? '');
    expect(plan?.state).toBe('{"label":"Forks"}');
    expect(plan?.photo.size).toBe(4);
  });

  it('updates in place, and keeps only the newest photo', async () => {
    await addPlannedDrawers(jobId, null, [planned('Forks')]);
    const id = drawers()[0]?.id ?? '';
    await addPlannedDrawers(jobId, id, [planned('Knives', 'newer photo')]);
    expect(drawers()).toHaveLength(1);
    expect(drawers()[0]?.id).toBe(id);
    expect(JSON.stringify(drawers()[0]?.layout)).toContain('Knives');
    expect(photos()).toEqual([drawers()[0]?.plan?.photoId]);
  });

  it('refuses a layout that cannot be read, and keeps no photo of it', async () => {
    expect(
      await addPlannedDrawers(jobId, null, [
        planned('ok'),
        { ...planned('x'), layout: { bins: 1 } },
      ])
    ).toBeNull();
    expect(drawers()).toEqual([]);
    expect(photos()).toEqual([]);
  });

  it('notices an edit made in the layout tool', async () => {
    await addPlannedDrawers(jobId, null, [planned('Forks')]);
    const [drawer] = drawers();
    if (!drawer) throw new Error('no drawer');
    expect(changedSincePlan(drawer)).toBe(false);
    await putDrawer(jobId, { ...drawer, layout: { ...drawer.layout, name: 'x', bins: [] } });
    expect(changedSincePlan(drawers()[0] ?? drawer)).toBe(true);
  });

  it('deletes the photo with the drawer, but not while another drawer uses it', async () => {
    await addPlannedDrawers(jobId, null, [planned('Forks')]);
    const [drawer] = drawers();
    if (!drawer) throw new Error('no drawer');
    await putDrawer(jobId, { ...drawer, id: 'copy' });
    await removeDrawer(jobId, drawer.id);
    expect(photos()).toHaveLength(1);
    await deleteJob(jobId);
    expect(photos()).toEqual([]);
  });

  it('adds the other drawers of that size, each with a photo and contents of its own', async () => {
    await addPlannedDrawers(jobId, null, [planned('Forks')], 3);
    expect(drawers().map((d) => d.name)).toEqual(['Cutlery', 'Cutlery 2', 'Cutlery 3']);
    const [first, second] = drawers();
    const size = first && layoutOf(first)?.drawer;
    expect(second && layoutOf(second)).toMatchObject({ drawer: size, bins: [] });
    const start = planStart(jobId, second?.id ?? '');
    expect(start).toMatchObject({ name: 'Cutlery 2', like: { state: '{"label":"Forks"}' } });

    await addPlannedDrawers(jobId, second?.id ?? '', [{ ...planned('Knives'), name: 'Baking' }]);
    expect(drawers().map((d) => d.name)).toEqual(['Cutlery', 'Baking', 'Cutlery 3']);
    expect(planStart(jobId, second?.id ?? '')).toBeNull();
    expect(photos()).toHaveLength(2);
    expect(JSON.stringify(drawers()[0]?.layout)).toContain('Forks');
  });

  it('copies the layout of the first drawer, and prices it only then', async () => {
    const quoted = () => {
      const job = findJob(jobId);
      if (!job) throw new Error('no job');
      return buildJobQuote(job, DEFAULT_PRICING_RATES, DEFAULT_PRINT_SETTINGS);
    };
    await addPlannedDrawers(jobId, null, [planned('Forks')]);
    const alone = quoted().quote.total;
    await addSameSize(jobId, drawers()[0]?.id ?? '');
    expect(quoted()).toMatchObject({ toFill: ['Cutlery 2'], unreadable: [] });
    expect(quoted().quote.total).toBe(alone);
    await copyLayout(jobId, drawers()[1]?.id ?? '');
    expect(quoted().toFill).toEqual([]);
    expect(quoted().drawers.map((d) => d.total)).toEqual([
      quoted().drawers[0]?.total,
      quoted().drawers[0]?.total,
    ]);
    expect(quoted().quote.total).toBeGreaterThan(alone);
  });

  it('adds drawers that were planned together, and lets you switch between them later', async () => {
    const two = [planned('Forks', 'one'), { ...planned('Knives', 'other'), name: 'Cutlery 2' }];
    await addPlannedDrawers(jobId, null, two, 3);
    expect(drawers().map((d) => d.name)).toEqual(['Cutlery', 'Cutlery 2', 'Cutlery 3']);
    const [first, second, third] = drawers();
    expect((await openPlan(jobId, second?.id ?? ''))?.photo.size).toBe(5);
    expect(siblingsOf(jobId, second?.id ?? '').map((d) => d.here)).toEqual([false, true, false]);

    // One that was changed in the layout tool is opened from the job, which asks first.
    if (!first || !third) throw new Error('no drawer');
    await putDrawer(jobId, { ...first, layout: { ...first.layout, bins: [] } });
    expect(siblingsOf(jobId, third.id).map((d) => d.name)).toEqual(['Cutlery 2', 'Cutlery 3']);
  });
});
