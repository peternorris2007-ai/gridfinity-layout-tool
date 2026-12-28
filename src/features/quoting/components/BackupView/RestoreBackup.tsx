import { useRef, useState, type ChangeEvent } from 'react';
import { useStore } from 'zustand';
import { Button, CheckboxRow } from '@/design-system';
import { useToastStore } from '@/core/store/toast';
import {
  compareBackup,
  photosMissing,
  readBackup,
  readPhotos,
  restore,
  type Backup,
} from '../../backup/backupFile';
import { jobsFrom } from '../../jobs/job';
import { QUOTING_TEXT } from '../../text';
import { formatWhen } from '../../utils/formatWhen';
import { workspace } from '../../workspace/workspace';

const text = QUOTING_TEXT.backup;

type Part = 'gone' | 'changed' | 'settings';

const toast = (message: string, kind: 'error' | 'success'): void => {
  useToastStore.getState().addToast(message, kind);
};

export function RestoreBackup() {
  const docs = useStore(workspace.store, (s) => s.docs);
  const status = useStore(workspace.store, (s) => s.status);
  const input = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [missing, setMissing] = useState(0);
  const [busy, setBusy] = useState(false);
  // Going back to an older version is never the default: it undoes later work.
  const [parts, setParts] = useState<Record<Part, boolean>>({
    gone: true,
    changed: false,
    settings: false,
  });

  const differences = backup && compareBackup(backup, docs);
  const wanted = differences
    ? [
        ...(parts.gone ? differences.gone : []),
        ...(parts.changed ? differences.changed : []),
        ...(parts.settings && differences.settings ? ['settings'] : []),
      ]
    : [];
  const nothing =
    differences?.gone.length === 0 && differences.changed.length === 0 && !differences.settings;

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (files.length === 0) return;
    setBusy(true);
    try {
      const data = files.find((f) => /\.json$/i.test(f.name));
      const chosen = data ? readBackup(await data.text()) : backup;
      if (!chosen) {
        toast(text.notABackup, 'error');
        return;
      }
      const photos = await readPhotos(files);
      const next = { ...chosen, docs: { ...photos, ...chosen.docs } };
      const { gone, changed } = compareBackup(next, docs);
      const lost = await photosMissing(next, [...gone, ...changed], workspace);
      setMissing(lost.length);
      setBackup(next);
    } catch {
      toast(text.notABackup, 'error');
    } finally {
      setBusy(false);
    }
  };

  const putBack = async () => {
    if (!backup) return;
    if (status !== 'synced' && status !== 'none') {
      toast(text.notOnline, 'error');
      return;
    }
    setBusy(true);
    try {
      await restore(backup, wanted, workspace);
      toast(text.done, 'success');
      setBackup(null);
    } catch {
      toast(text.failed, 'error');
    }
    setBusy(false);
  };

  const toggle = (part: Part) => (checked: boolean) => setParts((p) => ({ ...p, [part]: checked }));

  return (
    <section className="flex flex-col items-start gap-[var(--space-md)]">
      <h3 className="font-medium text-content">{text.restoreTitle}</h3>
      <p className="text-content-secondary">{text.restore}</p>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid="backup-files"
        accept=".json,application/json,image/jpeg"
        onChange={(e) => void choose(e)}
      />
      {backup && differences && (
        <div className="flex w-full flex-col gap-[var(--space-sm)]">
          <p className="font-medium text-content">{text.from(formatWhen(backup.made))}</p>
          {nothing && <p className="text-content-secondary">{text.nothing}</p>}
          {differences.gone.length > 0 && (
            <CheckboxRow
              label={text.gone(
                differences.gone.filter((id) => id.startsWith('job-')).length,
                differences.gone.filter((id) => id.startsWith('quote-')).length
              )}
              checked={parts.gone}
              onChange={toggle('gone')}
            />
          )}
          {differences.changed.length > 0 && (
            <CheckboxRow
              label={text.changed(
                jobsFrom(docs)
                  .filter((job) => differences.changed.includes(job.id))
                  .map((job) => job.client || QUOTING_TEXT.jobs.untitled)
              )}
              checked={parts.changed}
              onChange={toggle('changed')}
            />
          )}
          {differences.settings && (
            <CheckboxRow
              label={text.settings}
              checked={parts.settings}
              onChange={toggle('settings')}
            />
          )}
          {missing > 0 && <p className="text-warning">{text.missing(missing)}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-[var(--space-sm)]">
        <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
          {backup && missing > 0 ? text.addPhotos : text.choose}
        </Button>
        {wanted.length > 0 && (
          <Button variant="primary" disabled={busy} onClick={() => void putBack()}>
            {text.putBack}
          </Button>
        )}
      </div>
    </section>
  );
}
