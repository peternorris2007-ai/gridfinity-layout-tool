import { Suspense, useCallback, useEffect } from 'react';
import { useStore } from 'zustand';
import { useClientModeStore } from '@/core/store/clientMode';
import { useJobsStore } from '@/core/store/jobs';
import { useLayoutStore } from '@/core/store/layout';
import { useCustomBins } from '@/features/bin-designer';
import { useLayoutActivation } from '@/shared/hooks/useLayoutActivation';
import { lazyWithRetry, namedExport } from '@/shared/utils/lazyWithRetry';
import { syncOpenDrawer } from '../../jobs/drawerSync';
import { syncSettings } from '../../jobs/settingsSync';
import { useQuotingStore } from '../../store/quotingStore';
import { startWorkspace, workspace } from '../../workspace/workspace';

const ClientMode = lazyWithRetry(() => import('../ClientMode').then(namedExport('ClientMode')));
const PhotoPlanner = lazyWithRetry(() =>
  import('../PhotoPlanner').then(namedExport('PhotoPlanner'))
);
const PhotoReturn = lazyWithRetry(() => import('../PhotoReturn').then(namedExport('PhotoReturn')));
const JobsDialog = lazyWithRetry(() => import('../JobsDialog').then(namedExport('JobsDialog')));

/** Longer than a drag takes between two moves, so a job is not saved at every step. */
const SETTLE_MS = 1200;

/** Keeps jobs, rates and the open drawer in step, and shows the jobs and client screens. */
export function QuotingRoot() {
  const jobsOpen = useJobsStore((s) => s.open);
  const planner = useJobsStore((s) => s.planner);
  const photoAsked = useJobsStore((s) => s.photoAsked);
  const clientModeOpen = useClientModeStore((s) => s.open);
  const { docs, loaded, status } = useStore(workspace.store);
  const layout = useLayoutStore((s) => s.layout);
  const layoutId = useLayoutStore((s) => s.activeLayoutId);
  const figures = useQuotingStore((s) => s.slicerOverrides);
  const rates = useQuotingStore((s) => s.rates);
  const business = useQuotingStore((s) => s.business);
  // A design edited in the bin designer changes the drawer without touching the layout.
  const designs = useCustomBins();
  const { activateLayout } = useLayoutActivation();

  useEffect(startWorkspace, []);

  const syncDrawer = useCallback(() => void syncOpenDrawer(activateLayout), [activateLayout]);
  useEffect(() => {
    if (!loaded) return undefined;
    const timer = setTimeout(syncDrawer, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [loaded, docs, layout, layoutId, figures, designs, syncDrawer]);

  useEffect(() => {
    if (!loaded) return undefined;
    const timer = setTimeout(() => void syncSettings(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [loaded, docs, status, rates, business]);

  return (
    <Suspense fallback={null}>
      {jobsOpen && <JobsDialog />}
      {photoAsked && <PhotoReturn />}
      {planner && <PhotoPlanner key={planner.drawerId} target={planner} />}
      {clientModeOpen && <ClientMode />}
    </Suspense>
  );
}
