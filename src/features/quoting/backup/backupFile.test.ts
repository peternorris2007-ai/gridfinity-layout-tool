import { beforeEach, describe, expect, it } from 'vitest';
import type { StoredDoc, WorkspaceDb } from '../workspace/db';
import type { RemoteDoc, WorkspaceRemote } from '../workspace/remote';
import { createWorkspace, type Workspace } from '../workspace/workspace';
import {
  compareBackup,
  makeBackup,
  photosMissing,
  readBackup,
  restore,
  type Backup,
} from './backupFile';

const PHOTO = 'photo-11111111-2222-4333-8444-555555555555';
const NOW = new Date('2026-12-28T10:00:00Z');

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

function online(): WorkspaceRemote {
  const docs = new Map<string, RemoteDoc>();
  let rev = 0;
  return {
    changes: async (since) => ({
      seq: rev,
      more: false,
      docs: [...docs.values()].filter((d) => d.rev > since),
    }),
    read: async (id) => docs.get(id) ?? null,
    write: async (id, base, body) => {
      const current = docs.get(id);
      if ((current?.rev ?? 0) !== base) {
        return { current: current ?? { id, rev: 0, deleted: true } };
      }
      rev += 1;
      docs.set(id, body === null ? { id, rev, deleted: true } : { id, rev, body });
      return { rev };
    },
  };
}

const job = {
  kind: 'job',
  client: 'A',
  drawers: [{ id: 'd', name: 'Cutlery', layout: {}, plan: { photoId: PHOTO, state: '' } }],
};
const photo = { kind: 'photo', jpeg: 'data:image/jpeg;base64,AAAA' };

let here: Workspace;
let backup: Backup;

beforeEach(async () => {
  here = createWorkspace(memoryDb(), online());
  await here.save('job-1', job);
  await here.save('quote-1', { jobId: 'job-1', total: 5 });
  await here.save('settings', { rates: { a: 1 } });
  await here.save(PHOTO, photo);
  const made = await makeBackup(here, NOW);
  expect(made.missingPhotos).toBe(0);
  backup = readBackup(made.text) as Backup;
});

const docs = () => here.store.getState().docs;

describe('backup file', () => {
  it('holds everything, photos included, and finds no difference at first', () => {
    expect(backup.made).toBe(NOW.toISOString());
    expect(Object.keys(backup.docs).sort()).toEqual(['job-1', PHOTO, 'quote-1', 'settings'].sort());
    expect(compareBackup(backup, docs())).toEqual({ gone: [], changed: [], settings: false });
  });

  it('brings a deleted job back with its quote and photo, and leaves the rest', async () => {
    for (const id of ['job-1', 'quote-1', PHOTO]) await here.save(id, null);
    await here.save('settings', { rates: { a: 2 } });
    await here.save('job-2', { kind: 'job', client: 'New', drawers: [] });
    await here.sync();
    expect(await here.read(PHOTO)).toBeNull();

    const { gone, settings } = compareBackup(backup, docs());
    expect([...gone].sort()).toEqual(['job-1', 'quote-1']);
    expect(settings).toBe(true);
    await restore(backup, gone, here);
    expect(docs()).toEqual({
      'job-1': job,
      'job-2': { kind: 'job', client: 'New', drawers: [] },
      'quote-1': { jobId: 'job-1', total: 5 },
      settings: { rates: { a: 2 } },
    });
    expect(await here.read(PHOTO)).toEqual(photo);
    expect(here.store.getState()).toMatchObject({ status: 'synced', pending: false });
  });

  it('goes back to an older version of a job only when asked', async () => {
    await here.save('job-1', { ...job, client: 'B' });
    expect(compareBackup(backup, docs()).changed).toEqual(['job-1']);
    await restore(backup, ['job-1'], here);
    expect(docs()['job-1']).toEqual(job);
  });

  it('names photos that neither the file nor the tool has', async () => {
    const { [PHOTO]: _, ...rest } = backup.docs;
    const lean = { ...backup, docs: rest };
    expect(await photosMissing(lean, ['job-1'], here)).toEqual([]);
    await here.save(PHOTO, null);
    await here.sync();
    expect(await photosMissing(lean, ['job-1'], here)).toEqual([PHOTO]);
  });

  it('refuses other files and skips what it does not know', () => {
    expect(readBackup('nonsense')).toBeNull();
    expect(readBackup('{"bins":[]}')).toBeNull();
    const strange = [{ id: 'job-1', body: {} }, { id: '../x', body: {} }, null];
    const file = { format: 'drawer-backup', version: 1, made: '', docs: strange };
    expect(Object.keys(readBackup(JSON.stringify(file))?.docs ?? {})).toEqual(['job-1']);
  });
});
