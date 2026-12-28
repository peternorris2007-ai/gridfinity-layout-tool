/**
 * The way in for the daily backup: a script in the owner's Google account reads
 * everything with a key of its own, so it never needs the site password. The key
 * can only read. Making a new one ends the old one.
 */
export const BACKUP_PATH = '/api/backup';

type SqlValue = string | number | null;

export interface Sql {
  exec(query: string, ...values: SqlValue[]): { toArray(): Record<string, SqlValue>[] };
}

interface Source {
  changes(since: number): Response;
  doc(id: string): Response;
}

const PHOTO = /^\/photo-[a-z0-9-]{1,74}$/;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Only this is stored, so the storage never holds a key that works. */
const fingerprint = async (key: string): Promise<string> =>
  toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))));

export class BackupAccess {
  private readonly sql: Sql;
  private readonly source: Source;

  constructor(sql: Sql, source: Source) {
    this.sql = sql;
    this.source = source;
    sql.exec('CREATE TABLE IF NOT EXISTS backup (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }

  /**
   * A request with an Authorization header has not been through the site's
   * sign-in, so it stands or falls by its key. Any other one has.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname.slice(BACKUP_PATH.length)}`;
    const authorization = request.headers.get('Authorization');
    if (authorization === null) return this.fromOwner(route);

    const key = authorization.replace(/^Bearer /, '');
    if ((await fingerprint(key)) !== this.get('key')) return json({ error: 'key' }, 401);
    return this.fromScript(route, url, request);
  }

  private async fromOwner(route: string): Promise<Response> {
    if (route === 'GET ') {
      return json({
        on: this.get('key') !== null,
        last: this.get('last'),
        photosLeft: Number(this.get('photosLeft') ?? 0),
      });
    }
    if (route === 'POST /key') {
      const key = toHex(crypto.getRandomValues(new Uint8Array(32)));
      this.set('key', await fingerprint(key));
      this.sql.exec("DELETE FROM backup WHERE name IN ('last', 'photosLeft')");
      return json({ key });
    }
    return json({ error: 'missing' }, 404);
  }

  private async fromScript(route: string, url: URL, request: Request): Promise<Response> {
    if (route === 'GET /changes') {
      return this.source.changes(Number(url.searchParams.get('since') ?? 0));
    }
    const path = url.pathname.slice(BACKUP_PATH.length);
    if (request.method === 'GET' && PHOTO.test(path)) return this.source.doc(path.slice(1));
    if (route === 'POST /done') {
      const left = Number(url.searchParams.get('photosLeft') ?? 0);
      this.set('photosLeft', String(Number.isInteger(left) && left > 0 ? left : 0));
      this.set('last', new Date().toISOString());
      return json({ ok: true });
    }
    return json({ error: 'missing' }, 404);
  }

  private get(name: string): string | null {
    const row = this.sql.exec('SELECT value FROM backup WHERE name = ?', name).toArray()[0];
    return row ? String(row.value) : null;
  }

  private set(name: string, value: string): void {
    this.sql.exec(
      'INSERT INTO backup (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value',
      name,
      value
    );
  }
}
