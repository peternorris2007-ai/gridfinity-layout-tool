import { useEffect } from 'react';
import { useStore } from 'zustand';
import { STAGING_ID } from '@/core/constants';
import { useClientModeStore } from '@/core/store/clientMode';
import { useLayoutStore } from '@/core/store/layout';
import type { Job } from '../../jobs/job';
import { useJobQuote, useJobs } from '../../hooks/useJobs';
import { useQuote } from '../../hooks/useQuote';
import { leaveFullscreen } from '../../utils/fullscreen';
import { workspace } from '../../workspace/workspace';
import { ClientScreen } from '../ClientScreen';

function close(): void {
  leaveFullscreen();
  useClientModeStore.getState().setOpen(false);
}

/** Nothing to show a client, such as a drawer that was never saved, after a reload. */
function CloseEmpty() {
  useEffect(close, []);
  return null;
}

function OpenLayout() {
  const layout = useLayoutStore((s) => s.layout);
  const { quote, channel, delivery, designs, loading } = useQuote();
  if (layout.bins.every((b) => b.layerId === STAGING_ID)) return <CloseEmpty />;
  return (
    <ClientScreen
      drawers={[{ id: 'open', name: layout.name, layout, designs }]}
      total={quote.total}
      channel={channel}
      delivery={delivery}
      loading={loading}
      onClose={close}
    />
  );
}

function WholeJob({ job }: { readonly job: Job }) {
  const { quote, drawers } = useJobQuote(job);
  const [first, ...rest] = drawers;
  if (!first) return <CloseEmpty />;
  return (
    <ClientScreen
      drawers={[first, ...rest]}
      total={quote.total}
      channel={job.channel}
      delivery={job.delivery}
      onClose={close}
    />
  );
}

/** The full-screen client presentation, of the drawer in the editor or of a whole job. */
export function ClientMode() {
  const jobId = useClientModeStore((s) => s.jobId);
  const loaded = useStore(workspace.store, (s) => s.loaded);
  const job = useJobs().find((j) => j.id === jobId);
  if (jobId === null) return <OpenLayout />;
  if (job) return <WholeJob job={job} />;
  // Right after a reload the jobs are still being read.
  return loaded ? <CloseEmpty /> : null;
}
