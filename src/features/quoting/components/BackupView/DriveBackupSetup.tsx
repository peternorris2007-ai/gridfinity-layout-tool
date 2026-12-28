import { useState } from 'react';
import { Button, ConfirmDialog, Textarea } from '@/design-system';
import { useToastStore } from '@/core/store/toast';
import { newDriveScript } from '../../backup/driveBackup';
import type { DriveBackup } from '../../hooks/useDriveBackup';
import { QUOTING_TEXT } from '../../text';
import { formatWhen } from '../../utils/formatWhen';

const text = QUOTING_TEXT.backup;
const NEW_SCRIPT_URL = 'https://script.google.com/home/projects/create';

function StatusLine({ status, checking, stale }: DriveBackup) {
  if (checking) return <p className="text-content-secondary">{text.checking}</p>;
  if (!status) return <p className="text-content-secondary">{text.unknown}</p>;
  if (!status.on) return <p className="text-content">{text.off}</p>;
  if (status.last === null) return <p className="text-content">{text.waiting}</p>;
  const when = formatWhen(status.last);
  if (stale) return <p className="text-warning">{text.stale(when)}</p>;
  return (
    <p className="text-content">
      {text.last(when)} {status.photosLeft > 0 && text.photosLeft(status.photosLeft)}
    </p>
  );
}

function Steps({ script }: { readonly script: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(true);
    } catch {
      useToastStore.getState().addToast(text.copyFailed, 'error');
    }
  };
  return (
    <>
      <p className="font-medium text-content">{text.stepsIntro}</p>
      <ol className="flex list-decimal flex-col gap-[var(--space-sm)] pl-5 text-content-secondary">
        {text.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <Textarea aria-label={text.script} rows={3} readOnly value={script} />
      <div className="flex flex-wrap gap-[var(--space-sm)]">
        <Button variant="primary" onClick={() => void copy()}>
          {copied ? text.copied : text.copy}
        </Button>
        <Button
          variant="secondary"
          onClick={() => window.open(NEW_SCRIPT_URL, '_blank', 'noopener')}
        >
          {text.openGoogle}
        </Button>
      </div>
    </>
  );
}

export function DriveBackupSetup({ drive }: { readonly drive: DriveBackup }) {
  const [script, setScript] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const { status } = drive;

  const start = async () => {
    setAsking(false);
    const made = await newDriveScript();
    if (made === null) useToastStore.getState().addToast(text.failed, 'error');
    else setScript(made);
    await drive.refresh();
  };

  return (
    <section className="flex flex-col items-start gap-[var(--space-md)]">
      <h3 className="font-medium text-content">{text.driveTitle}</h3>
      <p className="text-content-secondary">{text.drive}</p>
      <StatusLine {...drive} />
      {script !== null && status?.last == null && <Steps script={script} />}
      {status && script === null && (
        <Button
          variant={status.on ? 'secondary' : 'primary'}
          onClick={() => (status.on ? setAsking(true) : void start())}
        >
          {status.on ? text.setUpAgain : text.setUp}
        </Button>
      )}
      <ConfirmDialog
        isOpen={asking}
        title={text.againTitle}
        message={text.againMessage}
        confirmText={text.setUpAgain}
        cancelText={text.cancel}
        onConfirm={() => void start()}
        onCancel={() => setAsking(false)}
      />
    </section>
  );
}
