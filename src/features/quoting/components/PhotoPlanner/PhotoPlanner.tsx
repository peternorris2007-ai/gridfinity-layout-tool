import { useCallback, useRef } from 'react';
import { Dialog } from '@/design-system';
import { useJobsStore, type PlannerTarget } from '@/core/store/jobs';
import { useOpenDrawer } from '../../hooks/useOpenDrawer';
import { jobsFrom, type JobDrawer } from '../../jobs/job';
import { findJob, jobForClient } from '../../jobs/jobActions';
import {
  addPlannedDrawer,
  openPlan,
  planStart,
  type PlanStart,
  type PlannedDrawer,
  type SavedPlan,
} from '../../jobs/photoPlan';
import { useDesignerRouting } from '@/shared/hooks/useDesignerRouting';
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
  /** Size and name of a drawer that was only counted so far. */
  readonly start: PlanStart | null;
  /** Ask how many drawers of this size there are. */
  readonly asksCount: boolean;
  /** To pick the client from. Null when the job is known. */
  readonly clients: readonly string[] | null;
  add(planned: PlannedDrawer & { readonly client: string }): Promise<boolean>;
  /** Leaves for the layout tool with the drawer that was just added. */
  openInTool(): Promise<void>;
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
  const added = useRef<JobDrawer | null>(null);
  const openDrawer = useOpenDrawer();
  const { navigateToPlanner } = useDesignerRouting();
  const close = useCallback(() => closePlanner(shownJob.current), [closePlanner]);

  const connect = useCallback(
    (frame: HTMLIFrameElement | null) => {
      if (!frame) return;
      const host: PlannerHost = {
        key: drawerId ?? jobId ?? 'new',
        addLabel: labelFor(target),
        open: async () => (jobId && drawerId ? openPlan(jobId, drawerId) : null),
        start: jobId && drawerId ? planStart(jobId, drawerId) : null,
        asksCount: drawerId === null,
        clients: jobId ? null : knownClients(),
        add: async ({ client, ...planned }) => {
          // A second try after a failure goes to the same job.
          shownJob.current ??= (await jobForClient(client)).id;
          added.current = await addPlannedDrawer(shownJob.current, drawerId, planned);
          return added.current !== null;
        },
        openInTool: async () => {
          const ok =
            shownJob.current && added.current
              ? await openDrawer(shownJob.current, added.current)
              : false;
          // The drawer is safe in the job, so a failure ends there.
          if (!ok) return close();
          if (/^\/(?!l\/|$)/.test(window.location.pathname)) navigateToPlanner();
          useJobsStore.getState().showTool();
        },
        close,
      };
      Object.assign(frame, { plannerHost: host });
    },
    [target, jobId, drawerId, close, openDrawer, navigateToPlanner]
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
