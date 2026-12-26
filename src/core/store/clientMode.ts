import { create } from 'zustand';

const KEY = 'quoting-client-mode';

function remembered(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

interface ClientModeState {
  /** The full-screen client presentation. Survives a reload, so refreshing in front of a client shows no costs. */
  open: boolean;
  setOpen: (open: boolean) => void;
}

export const useClientModeStore = create<ClientModeState>()((set) => ({
  open: remembered(),
  setOpen: (open) => {
    try {
      if (open) sessionStorage.setItem(KEY, '1');
      else sessionStorage.removeItem(KEY);
    } catch {
      // Storage can be blocked; the mode still works until a reload.
    }
    set({ open });
  },
}));
