import { create } from 'zustand';

interface JobsState {
  /** The window with clients, their drawers and quotes. */
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useJobsStore = create<JobsState>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));
