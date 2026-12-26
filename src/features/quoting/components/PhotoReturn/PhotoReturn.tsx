import { useEffect, useState } from 'react';
import { useJobsStore, type PlannerTarget } from '@/core/store/jobs';
import { useLayoutStore } from '@/core/store/layout';
import { ConfirmDialog } from '@/design-system';
import { findJob } from '../../jobs/jobActions';
import { readLinks } from '../../jobs/links';
import { changedSincePlan } from '../../jobs/photoPlan';
import { QUOTING_TEXT } from '../../text';

const text = QUOTING_TEXT.jobs;

function photoOfOpenDrawer(): { target: PlannerTarget; changedName: string | null } {
  const id = useLayoutStore.getState().activeLayoutId;
  const link = id === null ? undefined : readLinks()[id];
  const drawer = link && findJob(link.jobId)?.drawers.find((d) => d.id === link.drawerId);
  if (!link || !drawer?.plan) return { target: { jobId: null, drawerId: null }, changedName: null };
  return {
    target: { jobId: link.jobId, drawerId: link.drawerId },
    changedName: changedSincePlan(drawer) ? drawer.name : null,
  };
}

/** From the layout tool back to the photo page. Asks first when the page would show an older drawer. */
export function PhotoReturn() {
  const [{ target, changedName }] = useState(photoOfOpenDrawer);
  const { openPlanner, askPhoto } = useJobsStore.getState();
  useEffect(() => {
    if (changedName === null) openPlanner(target);
  }, [changedName, target, openPlanner]);
  if (changedName === null) return null;
  return (
    <ConfirmDialog
      isOpen
      title={text.replaceTitle}
      message={text.replaceMessage(changedName)}
      confirmText={text.replace}
      cancelText={text.cancel}
      onConfirm={() => openPlanner(target)}
      onCancel={() => askPhoto(false)}
    />
  );
}
