import { describe, expect, it } from 'vitest';
import type { StoredDoc, WorkspaceDb } from './db';
import { RemoteError, type RemoteDoc, type WorkspaceRemote } from './remote';
import { createWorkspace } from './workspace';

function memoryDb(): WorkspaceDb {
  const docs = new Map<string, StoredDoc>();
  let seq = 0;
  return {
    all: async () => [...docs.values()],
    put: async (doc) => void docs.set(doc.id, doc),
    remove: async (id) => void docs.delete(id),
    seq: async () => seq,
    setSeq: async (n) => {
      seq = n;
    },
  };
}

function server() {
  const docs = new Map<string, RemoteDoc>();
  let rev = 0;
  let online = true;
  const guard = () => {
    if (!online) throw new RemoteError('offline');
  };
  const remote: WorkspaceRemote = {
    changes: async (since) => {
      guard();
      const changed = [...docs.values()].filter((d) => d.rev > since).sort((a, b) => a.rev - b.rev);
      return { seq: rev, more: false, docs: changed };
    },
    read: async (id) => docs.get(id) ?? null,
    write: async (id, base, body) => {
      guard();
      const current = docs.get(id);
      if ((current?.rev ?? 0) !== base) {
        return { current: current ?? { id, rev: 0, deleted: true } };
      }
      rev += 1;
      docs.set(id, body === null ? { id, rev, deleted: true } : { id, rev, body });
      return { rev };
    },
  };
  return { remote, docs, setOnline: (on: boolean) => (online = on) };
}

const device = (remote: WorkspaceRemote, db = memoryDb()) =>
  createWorkspace(db, remote, (item) => ({ ...item, id: `${item.id}-other` }));

describe('workspace', () => {
  it('brings a document to another device, then its deletion', async () => {
    const s = server();
    const mac = device(s.remote);
    const phone = device(s.remote);
    await mac.save('job-1', { client: 'A' });
    await mac.sync();
    await phone.sync();
    expect(phone.store.getState().docs).toEqual({ 'job-1': { client: 'A' } });
    await phone.save('job-1', null);
    await phone.sync();
    await mac.sync();
    expect(mac.store.getState()).toMatchObject({ docs: {}, pending: false, status: 'synced' });
  });

  it('keeps edits made offline through a reload and sends them later', async () => {
    const s = server();
    const db = memoryDb();
    const tablet = device(s.remote, db);
    s.setOnline(false);
    await tablet.save('job-1', { client: 'A' });
    await tablet.sync();
    expect(tablet.store.getState()).toMatchObject({ status: 'offline', pending: true });
    s.setOnline(true);
    const reopened = device(s.remote, db);
    await reopened.sync();
    expect(reopened.store.getState()).toMatchObject({ status: 'synced', pending: false });
    expect(s.docs.get('job-1')?.body).toEqual({ client: 'A' });
  });

  it('merges edits made on two devices at once, and both end up the same', async () => {
    const s = server();
    const mac = device(s.remote);
    const phone = device(s.remote);
    await mac.save('job-1', { client: 'A', drawers: [{ id: 'd1', v: 1 }] });
    await mac.sync();
    await phone.sync();
    await mac.save('job-1', { client: 'A', drawers: [{ id: 'd1', v: 2 }, { id: 'd2' }] });
    await phone.save('job-1', { client: 'B', drawers: [{ id: 'd1', v: 3 }] });
    await mac.sync();
    await phone.sync();
    await mac.sync();
    const expected = {
      client: 'B',
      drawers: [{ id: 'd1', v: 2 }, { id: 'd1-other', v: 3 }, { id: 'd2' }],
    };
    expect(phone.store.getState().docs['job-1']).toEqual(expected);
    expect(mac.store.getState().docs['job-1']).toEqual(expected);
  });

  it('does not let a deletion drop work done on the other device', async () => {
    const s = server();
    const mac = device(s.remote);
    const phone = device(s.remote);
    await mac.save('job-1', { v: 1 });
    await mac.sync();
    await phone.sync();
    await phone.save('job-1', { v: 2 });
    await phone.sync();
    await mac.save('job-1', null);
    await mac.sync();
    expect(mac.store.getState().docs['job-1']).toEqual({ v: 2 });
  });

  it('sends an edited document as new when the online copy was emptied', async () => {
    const db = memoryDb();
    const before = device(server().remote, db);
    await before.save('job-1', { v: 1 });
    await before.sync();
    const s = server();
    const after = device(s.remote, db);
    await after.save('job-1', { v: 2 });
    await after.sync();
    expect(s.docs.get('job-1')?.body).toEqual({ v: 2 });
  });

  it('keeps a photo online only, and can still read and delete it from any device', async () => {
    const s = server();
    const tablet = device(s.remote);
    const mac = device(s.remote);
    await tablet.save('photo-1', { jpeg: 'x' });
    expect(await tablet.read('photo-1')).toEqual({ jpeg: 'x' });
    await tablet.sync();
    await mac.sync();
    expect(tablet.store.getState()).toMatchObject({ docs: {}, pending: false });
    expect(await tablet.read('photo-1')).toEqual({ jpeg: 'x' });
    expect(await mac.read('photo-1')).toEqual({ jpeg: 'x' });
    await mac.save('photo-1', null);
    await mac.sync();
    await tablet.sync();
    expect(s.docs.get('photo-1')).toMatchObject({ deleted: true });
    expect(await tablet.read('photo-1')).toBeNull();
  });
});
