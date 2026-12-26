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
});
