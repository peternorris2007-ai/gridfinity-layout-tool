import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLayoutStore } from '@/core/store/layout';
import { useSettingsStore } from '@/core/store/settings';
import {
  useLinkedDesignEstimates,
  type DesignEstimates,
} from '@/shared/hooks/useLinkedDesignEstimates';
import { buildQuote, type Quote } from '../engine/pricing';
import type { PriceChannel, PricingRates } from '../engine/rates';
import { slicerFiguresFor, useQuotingStore } from '../store/quotingStore';
import { buildQuoteInput, type QuoteInputResult } from '../utils/quoteInput';

export interface UseQuoteReturn {
  readonly layoutName: string;
  readonly rates: PricingRates;
  readonly delivery: boolean;
  readonly channel: PriceChannel;
  readonly source: QuoteInputResult;
  readonly quote: Quote;
  /** The same order quoted the other way round on delivery, for comparison. */
  readonly alternateQuote: Quote;
  /** The same order priced for the other channel (trade vs direct). */
  readonly otherChannelQuote: Quote;
  readonly designs: DesignEstimates;
  /** Custom bin designs are still being read, so prices may change. */
  readonly loading: boolean;
}

export function useQuote(): UseQuoteReturn {
  const layout = useLayoutStore((s) => s.layout);
  const layoutId = useLayoutStore((s) => s.activeLayoutId);
  const printSettings = useSettingsStore((s) => s.settings.printSettings);
  const { rates, delivery, channel, overrides } = useQuotingStore(
    useShallow((s) => ({
      rates: s.rates,
      delivery: s.delivery,
      channel: s.channel,
      overrides: slicerFiguresFor(s.slicerOverrides, { id: layoutId, name: layout.name }),
    }))
  );

  const { estimates, loading } = useLinkedDesignEstimates(
    layout.bins,
    printSettings,
    layout.lowProfileBase === true
  );

  return useMemo(() => {
    const source = buildQuoteInput(layout, printSettings, rates, overrides, delivery, estimates);
    const input = { ...source.input, channel };
    return {
      layoutName: layout.name,
      rates,
      delivery,
      channel,
      source,
      quote: buildQuote(input, rates),
      alternateQuote: buildQuote({ ...input, delivery: !delivery }, rates),
      otherChannelQuote: buildQuote(
        { ...input, channel: channel === 'trade' ? 'direct' : 'trade' },
        rates
      ),
      designs: estimates,
      loading,
    };
  }, [layout, printSettings, rates, overrides, delivery, channel, estimates, loading]);
}
