import { create } from 'zustand';

/** The photo planner, for a new drawer of a job or for one that was planned from a photo. */
export interface PlannerTarget {
  /** Null: the client is picked at the end. */
  readonly jobId: string | null;
  readonly drawerId: string | null;
  /** The step of the planner to open at. */
  readonly step?: string;
}

interface JobsState {
  /** The window with clients, their drawers and quotes. */
  open: boolean;
  /** The job shown in it. Null: the list. */
  jobId: string | null;
  planner: PlannerTarget | null;
  /** "Photo" was pressed in the layout tool: go to the open drawer's photo, or start a new one. */
  photoAsked: boolean;
  setOpen: (open: boolean) => void;
  showJob: (jobId: string | null) => void;
  /** Takes the place of the jobs window until it is closed, which shows `jobId`. */
  openPlanner: (target: PlannerTarget) => void;
  closePlanner: (jobId: string | null) => void;
  askPhoto: (photoAsked: boolean) => void;
  /** Leaves the planner and the jobs window for the layout tool. */
  showTool: () => void;
}

// The installed app starts at `/?photo`. Read here, before routing rewrites the address.
const search = (globalThis as { location?: { search: string } }).location?.search ?? '';
const startsWith = (name: string): boolean => new URLSearchParams(search).has(name);

export const useJobsStore = create<JobsState>()((set) => ({
  open: startsWith('jobs'),
  jobId: null,
  planner: startsWith('photo') ? { jobId: null, drawerId: null } : null,
  photoAsked: false,
  setOpen: (open) => set({ open, jobId: null }),
  showJob: (jobId) => set({ jobId }),
  openPlanner: (planner) => set({ planner, open: false, photoAsked: false }),
  closePlanner: (jobId) => set({ planner: null, open: true, jobId }),
  askPhoto: (photoAsked) => set({ photoAsked }),
  showTool: () => set({ planner: null, open: false, jobId: null }),
}));
