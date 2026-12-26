/**
 * Keeps the drawer in the editor and its copy in the job the same, whichever of
 * the two was changed. Work is never dropped: when both changed, the job keeps
 * this device's version as an extra drawer.
 */
import { isErr, isOk } from '@/core/result';
import { isRealLayoutId } from '@/core/constants';
import { createLayoutEntry } from '@/core/storage';
import { queueLibraryWrite, saveOpenLayout, useLayoutStore, useLibraryStore } from '@/core/store';
import { useSharedPreviewStore } from '@/core/store/sharedPreview';
import type { Layout, LayoutId } from '@/core/types';
import { layoutId } from '@/core/types';
import { generateUUID } from '@/shared/utils/uuid';
import { slicerFiguresFor, useQuotingStore, type LayoutFigures } from '../store/quotingStore';
import { QUOTING_TEXT } from '../text';
import { clientProjectName } from '../utils/clientContents';
import { same } from '../workspace/merge';
import { workspace } from '../workspace/workspace';
import { captureLayout, restoreLayout, type DesignIds } from './drawerLayout';
import type { JobDrawer } from './job';
import { findJob, putDrawer } from './jobActions';
import { fingerprint, nextStep, readLinks, writeLink, type DrawerLink } from './links';

export type Activate = (layout: Layout, id: LayoutId) => void;
type Content = Omit<JobDrawer, 'id'>;

// One at a time: each step reads what the one before it wrote.
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = turn.then(work, work);
  turn = mine.catch(() => undefined);
  return mine;
}

const figuresOf = (id: LayoutId, name: string): LayoutFigures =>
  slicerFiguresFor(useQuotingStore.getState().slicerOverrides, { id, name });

/** The layout in the editor as a job would keep it. Null when a shape it uses is missing here. */
async function captureHere(id: LayoutId, layout: Layout, ids: DesignIds): Promise<Content | null> {
  const captured = await captureLayout(layout, ids);
  if (!captured) return null;
  const name = clientProjectName(layout.name);
  return { name, layout: { ...captured, name }, figures: figuresOf(id, layout.name) };
}

async function linkOpenLayout(
  id: LayoutId,
  jobId: string,
  drawer: JobDrawer,
  designIds: DesignIds
): Promise<void> {
  const here = await captureHere(id, useLayoutStore.getState().layout, designIds);
  if (!here) return;
  const link: DrawerLink = {
    jobId,
    drawerId: drawer.id,
    designIds,
    inJob: fingerprint(drawer),
    here: fingerprint(here),
  };
  writeLink(id, link);
}

/** Puts the job's version in the editor, over the linked layout. False when it could not be read. */
async function fetchDrawer(
  id: LayoutId,
  shown: Layout,
  jobId: string,
  drawer: JobDrawer,
  activate: Activate
): Promise<boolean> {
  const restored = await restoreLayout(drawer);
  const now = useLayoutStore.getState();
  // Edited or closed while this was loading: the next round looks again.
  if (!restored || now.layout !== shown || now.activeLayoutId !== id) return false;
  // The baseplate library entry would bring its own settings back, so it only stays while they agree.
  const samePlate = same(shown.baseplateParams, restored.layout.baseplateParams);
  activate(
    samePlate && shown.activeBaseplateId
      ? { ...restored.layout, activeBaseplateId: shown.activeBaseplateId }
      : restored.layout,
    id
  );
  useQuotingStore.getState().setLayoutFigures({ id, name: restored.layout.name }, drawer.figures);
  await saveOpenLayout();
  await linkOpenLayout(id, jobId, drawer, restored.designIds);
  return true;
}

export const syncOpenDrawer = (activate: Activate): Promise<void> =>
  inTurn(async () => {
    if (!workspace.store.getState().loaded) return;
    const { activeLayoutId: id, layout } = useLayoutStore.getState();
    const link = id === null ? undefined : readLinks()[id];
    if (id === null || !link) return;
    const drawer = findJob(link.jobId)?.drawers.find((d) => d.id === link.drawerId);
    if (!drawer) {
      writeLink(id, null);
      return;
    }
    const here = await captureHere(id, layout, link.designIds);
    if (!here || useLayoutStore.getState().layout !== layout) return;
    const marks = { inJob: fingerprint(drawer), here: fingerprint(here) };
    const step = nextStep(link, marks.inJob, marks.here);
    if (step === 'agree') writeLink(id, { ...link, ...marks });
    if (step === 'send') {
      await putDrawer(link.jobId, { ...drawer, ...here });
      writeLink(id, { ...link, inJob: marks.here, here: marks.here });
    }
    if (step === 'split') {
      const name = QUOTING_TEXT.jobs.secondVersion(here.name);
      await putDrawer(link.jobId, { ...here, name, id: generateUUID() });
      // From here on the editor's version is safe in the job.
      writeLink(id, { ...link, here: marks.here });
    }
    if (step === 'split' || step === 'fetch') {
      await fetchDrawer(id, layout, link.jobId, drawer, activate);
    }
  });

/** Saves a layout as a new entry of the library and opens it. */
async function openAsNewLayout(layout: Layout, activate: Activate): Promise<LayoutId | null> {
  if (isErr(await saveOpenLayout())) return null;
  const created = await queueLibraryWrite(async (library) => {
    const result = await createLayoutEntry(layout, library, {
      name: layout.name,
      author: library.settings.authorName,
      activate: true,
    });
    if (isOk(result)) {
      useSharedPreviewStore.getState().clearSharedLayoutPreview();
      useLibraryStore.getState().setLibrary(result.value.library);
      activate(result.value.layout, layoutId(result.value.layoutId));
    }
    return result;
  });
  return isOk(created) ? layoutId(created.value.layoutId) : null;
}

/** Adds the drawer in the editor to a job. False when it could not be saved. */
export const addOpenDrawer = (jobId: string, activate: Activate): Promise<boolean> =>
  inTurn(async () => {
    const open = useLayoutStore.getState();
    // One opened from a link is not in the library yet.
    const id =
      open.activeLayoutId !== null && isRealLayoutId(open.activeLayoutId)
        ? open.activeLayoutId
        : await openAsNewLayout(open.layout, activate);
    if (id === null) return false;
    const here = await captureHere(id, useLayoutStore.getState().layout, {});
    if (!here) return false;
    const drawer = { ...here, id: generateUUID() };
    await putDrawer(jobId, drawer);
    const mark = fingerprint(drawer);
    writeLink(id, { jobId, drawerId: drawer.id, designIds: {}, inJob: mark, here: mark });
    return true;
  });

/** The layout on this device that holds a drawer, if it was opened here before. */
export function layoutOfDrawer(drawerId: string): LayoutId | null {
  const links = readLinks();
  const entry = useLibraryStore
    .getState()
    .library.entries.find(({ id }) => links[id]?.drawerId === drawerId);
  return entry ? layoutId(entry.id) : null;
}

/** Opens a drawer that this device does not have yet. */
export const openDrawerAsNew = (
  jobId: string,
  drawer: JobDrawer,
  activate: Activate
): Promise<boolean> =>
  inTurn(async () => {
    const restored = await restoreLayout(drawer);
    const id = restored && (await openAsNewLayout(restored.layout, activate));
    if (!restored || !id) return false;
    useQuotingStore.getState().setLayoutFigures({ id, name: restored.layout.name }, drawer.figures);
    await linkOpenLayout(id, jobId, drawer, restored.designIds);
    return true;
  });
