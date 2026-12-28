// Saves your drawer jobs, quotes, rates and photos to your Google Drive every day.
// Keep this script to yourself: the key below can read all your client jobs.
const SITE = '__SITE__';
const KEY = '__KEY__';
const DAILY_FILES = 30;
const STOP_AFTER_MS = 4 * 60 * 1000; // Google ends a script after 6 minutes.

/** Run this once. It makes the first backup and repeats it every night. */
function setUp() {
  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === 'backUp')
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('backUp').timeBased().everyDays(1).atHour(2).create();
  backUp();
}

function backUp() {
  const started = Date.now();
  const found = {};
  for (let since = 0, more = true; more; ) {
    const page = ask('/changes?since=' + since);
    page.docs.forEach((doc) => {
      if (doc.deleted) delete found[doc.id];
      else found[doc.id] = doc;
    });
    since = page.seq;
    more = page.more;
  }
  const all = Object.values(found);
  const docs = all.filter((doc) => !doc.lazy).map((doc) => ({ id: doc.id, body: doc.body }));

  const now = new Date();
  const day = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd HH-mm');
  const folder = backupFolder();
  folder.createFile(
    'Backup ' + day + '.json',
    JSON.stringify({ format: 'drawer-backup', version: 1, made: now.toISOString(), docs: docs }),
    'application/json'
  );
  const photoIds = all.filter((doc) => doc.lazy).map((doc) => doc.id);
  const left = savePhotos(folder, photoIds, photoNames(docs), started);
  removeOldFiles(folder);
  ask('/done?photosLeft=' + left, 'post');
}

function ask(path, method) {
  const response = UrlFetchApp.fetch(SITE + '/api/backup' + path, {
    method: method || 'get',
    headers: { Authorization: 'Bearer ' + KEY },
    muteHttpExceptions: true,
  });
  const status = response.getResponseCode();
  if (status === 401) {
    throw new Error('This script has an old key. In Jobs, open Backups and set it up again.');
  }
  if (status !== 200) throw new Error('The drawer site answered with error ' + status + '.');
  return JSON.parse(response.getContentText('UTF-8'));
}

function backupFolder() {
  const properties = PropertiesService.getScriptProperties();
  const id = properties.getProperty('folder');
  if (id) {
    try {
      const folder = DriveApp.getFolderById(id);
      if (!folder.isTrashed()) return folder;
    } catch (error) {
      // Deleted for good: start a new one.
    }
  }
  const folder = DriveApp.createFolder('Drawer backups');
  properties.setProperty('folder', folder.getId());
  return folder;
}

/** "Smith kitchen, Cutlery" for each photo, so that they can be told apart in Drive. */
function photoNames(docs) {
  const names = {};
  docs.forEach((doc) => {
    ((doc.body && doc.body.drawers) || []).forEach((drawer) => {
      if (drawer.plan) names[drawer.plan.photoId] = doc.body.client + ', ' + drawer.name;
    });
  });
  return names;
}

/** A photo never changes, so each one is saved once. Returns how many are left for tomorrow. */
function savePhotos(folder, ids, names, started) {
  const existing = folder.getFoldersByName('Photos');
  const photos = existing.hasNext() ? existing.next() : folder.createFolder('Photos');
  const saved = {};
  for (const files = photos.getFiles(); files.hasNext(); ) {
    const id = /photo-[0-9a-f-]+/.exec(files.next().getName());
    if (id) saved[id[0]] = true;
  }
  let left = 0;
  ids
    .filter((id) => !saved[id])
    .forEach((id) => {
      if (Date.now() - started > STOP_AFTER_MS) {
        left += 1;
        return;
      }
      const jpeg = (ask('/' + id).body || {}).jpeg;
      if (!jpeg) return;
      const name = (names[id] || 'Drawer').replace(/[\\/:*?"<>|]/g, ' ') + ' (' + id + ').jpg';
      const bytes = Utilities.base64Decode(jpeg.split(',')[1]);
      photos.createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
    });
  return left;
}

/** Keeps the newest daily files, and the last one of every month before that. */
function removeOldFiles(folder) {
  const backups = [];
  for (const files = folder.getFiles(); files.hasNext(); ) {
    const file = files.next();
    if (/^Backup \d{4}-\d\d-\d\d \d\d-\d\d\.json$/.test(file.getName())) backups.push(file);
  }
  backups.sort((a, b) => (a.getName() < b.getName() ? 1 : -1));
  const months = {};
  backups.forEach((file, index) => {
    const month = file.getName().slice(7, 14);
    if (index >= DAILY_FILES && months[month]) file.setTrashed(true);
    months[month] = true;
  });
}
