/**
 * Online storage for jobs, rates and photos: one SQLite Durable Object holding
 * small documents by id. Every write names the revision it started from, so a
 * device that was offline can never overwrite newer work without knowing.
 */

import { BACKUP_PATH, BackupAccess, type Sql } from './backup';

export const WORKSPACE_PATH = '/api/workspace';
const MAX_BODY_BYTES = 1_500_000;
const MAX_PAGE_BYTES = 4_000_000;
const DOC_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
/** Listed without their content, which devices fetch one by one when they need it. */
const LAZY_ID = /^photo-/;

type SqlValue = string | number | null;

export interface WorkspaceState {
  readonly storage: { readonly sql: Sql };
}

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Bodies are stored as the JSON text they arrived in, and passed on unparsed. */
const docJson = (row: Record<string, SqlValue>, withBody: boolean): string => {
  const head = `"id":${JSON.stringify(row.id)},"rev":${row.rev}`;
  if (row.body === null) return `{${head},"deleted":true}`;
  return withBody ? `{${head},"body":${row.body}}` : `{${head},"lazy":true}`;
};

const docResponse = (row: Record<string, SqlValue>, status: number): Response =>
  new Response(docJson(row, true), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export class Workspace {
  private readonly sql: Sql;
  private readonly backup: BackupAccess;

  constructor(state: WorkspaceState) {
    this.sql = state.storage.sql;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT)'
    );
    this.sql.exec('CREATE UNIQUE INDEX IF NOT EXISTS docs_rev ON docs (rev)');
    this.backup = new BackupAccess(this.sql, {
      changes: (since) => this.changes(since),
      doc: (id) => this.serve(id),
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith(BACKUP_PATH)) return this.backup.fetch(request);
    const id = url.pathname.slice(WORKSPACE_PATH.length + 1);
    if (id === '') {
      return request.method === 'GET'
        ? this.changes(Number(url.searchParams.get('since') ?? 0))
        : json({ error: 'method' }, 405);
    }
    if (!DOC_ID.test(id)) return json({ error: 'id' }, 400);
    if (request.method === 'GET') return this.serve(id);
    if (request.method === 'PUT') return this.write(id, request);
    return json({ error: 'method' }, 405);
  }

  private serve(id: string): Response {
    const row = this.read(id);
    return row ? docResponse(row, 200) : json({ error: 'missing' }, 404);
  }

  private read(id: string): Record<string, SqlValue> | undefined {
    return this.sql.exec('SELECT id, rev, body FROM docs WHERE id = ?', id).toArray()[0];
  }

  /** Everything written after `since`, oldest first, in pages. */
  private changes(since: number): Response {
    if (!Number.isInteger(since) || since < 0) return json({ error: 'since' }, 400);
    const index = this.sql
      .exec('SELECT id, rev, LENGTH(body) AS size FROM docs WHERE rev > ? ORDER BY rev', since)
      .toArray();
    const docs: string[] = [];
    let bytes = 0;
    let seq = since;
    for (const { id, rev, size } of index) {
      const lazy = LAZY_ID.test(String(id));
      const cost = lazy ? 0 : Number(size ?? 0);
      if (docs.length > 0 && bytes + cost > MAX_PAGE_BYTES) break;
      const row = this.read(String(id));
      if (row) docs.push(docJson(row, !lazy));
      bytes += cost;
      seq = Number(rev);
    }
    return new Response(
      `{"seq":${seq},"more":${docs.length < index.length},"docs":[${docs.join(',')}]}`,
      { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
    );
  }

  /** Body `null` deletes. The deletion stays listed so other devices learn of it. */
  private async write(id: string, request: Request): Promise<Response> {
    const base = Number(request.headers.get('X-Base-Rev') ?? NaN);
    if (!Number.isInteger(base)) return json({ error: 'base' }, 400);
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json({ error: 'size' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'json' }, 400);
    }
    // Nothing is awaited from here on, so the check and the write cannot be split.
    const current = this.read(id);
    if (Number(current?.rev ?? 0) !== base) {
      return current ? docResponse(current, 409) : json({ id, rev: 0, deleted: true }, 409);
    }
    const last = this.sql.exec('SELECT MAX(rev) AS rev FROM docs').toArray()[0];
    const rev = Number(last?.rev ?? 0) + 1;
    this.sql.exec(
      'INSERT INTO docs (id, rev, body) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET rev = excluded.rev, body = excluded.body',
      id,
      rev,
      body === null ? null : text
    );
    return json({ id, rev });
  }
}
