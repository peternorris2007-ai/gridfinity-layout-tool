/**
 * Documents that follow the maker from device to device: jobs, quotes, rates.
 *
 * Every edit lands in this browser first and is marked dirty, so the tool works
 * without a connection. `sync` sends dirty documents and fetches the rest. When
 * another device got there first, the two edits are merged and sent again.
 */
import { createStore, type StoreApi } from 'zustand/vanilla';
import { generateUUID } from '@/shared/utils/uuid';
import { QUOTING_TEXT } from '../text';
import { workspaceDb, type StoredDoc, type WorkspaceDb } from './db';
import { mergeDocs, same, type KeepBoth } from './merge';
import {
  RemoteError,
  workspaceRemote,
  type RemoteDoc,
  type RemoteFailure,
  type WorkspaceRemote,
} from './remote';

export type SyncStatus = 'starting' | 'syncing' | 'synced' | RemoteFailure;

export interface WorkspaceState {
  /** Everything not deleted, by id. */
  readonly docs: Readonly<Record<string, unknown>>;
  readonly loaded: boolean;
  readonly status: SyncStatus;
  /** Some edits are only on this device so far. */
  readonly pending: boolean;
}

export interface Workspace {
  readonly store: StoreApi<WorkspaceState>;
  /** Reads this device's copy. Safe to call again. */
  load(): Promise<void>;
  /** Saves here at once and sends soon after. Null deletes. */
  save(id: string, body: unknown): Promise<void>;
  /** The content of a document that is not in `docs`, such as a photo. Null when it cannot be had now. */
  read(id: string): Promise<unknown>;
  sync(): Promise<void>;
}

/** Too big to hold on every device: once sent, only the server keeps the content. As in the Worker. */
const LAZY_ID = /^photo-/;
const lazyStub = (id: string, rev: number): StoredDoc => ({
  id,
  body: null,
  rev,
  synced: null,
  dirty: false,
  lazy: true,
});

const SEND_DELAY_MS = 1500;
const MAX_CONFLICT_ROUNDS = 5;

const defaultKeepBoth: KeepBoth = (item) => {
  const name = (item as { name?: unknown }).name;
  return {
    ...item,
    id: generateUUID(),
    ...(typeof name === 'string' ? { name: QUOTING_TEXT.jobs.secondVersion(name) } : {}),
  };
};

export function createWorkspace(
  db: WorkspaceDb,
  remote: WorkspaceRemote,
  keepBoth: KeepBoth = defaultKeepBoth
): Workspace {
  const docs = new Map<string, StoredDoc>();
  const store = createStore<WorkspaceState>()(() => ({
    docs: {},
    loaded: false,
    status: 'starting',
    pending: false,
  }));

  const publish = (status?: SyncStatus): void => {
    const live = [...docs.values()].filter((d) => d.body !== null);
    store.setState({
      docs: Object.fromEntries(live.map((d) => [d.id, d.body])),
      pending: [...docs.values()].some((d) => d.dirty),
      ...(status ? { status } : {}),
    });
  };

  const keep = async (doc: StoredDoc): Promise<void> => {
    if (doc.body === null && !doc.dirty && !doc.lazy) {
      docs.delete(doc.id);
      await db.remove(doc.id);
    } else {
      docs.set(doc.id, doc);
      await db.put(doc);
    }
  };

  /** Takes in a document from the server, merged with any edit made here. */
  const accept = async (theirs: RemoteDoc): Promise<void> => {
    const body = theirs.deleted ? null : (theirs.body ?? null);
    const mine = docs.get(theirs.id);
    if (mine && mine.rev >= theirs.rev) return;
    if (LAZY_ID.test(theirs.id) && !theirs.deleted) {
      // Never edited, only written once and deleted, so there is nothing to merge.
      return keep(mine?.dirty ? { ...mine, rev: theirs.rev } : lazyStub(theirs.id, theirs.rev));
    }
    const settled = { id: theirs.id, body, rev: theirs.rev, synced: body, dirty: false };
    if (!mine?.dirty) return keep(settled);
    // A deletion never wins over work done on the other side.
    const merged =
      body === null || mine.body === null
        ? (body ?? mine.body)
        : mergeDocs(mine.synced, mine.body, body, keepBoth);
    return keep(same(merged, body) ? settled : { ...settled, body: merged, dirty: true });
  };

  const send = async (id: string): Promise<void> => {
    for (let round = 0; round < MAX_CONFLICT_ROUNDS; round++) {
      const doc = docs.get(id);
      if (!doc?.dirty) return;
      const result = await remote.write(id, doc.rev, doc.body);
      if ('rev' in result) {
        const now = docs.get(id) ?? doc;
        // An edit made while this one was on its way still has to go.
        const dirty = !same(now.body, doc.body);
        if (LAZY_ID.test(id) && doc.body !== null && !dirty) return keep(lazyStub(id, result.rev));
        return keep({ id, body: now.body, rev: result.rev, synced: doc.body, dirty });
      }
      await accept(result.current);
      // The server has nothing (its data was reset): send as new.
      const after = docs.get(id);
      if (after && after.rev > result.current.rev)
        await keep({ ...after, rev: result.current.rev });
      publish();
    }
  };

  let loading: Promise<void> | null = null;
  const load = (): Promise<void> => {
    loading ??= db.all().then((all) => {
      for (const doc of all) if (!docs.has(doc.id)) docs.set(doc.id, doc);
      publish();
      store.setState({ loaded: true });
    });
    return loading;
  };

  const sendAll = async (): Promise<void> => {
    for (const id of [...docs.keys()]) {
      try {
        await send(id);
      } catch (error) {
        if (!(error instanceof RemoteError) || error.reason !== 'tooLarge') throw error;
        tooLarge = true;
      }
    }
  };

  let tooLarge = false;
  let running: Promise<void> | null = null;
  let again = false;
  const runOnce = async (): Promise<void> => {
    await load();
    tooLarge = false;
    store.setState({ status: 'syncing' });
    try {
      await sendAll();
      for (let more = true; more;) {
        const page = await remote.changes(await db.seq());
        for (const doc of page.docs) await accept(doc);
        await db.setSeq(page.seq);
        more = page.more;
      }
      // Merging what came in can leave something to send back.
      await sendAll();
      publish(tooLarge ? 'tooLarge' : 'synced');
    } catch (error) {
      publish(error instanceof RemoteError ? error.reason : 'offline');
    }
  };
  const sync = (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = runOnce().finally(() => {
      running = null;
      if (again) {
        again = false;
        void sync();
      }
    });
    return running;
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = async (id: string, body: unknown): Promise<void> => {
    await load();
    const old = docs.get(id);
    if (!old?.lazy && same(old?.body ?? null, body)) return;
    const doc = {
      id,
      body,
      rev: old?.rev ?? 0,
      synced: old?.synced ?? null,
      dirty: !(body === null && !old?.rev),
    };
    // Shown at once; `keep` then writes it to the disk.
    docs.set(id, doc);
    publish();
    await keep(doc);
    clearTimeout(timer);
    timer = setTimeout(() => void sync(), SEND_DELAY_MS);
  };

  const read = async (id: string): Promise<unknown> => {
    await load();
    const here = docs.get(id)?.body;
    if (here !== undefined && here !== null) return here;
    return (await remote.read(id).catch(() => null))?.body ?? null;
  };

  return { store, load, save, read, sync };
}

export const workspace = createWorkspace(workspaceDb, workspaceRemote);

let watching = false;
/** Loads, then stays in step while the page is open and whenever it is returned to. */
export function startWorkspace(): void {
  if (watching) return;
  watching = true;
  const refresh = (): void => {
    if (document.visibilityState === 'visible') void workspace.sync();
  };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  void workspace.sync();
}
