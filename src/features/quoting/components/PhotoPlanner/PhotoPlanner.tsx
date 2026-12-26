import { useCallback, useRef } from 'react';
import { Dialog } from '@/design-system';
import { useJobsStore, type PlannerTarget } from '@/core/store/jobs';
import { jobsFrom } from '../../jobs/job';
import { findJob, jobForClient } from '../../jobs/jobActions';
import {
  addPlannedDrawer,
  openPlan,
  type PlannedDrawer,
  type SavedPlan,
} from '../../jobs/photoPlan';
import { QUOTING_TEXT } from '../../text';
import { workspace } from '../../workspace/workspace';
import '../../styles/planner.css';

const text = QUOTING_TEXT.jobs;

/** What `public/planner/app.js` finds on its own frame element. */
export interface PlannerHost {
  /** Keeps the unfinished work of one job or drawer apart from another's. */
  readonly key: string;
  readonly addLabel: string;
  open(): Promise<SavedPlan | null>;
  /** To pick the client from. Null when the job is known. */
  readonly clients: readonly string[] | null;
  add(planned: PlannedDrawer & { readonly client: string }): Promise<boolean>;
  close(): void;
}

function labelFor({ jobId, drawerId }: PlannerTarget): string {
  if (drawerId) return text.updateInJob;
  return jobId ? text.addToJob(findJob(jobId)?.client ?? '') : text.addToClient;
}

const knownClients = (): string[] => [
  ...new Set(
    jobsFrom(workspace.store.getState().docs)
      .map((job) => job.client)
      .filter(Boolean)
  ),
];

/** The photo planner, full screen. */
export function PhotoPlanner({ target }: { readonly target: PlannerTarget }) {
  const { jobId, drawerId } = target;
  const closePlanner = useJobsStore((s) => s.closePlanner);
  const shownJob = useRef(jobId);
  const close = useCallback(() => closePlanner(shownJob.current), [closePlanner]);

  const connect = useCallback(
    (frame: HTMLIFrameElement | null) => {
      if (!frame) return;
      const host: PlannerHost = {
        key: drawerId ?? jobId ?? 'new',
        addLabel: labelFor(target),
        open: async () => (jobId && drawerId ? openPlan(jobId, drawerId) : null),
        clients: jobId ? null : knownClients(),
        add: async ({ client, ...planned }) => {
          // A second try after a failure goes to the same job.
          shownJob.current ??= (await jobForClient(client)).id;
          return addPlannedDrawer(shownJob.current, drawerId, planned);
        },
        close,
      };
      Object.assign(frame, { plannerHost: host });
    },
    [target, jobId, drawerId, close]
  );

  return (
    <Dialog.Root
      open
      onClose={close}
      closeOnOverlayClick={false}
      fullScreen="always"
      aria-label={text.planner}
    >
      <iframe
        ref={connect}
        src="/planner/index.html"
        title={text.planner}
        className="photo-planner"
      />
    </Dialog.Root>
  );
}
