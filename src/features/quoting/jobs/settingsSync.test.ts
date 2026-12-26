// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRICING_RATES } from '../engine/rates';
import { DEFAULT_BUSINESS_DETAILS, useQuotingStore } from '../store/quotingStore';

const h = vi.hoisted(() => ({
  state: { docs: {} as Record<string, unknown>, status: 'synced' },
}));
vi.mock('../workspace/workspace', () => ({
  workspace: {
    store: { getState: () => h.state },
    save: (id: string, body: unknown) => {
      h.state.docs = { ...h.state.docs, [id]: body };
      return Promise.resolve();
    },
  },
}));

import { SETTINGS_BACKUP_KEY, syncSettings } from './settingsSync';

const initial = useQuotingStore.getState();
const online = (rates = {}, business = {}) => ({
  kind: 'settings',
  rates: { ...DEFAULT_PRICING_RATES, ...rates },
  business: { ...DEFAULT_BUSINESS_DETAILS, ...business },
});
const here = () => useQuotingStore.getState();

beforeEach(() => {
  localStorage.clear();
  useQuotingStore.setState(initial, true);
  h.state = { docs: {}, status: 'synced' };
});

describe('syncSettings', () => {
  it('does not send default values, or anything before the server answered', async () => {
    await syncSettings();
    here().setRate('binMarkup', 3);
    h.state.status = 'syncing';
    await syncSettings();
    expect(h.state.docs).toEqual({});
  });

  it('sends the values of the first device that has its own', async () => {
    here().setRate('binMarkup', 3);
    await syncSettings();
    expect(h.state.docs.settings).toEqual(online({ binMarkup: 3 }));
  });

  it('takes the online values on first contact and keeps a copy of its own', async () => {
    h.state.docs = { settings: online({ binMarkup: 3 }) };
    here().setBusiness({ name: 'Old' });
    await syncSettings();
    expect(here().rates.binMarkup).toBe(3);
    expect(here().business.name).toBe('');
    expect(localStorage.getItem(SETTINGS_BACKUP_KEY)).toContain('Old');
  });

  it('brings together changes made on two devices', async () => {
    h.state.docs = { settings: online() };
    await syncSettings();
    here().setRate('binMarkup', 3);
    h.state.docs = { settings: online({}, { name: 'New' }) };
    await syncSettings();
    expect(here().business.name).toBe('New');
    expect(h.state.docs.settings).toEqual(online({ binMarkup: 3 }, { name: 'New' }));
  });
});
