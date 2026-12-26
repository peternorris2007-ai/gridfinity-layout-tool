import { create } from 'zustand';

const KEY = 'quoting-client-mode';

const OPEN_LAYOUT = '1';

function remembered(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const jobIn = (value: string | null): string | null => (value === OPEN_LAYOUT ? null : value);

interface ClientModeState {
  /** The full-screen client presentation. Survives a reload, so refreshing in front of a client shows no costs. */
  open: boolean;
  /** The job being shown. Null for the drawer in the editor. */
  jobId: string | null;
  setOpen: (open: boolean, jobId?: string) => void;
}

export const useClientModeStore = create<ClientModeState>()((set) => ({
  open: remembered() !== null,
  jobId: jobIn(remembered()),
  setOpen: (open, jobId) => {
    try {
      if (open) sessionStorage.setItem(KEY, jobId ?? OPEN_LAYOUT);
      else sessionStorage.removeItem(KEY);
    } catch {
      // Storage can be blocked; the mode still works until a reload.
    }
    set({ open, jobId: open ? (jobId ?? null) : null });
  },
}));
