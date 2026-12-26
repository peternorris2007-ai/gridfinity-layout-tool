import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { createTestLayout, resetAllStores } from '@/test/testUtils';
import { useLibraryStore } from '@/core/store/library';

const { restoreEmbeddedDesigns } = vi.hoisted(() => ({ restoreEmbeddedDesigns: vi.fn() }));
const LINK_JSON = '{"linkedDesigns":[]}';

// The importer reads the URL once at module load, so the link must be in place
// before the module is imported.
vi.mock('@/core/storage', () => ({
  getSharedLayoutFromURL: vi.fn(() => ({
    layout: createTestLayout({ name: 'Linked' }),
    errors: [],
    json: LINK_JSON,
  })),
  getPlanLinkFromURL: vi.fn(() => null),
  clearSharedLayoutFromURL: vi.fn(),
  getCloudShareIdFromURL: vi.fn(() => null),
  clearCloudShareFromURL: vi.fn(),
  restoreSharedDesigns: vi.fn(),
  restoreEmbeddedDesigns,
  PLAN_LINK_NEEDS_UPDATE: 'needs update',
}));

vi.mock('@/i18n', () => ({ useTranslation: () => (key: string) => key }));

describe('SharedLayoutImporter with a link that carries bin designs', () => {
  beforeEach(() => {
    resetAllStores();
    useLibraryStore.setState({ isLoaded: true });
    vi.resetModules();
  });

  it.each([
    [
      'the restored layout',
      () => Promise.resolve({ layout: createTestLayout({ name: 'Restored' }) }),
      'Restored',
    ],
    ['the plain layout when restoring fails', () => Promise.reject(new Error('no db')), 'Linked'],
  ])('opens %s', async (_name, restore, expected) => {
    restoreEmbeddedDesigns.mockImplementation(restore);
    const { SharedLayoutImporter } = await import('./SharedLayoutImporter');
    const { useSharedPreviewStore: store } = await import('@/core/store/sharedPreview');
    render(<SharedLayoutImporter />);
    await waitFor(() => expect(store.getState().sharedPreview).not.toBeNull());
    expect(store.getState().sharedPreview?.originalName).toBe(expected);
    expect(restoreEmbeddedDesigns).toHaveBeenCalledWith(LINK_JSON, expect.anything());
  });
});
