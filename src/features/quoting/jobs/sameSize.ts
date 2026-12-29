/** Several drawers of one size: each is a drawer of its own, with its own photo and contents. */
import { generateUUID } from '@/shared/utils/uuid';
import { isToFill, type JobDrawer } from './job';
import { findJob, updateJob } from './jobActions';

/** "Cutlery" gives "Cutlery 2", and "Cutlery 2" gives "Cutlery 3". */
function nextName(name: string, taken: ReadonlySet<string>): string {
  const base = name.replace(/ \d+$/, '').slice(0, 58);
  let n = 2;
  while (taken.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

/** Empty drawers with the size of `like`, next to the drawers there are. */
export function sameSizeDrawers(
  like: JobDrawer,
  count: number,
  others: readonly JobDrawer[]
): JobDrawer[] {
  const taken = new Set([like, ...others].map((d) => d.name));
  const { linkedDesigns: _, ...layout } = like.layout;
  return Array.from({ length: count }, () => {
    const name = nextName(like.name, taken);
    taken.add(name);
    return {
      id: generateUUID(),
      name,
      layout: { ...layout, name, bins: [] },
      figures: {},
      sameSizeAs: like.sameSizeAs ?? like.id,
    };
  });
}

export const addSameSize = (jobId: string, drawerId: string): Promise<void> =>
  updateJob(jobId, ({ drawers }) => ({
    drawers: drawers.flatMap((d) =>
      d.id === drawerId ? [d, ...sameSizeDrawers(d, 1, drawers)] : [d]
    ),
  }));

/** This drawer and the ones that were counted with it, in the order of the job. */
export function sameSizeSet(
  drawer: JobDrawer,
  drawers: readonly JobDrawer[]
): readonly JobDrawer[] {
  const first = (d: JobDrawer) => d.sameSizeAs ?? d.id;
  return drawers.filter((d) => first(d) === first(drawer));
}

/** The drawer whose layout `drawer` can take over. */
export function layoutToCopy(
  drawer: JobDrawer,
  drawers: readonly JobDrawer[]
): JobDrawer | undefined {
  return drawers.find((d) => d.id === drawer.sameSizeAs && !isToFill(d));
}

export async function copyLayout(jobId: string, drawerId: string): Promise<void> {
  const drawers = findJob(jobId)?.drawers ?? [];
  const drawer = drawers.find((d) => d.id === drawerId);
  const from = drawer && layoutToCopy(drawer, drawers);
  if (!from) return;
  await updateJob(jobId, (job) => ({
    drawers: job.drawers.map((d) =>
      d.id === drawerId
        ? { ...d, layout: { ...from.layout, name: d.name }, figures: from.figures }
        : d
    ),
  }));
}
