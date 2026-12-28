/**
 * A backup as a file: every job, quote and setting, and the photos. The Drive
 * script writes the same format with the photos as pictures beside it.
 */
import { jobsFrom } from '../jobs/job';
import { same } from '../workspace/merge';
import type { Workspace } from '../workspace/workspace';

export const BACKUP_FORMAT = 'drawer-backup';
const VERSION = 1;
const KNOWN_ID = /^(?:settings|(?:job|quote|photo)-[a-z0-9-]{1,74})$/;
const PHOTO_NAME = /photo-[0-9a-f-]{36}/;
const SETTINGS_ID = 'settings';

type Docs = Readonly<Record<string, unknown>>;

export interface Backup {
  /** ISO time. */
  readonly made: string;
  readonly docs: Docs;
}

export async function makeBackup(
  from: Workspace,
  now: Date
): Promise<{ text: string; missingPhotos: number }> {
  await from.sync();
  const { docs } = from.store.getState();
  const photos: Record<string, unknown> = {};
  let missingPhotos = 0;
  for (const id of photoIds(docs)) {
    const body = await from.read(id);
    if (body === null) missingPhotos += 1;
    else photos[id] = body;
  }
  const all = Object.entries({ ...docs, ...photos }).map(([id, body]) => ({ id, body }));
  const file = { format: BACKUP_FORMAT, version: VERSION, made: now.toISOString(), docs: all };
  return { text: JSON.stringify(file), missingPhotos };
}

function photoIds(docs: Docs): string[] {
  return jobsFrom(docs).flatMap((job) => job.drawers.flatMap((d) => d.plan?.photoId ?? []));
}

/** Null when it is not a backup, or one from a newer version of the tool. */
export function readBackup(text: string): Backup | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { format, version, made, docs } = value as Record<string, unknown>;
  if (format !== BACKUP_FORMAT || version !== VERSION || !Array.isArray(docs)) return null;
  const entries = docs.flatMap((doc: unknown): [string, unknown][] => {
    if (typeof doc !== 'object' || doc === null) return [];
    const { id, body } = doc as Record<string, unknown>;
    return typeof id === 'string' && KNOWN_ID.test(id) && typeof body === 'object' && body !== null
      ? [[id, body]]
      : [];
  });
  return { made: typeof made === 'string' ? made : '', docs: Object.fromEntries(entries) };
}

const toDataUrl = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;,]*/, 'data:image/jpeg'));
    reader.onerror = () => reject(new Error('unreadable'));
    reader.readAsDataURL(file);
  });

/** Pictures from the backup's Photos folder, recognised by the id in their name. */
export async function readPhotos(files: readonly File[]): Promise<Docs> {
  const photos: Record<string, unknown> = {};
  for (const file of files) {
    const id = PHOTO_NAME.exec(file.name)?.[0];
    if (id) photos[id] = { kind: 'photo', jpeg: await toDataUrl(file) };
  }
  return photos;
}

export interface Differences {
  /** Jobs and quotes in the backup that are not here any more. */
  readonly gone: readonly string[];
  /** Jobs that were changed after the backup. */
  readonly changed: readonly string[];
  readonly settings: boolean;
}

export function compareBackup(backup: Backup, now: Docs): Differences {
  const ids = Object.keys(backup.docs).filter((id) => !id.startsWith('photo-'));
  const differs = (id: string): boolean => id in now && !same(now[id], backup.docs[id]);
  return {
    gone: ids.filter((id) => id !== SETTINGS_ID && !(id in now)),
    changed: ids.filter((id) => id.startsWith('job-') && differs(id)),
    settings: SETTINGS_ID in backup.docs && !same(now[SETTINGS_ID], backup.docs[SETTINGS_ID]),
  };
}

/** Photos that the jobs in `ids` need, and that neither the backup nor the tool has. */
export async function photosMissing(
  backup: Backup,
  ids: readonly string[],
  into: Workspace
): Promise<string[]> {
  const missing: string[] = [];
  for (const id of photoIds(pick(backup.docs, ids))) {
    if (!(id in backup.docs) && (await into.read(id)) === null) missing.push(id);
  }
  return missing;
}

const pick = (docs: Docs, ids: readonly string[]): Docs =>
  Object.fromEntries(ids.map((id) => [id, docs[id]]));

/** Puts back the documents in `ids` with the photos they need. Touches nothing else. */
export async function restore(
  backup: Backup,
  ids: readonly string[],
  into: Workspace
): Promise<void> {
  for (const id of photoIds(pick(backup.docs, ids))) {
    if (id in backup.docs && (await into.read(id)) === null) {
      await into.save(id, backup.docs[id]);
    }
  }
  for (const id of ids) await into.save(id, backup.docs[id]);
  await into.sync();
}
