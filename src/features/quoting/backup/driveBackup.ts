/** The daily backup to Google Drive, made by a script in the owner's own Google account. */
import script from './driveScript.gs?raw';

/** `cloudflare/backup.ts` */
const ENDPOINT = '/api/backup';
const STALE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export interface DriveBackupStatus {
  readonly on: boolean;
  /** ISO time of the last finished backup. */
  readonly last: string | null;
  readonly photosLeft: number;
}

async function call(path: string, init?: RequestInit): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(ENDPOINT + path, init);
    const isJson = response.headers.get('Content-Type')?.includes('json') ?? false;
    return response.ok && isJson ? ((await response.json()) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Null without a connection, or where there is no online storage. */
export async function driveBackupStatus(): Promise<DriveBackupStatus | null> {
  const answer = await call('');
  if (typeof answer?.on !== 'boolean') return null;
  return {
    on: answer.on,
    last: typeof answer.last === 'string' ? answer.last : null,
    photosLeft: Number(answer.photosLeft ?? 0),
  };
}

/** Makes a new key, which ends the one before, and returns the script that holds it. */
export async function newDriveScript(): Promise<string | null> {
  const answer = await call('/key', { method: 'POST' });
  return typeof answer?.key === 'string' ? driveScript(location.origin, answer.key) : null;
}

export const driveScript = (site: string, key: string): string =>
  script.replace('__SITE__', site).replace('__KEY__', key);

export const isStale = (status: DriveBackupStatus, now: number): boolean =>
  status.last !== null && now - Date.parse(status.last) > STALE_AFTER_MS;
