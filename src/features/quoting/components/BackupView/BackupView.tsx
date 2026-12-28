import { useState } from 'react';
import { Button } from '@/design-system';
import { useToastStore } from '@/core/store/toast';
import { deliverExport } from '@/shared/exportDestination/deliverExport';
import { makeBackup } from '../../backup/backupFile';
import type { DriveBackup } from '../../hooks/useDriveBackup';
import { QUOTING_TEXT } from '../../text';
import { today } from '../../utils/today';
import { workspace } from '../../workspace/workspace';
import { DriveBackupSetup } from './DriveBackupSetup';
import { RestoreBackup } from './RestoreBackup';

const text = QUOTING_TEXT.backup;

/** The nightly copy to Google Drive, a copy as a file, and the way back from either. */
export function BackupView({ drive, onBack }: { drive: DriveBackup; onBack: () => void }) {
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const { addToast } = useToastStore.getState();
    try {
      const { text: content, missingPhotos } = await makeBackup(workspace, new Date());
      const blob = new Blob([content], { type: 'application/json' });
      if (await deliverExport(blob, text.fileName(today()))) {
        if (missingPhotos > 0) addToast(text.savedWithout(missingPhotos), 'error');
        else addToast(text.saved, 'success');
      }
    } catch {
      addToast(text.failed, 'error');
    }
    setSaving(false);
  };

  return (
    <div className="flex flex-col gap-[var(--space-xl)] text-sm">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {QUOTING_TEXT.jobs.back}
        </Button>
      </div>
      <p className="text-content-secondary">{text.intro}</p>
      <DriveBackupSetup drive={drive} />
      <section className="flex flex-col items-start gap-[var(--space-md)]">
        <h3 className="font-medium text-content">{text.copyTitle}</h3>
        <Button variant="secondary" disabled={saving} onClick={() => void save()}>
          {saving ? text.saving : text.save}
        </Button>
      </section>
      <RestoreBackup />
    </div>
  );
}
