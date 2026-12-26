/** The Worker's storage API, see `cloudflare/workspace.ts`. */
const ENDPOINT = '/api/workspace';

export interface RemoteDoc {
  readonly id: string;
  readonly rev: number;
  readonly body?: unknown;
  readonly deleted?: boolean;
  /** Content left out of the list, to be fetched when needed. */
  readonly lazy?: boolean;
}

export interface RemoteChanges {
  readonly seq: number;
  readonly more: boolean;
  readonly docs: readonly RemoteDoc[];
}

/**
 * `none`: this copy of the tool has no online storage (the copy on the Mac).
 * `signedOut`: the site wants its password again. `tooLarge`: this document is
 * over the size limit, others still go. `offline`: anything else.
 */
export type RemoteFailure = 'none' | 'signedOut' | 'tooLarge' | 'offline';

export class RemoteError extends Error {
  readonly reason: RemoteFailure;
  constructor(reason: RemoteFailure) {
    super(reason);
    this.reason = reason;
  }
}

export interface WorkspaceRemote {
  changes(since: number): Promise<RemoteChanges>;
  read(id: string): Promise<RemoteDoc | null>;
  /** The new revision, or the document that is there now when `base` is out of date. */
  write(id: string, base: number, body: unknown): Promise<{ rev: number } | { current: RemoteDoc }>;
}

async function call(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(ENDPOINT + path, init);
  } catch {
    throw new RemoteError('offline');
  }
  if (response.status === 401) throw new RemoteError('signedOut');
  // The dev server answers unknown paths with the app's page; other hosts with 503.
  const isJson = response.headers.get('Content-Type')?.includes('json') ?? false;
  if (response.status === 503 || (response.status === 404 && !isJson) || (response.ok && !isJson)) {
    throw new RemoteError('none');
  }
  return response;
}

const failUnless = (ok: boolean): void => {
  if (!ok) throw new RemoteError('offline');
};

export const workspaceRemote: WorkspaceRemote = {
  changes: async (since) => {
    const response = await call(`?since=${since}`);
    failUnless(response.ok);
    return (await response.json()) as RemoteChanges;
  },
  read: async (id) => {
    const response = await call(`/${id}`);
    if (response.status === 404) return null;
    failUnless(response.ok);
    return (await response.json()) as RemoteDoc;
  },
  write: async (id, base, body) => {
    const response = await call(`/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Base-Rev': String(base) },
      body: JSON.stringify(body),
    });
    if (response.status === 413) throw new RemoteError('tooLarge');
    if (response.status === 409) return { current: (await response.json()) as RemoteDoc };
    failUnless(response.ok);
    return (await response.json()) as { rev: number };
  },
};
