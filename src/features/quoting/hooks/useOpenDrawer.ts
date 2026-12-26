import { useCallback } from 'react';
import { useToastStore } from '@/core/store/toast';
import { useLayoutActivation } from '@/shared/hooks/useLayoutActivation';
import { useLayoutSwitcher } from '@/shared/hooks/useLayoutSwitcher';
import { layoutOfDrawer, openDrawerAsNew, syncOpenDrawer } from '../jobs/drawerSync';
import type { JobDrawer } from '../jobs/job';
import { QUOTING_TEXT } from '../text';

/** Opens a drawer of a job in the layout tool, in the job's version. Reports its own failure. */
export function useOpenDrawer(): (jobId: string, drawer: JobDrawer) => Promise<boolean> {
  const { activateLayout } = useLayoutActivation();
  const { switchLayout } = useLayoutSwitcher();
  return useCallback(
    async (jobId, drawer) => {
      const here = layoutOfDrawer(drawer.id);
      if (here) {
        if (!(await switchLayout(here)).ok) return false;
        await syncOpenDrawer(activateLayout);
        return true;
      }
      const ok = await openDrawerAsNew(jobId, drawer, activateLayout).catch(() => false);
      if (!ok)
        useToastStore.getState().addToast({ type: 'error', message: QUOTING_TEXT.jobs.openFailed });
      return ok;
    },
    [activateLayout, switchLayout]
  );
}
