import { createDbAccessor } from '@/core/storage/backends/openSingleton';

/** One document as this device holds it. */
export interface StoredDoc {
  readonly id: string;
  /** Null once deleted, and while `lazy`. */
  readonly body: unknown;
  /** Server revision that `synced` is. 0: never on the server. */
  readonly rev: number;
  /** The body at `rev`, to tell this device's edits from another's. */
  readonly synced: unknown;
  readonly dirty: boolean;
  /** The content is only on the server, see `Workspace.read`. */
  readonly lazy?: boolean;
}

export interface WorkspaceDb {
  all(): Promise<StoredDoc[]>;
  put(doc: StoredDoc): Promise<void>;
  remove(id: string): Promise<void>;
  seq(): Promise<number>;
  setSeq(seq: number): Promise<void>;
}

const accessor = createDbAccessor({
  name: 'quoting-workspace',
  version: 1,
  upgrade: (db) => {
    db.createObjectStore('docs', { keyPath: 'id' });
    db.createObjectStore('meta');
  },
});

export const workspaceDb: WorkspaceDb = {
  all: () => accessor.run((db) => db.getAll('docs') as Promise<StoredDoc[]>),
  put: async (doc) => {
    await accessor.run((db) => db.put('docs', doc));
  },
  remove: (id) => accessor.run((db) => db.delete('docs', id)),
  seq: async () => Number((await accessor.run((db) => db.get('meta', 'seq'))) ?? 0),
  setSeq: async (seq) => {
    await accessor.run((db) => db.put('meta', seq, 'seq'));
  },
};
