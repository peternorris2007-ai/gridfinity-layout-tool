import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';
import { driveScript } from '../src/features/quoting/backup/driveBackup';
import { handleRequest, LOGIN_PATH, type Env } from './privateSite';
import { Workspace } from './workspace';

const SITE = 'https://quote.example';
const PASSWORD = 'a long password';
const PHOTO = 'photo-11111111-2222-4333-8444-555555555555';

let env: Env;
let cookie: string;

const send = (path: string, init: RequestInit = {}) =>
  handleRequest(new Request(SITE + path, init), env);
const signedIn = (path: string, init: RequestInit = {}) =>
  send(path, { ...init, headers: { ...init.headers, Cookie: cookie } });
const withKey = (key: string, path: string, method = 'GET') =>
  send(`/api/backup${path}`, { method, headers: { Authorization: `Bearer ${key}` } });
const save = (id: string, body: unknown) =>
  signedIn(`/api/workspace/${id}`, {
    method: 'PUT',
    headers: { 'X-Base-Rev': '0' },
    body: JSON.stringify(body),
  });
const newKey = async () =>
  ((await (await signedIn('/api/backup/key', { method: 'POST' })).json()) as { key: string }).key;
const status = async () => (await signedIn('/api/backup')).json();

beforeEach(async () => {
  const db = new DatabaseSync(':memory:');
  const storage = new Workspace({
    storage: {
      sql: {
        exec: (query, ...values) => {
          const rows = db.prepare(query).all(...values) as Record<string, string | number | null>[];
          return { toArray: () => rows };
        },
      },
    },
  });
  env = {
    ASSETS: { fetch: () => Promise.resolve(new Response('page')) },
    SITE_PASSWORD: PASSWORD,
    WORKSPACE: { idFromName: () => 'id', get: () => storage },
  };
  const login = await send(LOGIN_PATH, {
    method: 'POST',
    body: new URLSearchParams({ password: PASSWORD }).toString(),
  });
  cookie = (login.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
});

describe('backup access', () => {
  it('needs the site password to make a key, and a genuine key to read', async () => {
    expect((await send('/api/backup/key', { method: 'POST' })).status).toBe(401);
    expect((await withKey('', '/changes')).status).toBe(401);
    expect((await withKey('null', '/changes')).status).toBe(401);
    const key = await newKey();
    expect((await withKey(key, '/changes')).status).toBe(200);
    expect((await withKey(`${key}0`, '/changes')).status).toBe(401);
  });

  it('ends the old key when a new one is made', async () => {
    const old = await newKey();
    await newKey();
    expect((await withKey(old, '/changes')).status).toBe(401);
  });

  it('gives the key no way to write, make keys or reach the rest of the site', async () => {
    const key = await newKey();
    const bearer = { Authorization: `Bearer ${key}` };
    expect((await withKey(key, '/key', 'POST')).status).toBe(404);
    expect((await withKey(key, `/${PHOTO}`, 'PUT')).status).toBe(404);
    expect((await send('/api/workspace', { headers: bearer })).status).toBe(401);
    expect((await send('/api/backupper', { headers: bearer })).status).toBe(401);
  });
});

/** Google's side: enough of Drive and the rest for the script to run. */
const each = <T>(items: readonly T[]) => {
  let i = 0;
  return { hasNext: () => i < items.length, next: () => items[i++] };
};

class DriveFile {
  trashed = false;
  readonly name: string;
  readonly content: unknown;
  constructor(name: string, content: unknown) {
    this.name = name;
    this.content = content;
  }
  getName = () => this.name;
  setTrashed = (on: boolean) => {
    this.trashed = on;
  };
}

class DriveFolder {
  readonly files: DriveFile[] = [];
  readonly folders: DriveFolder[] = [];
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
  getId = () => this.name;
  isTrashed = () => false;
  live = () => this.files.filter((f) => !f.trashed);
  getFiles = () => each(this.live());
  getFoldersByName = (name: string) => each(this.folders.filter((f) => f.name === name));
  createFolder = (name: string) => {
    const folder = new DriveFolder(name);
    this.folders.push(folder);
    return folder;
  };
  createFile = (file: string | DriveFile, content?: string) =>
    this.files.push(typeof file === 'string' ? new DriveFile(file, content) : file);
}

/** Apps Script waits for each answer, so requests go to a copy of what the site would say. */
async function runScript(key: string, drive: DriveFolder, stamp: string, fn = 'backUp') {
  const answers = new Map<string, { status: number; text: string }>();
  const learn = async (path: string, method = 'GET') => {
    const r = await withKey(key, path, method);
    answers.set(path, { status: r.status, text: await r.text() });
  };
  await learn('/changes?since=0');
  await learn(`/${PHOTO}`);
  const asked: string[] = [];
  const triggers: string[] = [];
  const properties = new Map<string, string>(
    drive.folders.length > 0 ? [['folder', 'Drawer backups']] : []
  );
  runInNewContext(`${driveScript(SITE, key)}\n${fn}();`, {
    UrlFetchApp: {
      fetch: (url: string, options: { headers: { Authorization: string } }) => {
        expect(options.headers.Authorization).toBe(`Bearer ${key}`);
        const path = url.slice(`${SITE}/api/backup`.length);
        asked.push(path);
        const answer = answers.get(path) ?? { status: 200, text: '{}' };
        return { getResponseCode: () => answer.status, getContentText: () => answer.text };
      },
    },
    DriveApp: {
      getFolderById: () => drive.folders[0],
      createFolder: drive.createFolder,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name: string) => properties.get(name) ?? null,
        setProperty: (name: string, value: string) => properties.set(name, value),
      }),
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: (name: string) => {
        const builder = {
          timeBased: () => builder,
          everyDays: () => builder,
          atHour: () => builder,
          create: () => triggers.push(name),
        };
        return builder;
      },
    },
    Session: { getScriptTimeZone: () => 'Africa/Johannesburg' },
    Utilities: {
      formatDate: () => stamp,
      base64Decode: (text: string) => Buffer.from(text, 'base64').toString(),
      newBlob: (bytes: unknown, _type: string, name: string) => new DriveFile(name, bytes),
    },
  });
  for (const path of asked.filter((p) => p.startsWith('/done'))) await learn(path, 'POST');
  return { asked, triggers };
}

describe('the script for Google Drive', () => {
  const job = {
    kind: 'job',
    client: 'Example / family',
    drawers: [{ id: 'd1', name: 'Cutlery', layout: {}, plan: { photoId: PHOTO, state: '' } }],
  };

  it('saves everything, each photo once, and reports back', async () => {
    await save('job-1', job);
    await save('settings', { kind: 'settings', rates: {} });
    await save(PHOTO, { kind: 'photo', jpeg: `data:image/jpeg;base64,${btoa('picture')}` });
    const key = await newKey();
    expect(await status()).toEqual({ on: true, last: null, photosLeft: 0 });

    const drive = new DriveFolder('My Drive');
    const { triggers } = await runScript(key, drive, '2026-12-28 02-10', 'setUp');
    expect(triggers).toEqual(['backUp']);
    const [folder] = drive.folders;
    expect(folder?.files.map((f) => f.name)).toEqual(['Backup 2026-12-28 02-10.json']);
    expect(JSON.parse(String(folder?.files[0]?.content))).toMatchObject({
      format: 'drawer-backup',
      version: 1,
      docs: [
        { id: 'job-1', body: job },
        { id: 'settings', body: { kind: 'settings', rates: {} } },
      ],
    });
    expect(folder?.folders[0]?.files).toMatchObject([
      { name: `Example   family, Cutlery (${PHOTO}).jpg`, content: 'picture' },
    ]);
    expect(await status()).toMatchObject({ on: true, last: expect.any(String), photosLeft: 0 });

    const second = await runScript(key, drive, '2026-12-29 02-10');
    expect(second.asked).toEqual(['/changes?since=0', '/done?photosLeft=0']);
    expect(folder?.files).toHaveLength(2);
  });

  it('keeps thirty daily files and one for each month before that', async () => {
    const key = await newKey();
    const drive = new DriveFolder('My Drive');
    const folder = drive.createFolder('Drawer backups');
    const own = new DriveFile('My notes.json', '');
    folder.files.push(own);
    for (const month of ['10', '11']) {
      for (let day = 1; day <= 30; day++) {
        const name = `Backup 2026-${month}-${String(day).padStart(2, '0')} 02-10.json`;
        folder.files.push(new DriveFile(name, ''));
      }
    }
    await runScript(key, drive, '2026-12-01 02-10');
    const kept = folder.live().map((f) => f.name);
    expect(kept).toHaveLength(32);
    expect(kept).toContain(own.name);
    expect(kept).toContain('Backup 2026-10-30 02-10.json');
    expect(kept).toContain('Backup 2026-11-02 02-10.json');
    expect(kept).not.toContain('Backup 2026-11-01 02-10.json');
  });

  it('stops with a clear message, and reports nothing, when its key is old', async () => {
    const old = await newKey();
    await newKey();
    const drive = new DriveFolder('My Drive');
    await expect(runScript(old, drive, '2026-12-28 02-10')).rejects.toThrow('old key');
    expect(drive.folders).toEqual([]);
    expect(await status()).toMatchObject({ last: null });
  });
});
