/** Rates and business details, the same on every device. */
import { DEFAULT_PRICING_RATES, sanitizeRates, type PricingRates } from '../engine/rates';
import {
  DEFAULT_BUSINESS_DETAILS,
  sanitizeBusiness,
  useQuotingStore,
  type BusinessDetails,
} from '../store/quotingStore';
import { mergeDocs, same } from '../workspace/merge';
import { workspace } from '../workspace/workspace';

const DOC_ID = 'settings';
const SEEN_KEY = 'quoting-settings-seen';
/** This device's own values from before it first followed the online ones. */
export const SETTINGS_BACKUP_KEY = 'quoting-settings-backup';

interface Settings {
  readonly rates: PricingRates;
  readonly business: BusinessDetails;
}

const DEFAULTS: Settings = { rates: DEFAULT_PRICING_RATES, business: DEFAULT_BUSINESS_DETAILS };

function readSettings(value: unknown): Settings | null {
  if (typeof value !== 'object' || value === null) return null;
  const { rates, business } = value as Record<string, unknown>;
  return { rates: sanitizeRates(rates), business: sanitizeBusiness(business) };
}

function readSeen(): Settings | null {
  try {
    return readSettings(JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

function remember(key: string, settings: Settings): void {
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    // The next run compares again.
  }
}

export async function syncSettings(): Promise<void> {
  const { docs, status } = workspace.store.getState();
  const { rates, business } = useQuotingStore.getState();
  const here: Settings = { rates, business };
  const online = readSettings(docs[DOC_ID]);
  const seen = readSeen();

  if (!online) {
    // Not before the server has answered, or this would compete with what is there.
    if (status !== 'synced' || same(here, DEFAULTS)) return;
    await workspace.save(DOC_ID, { kind: 'settings', ...here });
    remember(SEEN_KEY, here);
    return;
  }

  // On first contact the online values win.
  const next = seen
    ? (readSettings(mergeDocs(seen, here, online, (item) => item)) ?? online)
    : online;
  if (!seen && !same(here, DEFAULTS) && !same(here, online)) remember(SETTINGS_BACKUP_KEY, here);
  if (!same(next, here)) useQuotingStore.setState({ rates: next.rates, business: next.business });
  if (!same(next, online)) await workspace.save(DOC_ID, { kind: 'settings', ...next });
  if (!same(next, seen)) remember(SEEN_KEY, next);
}
