import { useState } from 'react';
import { useStore } from 'zustand';
import { Button, Card, Dialog, Field, Input } from '@/design-system';
import { useJobsStore } from '@/core/store/jobs';
import { useTranslation } from '@/i18n';
import { useDriveBackup } from '../../hooks/useDriveBackup';
import { useJobs } from '../../hooks/useJobs';
import { quotesFor } from '../../jobs/job';
import { createJob } from '../../jobs/jobActions';
import { QUOTING_TEXT } from '../../text';
import { workspace } from '../../workspace/workspace';
import { BackupView } from '../BackupView';
import { JobView } from '../JobView';

const text = QUOTING_TEXT.jobs;

function closeJobs(): void {
  useJobsStore.getState().setOpen(false);
}

function JobList({ onPick }: { readonly onPick: (jobId: string) => void }) {
  const jobs = useJobs();
  const docs = useStore(workspace.store, (s) => s.docs);
  const [client, setClient] = useState('');
  const create = async () => {
    const job = await createJob(client.trim());
    onPick(job.id);
  };
  return (
    <div className="flex flex-col gap-[var(--space-xl)] text-sm">
      <p className="text-content-secondary">{text.intro}</p>
      <form
        className="flex flex-wrap items-end gap-[var(--space-md)]"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div className="min-w-0 flex-1 basis-64">
          <Field label={text.newClient} htmlFor="job-new-client">
            <Input
              id="job-new-client"
              wrapperClassName="w-full"
              value={client}
              maxLength={120}
              placeholder={text.newClientHint}
              onChange={(e) => setClient(e.target.value)}
            />
          </Field>
        </div>
        <Button type="submit" variant="primary">
          {text.create}
        </Button>
        <Button
          variant="secondary"
          onClick={() => useJobsStore.getState().openPlanner({ jobId: null, drawerId: null })}
        >
          {text.photograph}
        </Button>
      </form>
      <ul className="flex flex-col gap-[var(--space-sm)]">
        {jobs.map((job) => (
          <li key={job.id}>
            <Card padding="none">
              <Button
                variant="ghost"
                className="h-auto w-full justify-between gap-[var(--space-md)] p-[var(--space-md)] text-left"
                onClick={() => onPick(job.id)}
              >
                <span className="min-w-0 truncate font-medium text-content">
                  {job.client || text.untitled}
                </span>
                <span className="shrink-0 text-content-secondary">
                  {text.summary(job.drawers.length, quotesFor(docs, job.id).length)}
                </span>
              </Button>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Clients, their drawers and the quotes they were given. */
export function JobsDialog() {
  const t = useTranslation();
  const { jobId, showJob } = useJobsStore();
  const job = useJobs().find((j) => j.id === jobId);
  const status = useStore(workspace.store, (s) => s.status);
  const drive = useDriveBackup();
  const [backups, setBackups] = useState(false);
  const title = job ? job.client || text.untitled : text.title;
  return (
    <Dialog.Root open onClose={closeJobs} size="3xl" height="fixed" fullScreen="mobile">
      <Dialog.Header
        title={backups ? QUOTING_TEXT.backup.title : title}
        bordered
        closeAriaLabel={t('common.close')}
      />
      <Dialog.Body>
        {backups ? (
          <BackupView
            drive={drive}
            onBack={() => {
              setBackups(false);
              showJob(null);
            }}
          />
        ) : job ? (
          <JobView key={job.id} job={job} onBack={() => showJob(null)} onClose={closeJobs} />
        ) : (
          <JobList onPick={showJob} />
        )}
      </Dialog.Body>
      <Dialog.Footer bordered>
        <div className="flex w-full flex-wrap items-center justify-between gap-[var(--space-sm)]">
          <p className="text-xs text-content-secondary" role="status">
            {text.status[status]}
          </p>
          {!backups && (
            <Button
              variant="ghost"
              size="sm"
              className={drive.stale ? 'text-warning' : ''}
              onClick={() => setBackups(true)}
            >
              {drive.stale ? QUOTING_TEXT.backup.overdue : QUOTING_TEXT.backup.button}
            </Button>
          )}
        </div>
      </Dialog.Footer>
    </Dialog.Root>
  );
}
