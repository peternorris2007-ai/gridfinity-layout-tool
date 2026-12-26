import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { Workspace, WORKSPACE_PATH } from './workspace';

function workspace(): Workspace {
  const db = new DatabaseSync(':memory:');
  return new Workspace({
    storage: {
      sql: {
        exec: (query, ...values) => {
          const rows = db.prepare(query).all(...values) as Record<string, string | number | null>[];
          return { toArray: () => rows };
        },
      },
    },
  });
}

const url = (path = '') => `https://quote.example${WORKSPACE_PATH}${path}`;
const put = (w: Workspace, id: string, base: number, body: unknown) =>
  w.fetch(
    new Request(url(`/${id}`), {
      method: 'PUT',
      headers: { 'X-Base-Rev': String(base) },
      body: JSON.stringify(body),
    })
  );
const since = async (w: Workspace, n: number) =>
  (await w.fetch(new Request(url(`?since=${n}`)))).json();

describe('workspace storage', () => {
  it('stores documents and lists what changed since a point', async () => {
    const w = workspace();
    expect(await (await put(w, 'job-1', 0, { client: 'A' })).json()).toEqual({
      id: 'job-1',
      rev: 1,
    });
    await put(w, 'job-2', 0, { client: 'B' });
    await put(w, 'job-1', 1, { client: 'A2' });
    expect(await since(w, 0)).toEqual({
      seq: 3,
      more: false,
      docs: [
        { id: 'job-2', rev: 2, body: { client: 'B' } },
        { id: 'job-1', rev: 3, body: { client: 'A2' } },
      ],
    });
    expect(await since(w, 3)).toEqual({ seq: 3, more: false, docs: [] });
  });

  it('refuses a write that started from an older revision and hands back the current one', async () => {
    const w = workspace();
    await put(w, 'job-1', 0, { client: 'A' });
    await put(w, 'job-1', 1, { client: 'newer' });
    const response = await put(w, 'job-1', 1, { client: 'older' });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ id: 'job-1', rev: 2, body: { client: 'newer' } });
  });

  it('tells other devices about a deletion', async () => {
    const w = workspace();
    await put(w, 'job-1', 0, {});
    await put(w, 'job-1', 1, null);
    expect(await since(w, 1)).toMatchObject({ docs: [{ id: 'job-1', rev: 2, deleted: true }] });
  });

  it('lists photos without their content and serves them one by one', async () => {
    const w = workspace();
    await put(w, 'photo-1', 0, 'data');
    expect(await since(w, 0)).toMatchObject({ docs: [{ id: 'photo-1', lazy: true }] });
    const one = await w.fetch(new Request(url('/photo-1')));
    expect(await one.json()).toMatchObject({ body: 'data' });
  });

  it('splits a long list into pages', async () => {
    const w = workspace();
    const big = 'x'.repeat(1_400_000);
    for (let i = 1; i <= 4; i++) await put(w, `job-${i}`, 0, big);
    const first = (await since(w, 0)) as { seq: number; more: boolean; docs: unknown[] };
    expect(first).toMatchObject({ seq: 2, more: true });
    expect(((await since(w, first.seq)) as typeof first).more).toBe(false);
  });

  it('refuses bad ids, bad JSON and documents that are too large', async () => {
    const w = workspace();
    expect((await put(w, 'No_Good', 0, {})).status).toBe(400);
    expect((await put(w, 'job-1', 0, 'x'.repeat(1_600_000))).status).toBe(413);
    const broken = new Request(url('/job-1'), {
      method: 'PUT',
      headers: { 'X-Base-Rev': '0' },
      body: '{',
    });
    expect((await w.fetch(broken)).status).toBe(400);
  });
});
