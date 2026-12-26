// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { baseplateDesignId, binId, gridUnits, layoutId } from '@/core/types';
import type { Layout, LayoutId } from '@/core/types';
import { useLayoutStore } from '@/core/store/layout';
import { createTestBin, createTestLayout, resetAllStores } from '@/test/testUtils';
import { useQuotingStore } from '../store/quotingStore';

const h = vi.hoisted(() => ({
  state: { docs: {} as Record<string, unknown>, loaded: true },
}));
vi.mock('../workspace/workspace', () => ({
  workspace: {
    store: { getState: () => h.state },
    save: (id: string, body: unknown) => {
      h.state.docs = { ...h.state.docs, [id]: structuredClone(body) };
      return Promise.resolve();
    },
  },
}));

import { addOpenDrawer, syncOpenDrawer } from './drawerSync';
import type { Job } from './job';
import { createJob, findJob, removeDrawer, updateJob } from './jobActions';
import { readLinks } from './links';

const L1 = layoutId('layout-1');
const activate = (layout: Layout, id: LayoutId) => {
  useLayoutStore.setState({ layout, activeLayoutId: id });
};
const named = (label: string) =>
  createTestLayout({
    name: 'Kitchen (imported)',
    bins: [createTestBin({ id: binId('b1'), width: gridUnits(2), label })],
  });
const labels = (job: Job | null) =>
  job?.drawers.map((d) => (d.layout.bins as { label: string }[])[0]?.label);

let jobId = '';
const onOtherDevice = (label: string) =>
  updateJob(jobId, ({ drawers }) => ({
    drawers: drawers.map((d, i) => (i === 0 ? { ...d, layout: { ...named(label) } } : d)),
  }));

beforeEach(async () => {
  resetAllStores();
  localStorage.clear();
  h.state = { docs: {}, loaded: true };
  activate(named('Forks'), L1);
  jobId = (await createJob('Client')).id;
  expect(await addOpenDrawer(jobId, activate)).toBe(true);
});

describe('the drawer in the editor and its copy in the job', () => {
  it('is added with a clean name and linked', () => {
    expect(findJob(jobId)?.drawers[0]?.name).toBe('Kitchen');
    expect(readLinks()[L1]).toMatchObject({ jobId });
  });

  it('leaves the job alone when nothing changed', async () => {
    const before = h.state.docs;
    await syncOpenDrawer(activate);
    expect(h.state.docs).toBe(before);
  });

  it('sends an edit and typed figures to the job', async () => {
    activate(named('Knives'), L1);
    useQuotingStore
      .getState()
      .setLayoutFigures({ id: L1, name: '' }, { row: { grams: 5, hours: 1 } });
    await syncOpenDrawer(activate);
    expect(labels(findJob(jobId))).toEqual(['Knives']);
    expect(findJob(jobId)?.drawers[0]?.figures).toEqual({ row: { grams: 5, hours: 1 } });
  });

  it('brings a change from another device into the editor', async () => {
    await onOtherDevice('Spoons');
    await syncOpenDrawer(activate);
    expect(useLayoutStore.getState().layout.bins[0]?.label).toBe('Spoons');
    await syncOpenDrawer(activate);
    expect(labels(findJob(jobId))).toEqual(['Spoons']);
  });

  it("leaves this device's baseplate library entry out of the job", async () => {
    const before = h.state.docs;
    const activeBaseplateId = baseplateDesignId('baseplate-here');
    activate({ ...named('Forks'), activeBaseplateId }, L1);
    await syncOpenDrawer(activate);
    expect(h.state.docs).toBe(before);

    await onOtherDevice('Spoons');
    await syncOpenDrawer(activate);
    expect(useLayoutStore.getState().layout.activeBaseplateId).toBe(activeBaseplateId);
  });

  it('keeps both versions when both sides changed', async () => {
    await onOtherDevice('Spoons');
    activate(named('Knives'), L1);
    await syncOpenDrawer(activate);
    const job = findJob(jobId);
    expect(labels(job)).toEqual(['Spoons', 'Knives']);
    expect(job?.drawers[1]?.name).toBe('Kitchen (second version)');
    await syncOpenDrawer(activate);
    expect(findJob(jobId)?.drawers).toHaveLength(2);
  });

  it('lets go of a drawer removed from the job, without touching the layout', async () => {
    await removeDrawer(jobId, findJob(jobId)?.drawers[0]?.id ?? '');
    await syncOpenDrawer(activate);
    expect(readLinks()).toEqual({});
    expect(useLayoutStore.getState().layout.bins).toHaveLength(1);
    expect(findJob(jobId)?.drawers).toEqual([]);
  });
});
