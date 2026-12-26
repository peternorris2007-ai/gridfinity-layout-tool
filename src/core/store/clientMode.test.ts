// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  sessionStorage.clear();
  vi.resetModules();
});

describe('useClientModeStore', () => {
  it('stays open after a reload and closed once closed', async () => {
    const first = await import('./clientMode');
    expect(first.useClientModeStore.getState().open).toBe(false);
    first.useClientModeStore.getState().setOpen(true);

    vi.resetModules();
    const reloaded = await import('./clientMode');
    expect(reloaded.useClientModeStore.getState().open).toBe(true);
    reloaded.useClientModeStore.getState().setOpen(false);

    vi.resetModules();
    const again = await import('./clientMode');
    expect(again.useClientModeStore.getState().open).toBe(false);
  });

  it('remembers which job it was showing', async () => {
    const first = await import('./clientMode');
    first.useClientModeStore.getState().setOpen(true, 'job-1');

    vi.resetModules();
    const reloaded = await import('./clientMode');
    expect(reloaded.useClientModeStore.getState()).toMatchObject({ open: true, jobId: 'job-1' });
    reloaded.useClientModeStore.getState().setOpen(true);
    expect(reloaded.useClientModeStore.getState().jobId).toBeNull();
  });
});
