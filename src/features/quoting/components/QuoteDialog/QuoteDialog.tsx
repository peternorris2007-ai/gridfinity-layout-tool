import { useMemo, useState } from 'react';
import { Button, CopyButton, Dialog, SegmentedControl, Switch, Tabs } from '@/design-system';
import { useLayoutStore } from '@/core/store/layout';
import { useSettingsStore } from '@/core/store/settings';
import { useViewStore } from '@/core/store/view';
import { useClientModeStore } from '@/core/store/clientMode';
import { useTranslation } from '@/i18n';
import { useQuote } from '../../hooks/useQuote';
import {
  clientQuoteMarkdown,
  formatMoney,
  internalBreakdownMarkdown,
} from '../../engine/formatQuote';
import type { PriceChannel } from '../../engine/rates';
import { useQuotingStore } from '../../store/quotingStore';
import { QUOTING_TEXT } from '../../text';
import { enterFullscreen } from '../../utils/fullscreen';
import { buildPriceList, priceListMarkdown } from '../../utils/priceList';
import { clientProjectName } from '../../utils/clientContents';
import { clientQuoteHtml, quoteReference } from '../../utils/clientQuoteDocument';
import { printDocument } from '../../utils/printDocument';
import { buildShoppingList, shoppingListMarkdown } from '../../utils/shoppingList';
import { ClientQuoteView } from '../ClientQuoteView';
import { InternalBreakdownView } from '../InternalBreakdownView';
import { PriceListView } from '../PriceListView';
import { RatesPanel } from '../RatesPanel';
import { ShoppingListView } from '../ShoppingListView';

type QuoteTab = 'client' | 'internal' | 'shopping' | 'priceList' | 'rates';

interface QuoteDialogProps {
  readonly open?: boolean;
  /** Defaults to closing through the view store. */
  readonly onClose?: () => void;
}

const closeQuote = () => useViewStore.getState().setQuoteOpen(false);

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function QuoteDialog({ open = true, onClose = closeQuote }: QuoteDialogProps) {
  const t = useTranslation();
  const [tab, setTab] = useState<QuoteTab>('client');
  const { layoutName, rates, delivery, channel, source, quote, alternateQuote, otherChannelQuote } =
    useQuote();
  const setDelivery = useQuotingStore((s) => s.setDelivery);
  const setChannel = useQuotingStore((s) => s.setChannel);
  const setSlicerFigures = useQuotingStore((s) => s.setSlicerFigures);
  const business = useQuotingStore((s) => s.business);
  const layout = useLayoutStore((s) => s.layout);
  const activeLayoutId = useLayoutStore((s) => s.activeLayoutId);
  const figuresOwner = { id: activeLayoutId, name: layoutName };
  const printSettings = useSettingsStore((s) => s.settings.printSettings);
  const priceList = useMemo(
    () =>
      buildPriceList(
        {
          gridUnitMm: layout.gridUnitMm,
          gridUnitMmY: layout.gridUnitMmY ?? layout.gridUnitMm,
          heightUnitMm: layout.heightUnitMm,
        },
        printSettings,
        rates
      ),
    [layout.gridUnitMm, layout.gridUnitMmY, layout.heightUnitMm, printSettings, rates]
  );
  const shoppingList = useMemo(
    () => buildShoppingList(layout, source, quote, rates),
    [layout, source, quote, rates]
  );
  const date = today();
  const meta = { layoutName, date, channel };
  const empty = quote.items.length === 0;
  const emptyNote = <p className="text-sm text-content-secondary">{t('quoting.empty')}</p>;

  const copyText = () => {
    if (tab === 'shopping')
      return shoppingListMarkdown(
        shoppingList,
        layoutName,
        date,
        (n) => formatMoney(n, rates.currencySymbol),
        t('quoting.shopping.baseplate')
      );
    if (tab === 'priceList')
      return priceListMarkdown(priceList, rates.currencySymbol, date, formatMoney);
    return tab === 'client'
      ? clientQuoteMarkdown(quote, rates, {
          ...meta,
          layoutName: clientProjectName(layoutName),
        })
      : internalBreakdownMarkdown(quote, rates, meta);
  };
  const canCopy = tab === 'priceList' || (!empty && tab !== 'rates');

  const savePdf = () => {
    const ref = quoteReference(layoutName, date);
    const project = clientProjectName(layoutName);
    const { items, baseplate } = quote;
    printDocument(
      clientQuoteHtml({
        quote,
        rates,
        drawers: [{ name: layoutName, layout, items, baseplate }],
        ref,
        project,
        business,
        date,
        channel,
      }),
      `Quote ${ref} - ${project}`
    );
  };

  const showClient = () => {
    enterFullscreen();
    useClientModeStore.getState().setOpen(true);
    onClose();
  };

  return (
    <Dialog.Root open={open} onClose={onClose} size="5xl" height="fixed" fullScreen="mobile">
      <Dialog.Header title={t('quoting.title')} bordered closeAriaLabel={t('common.close')} />
      <Dialog.Body>
        <Tabs.Root>
          <Tabs.List<QuoteTab>
            tabs={[
              { id: 'client', label: t('quoting.tabs.client') },
              { id: 'internal', label: t('quoting.tabs.internal') },
              { id: 'shopping', label: t('quoting.tabs.shopping') },
              { id: 'priceList', label: t('quoting.tabs.priceList') },
              { id: 'rates', label: t('quoting.tabs.rates') },
            ]}
            activeTab={tab}
            onChange={setTab}
            aria-label={t('quoting.tabs.label')}
          />
          <Tabs.Panel tabId="client" activeTab={tab} className="pt-[var(--space-lg)]">
            {empty ? (
              emptyNote
            ) : (
              <ClientQuoteView
                quote={quote}
                rates={rates}
                layoutName={layoutName}
                date={date}
                channel={channel}
              />
            )}
          </Tabs.Panel>
          <Tabs.Panel tabId="internal" activeTab={tab} className="pt-[var(--space-lg)]">
            {empty ? (
              emptyNote
            ) : (
              <InternalBreakdownView
                quote={quote}
                alternateQuote={alternateQuote}
                otherChannelQuote={otherChannelQuote}
                channel={channel}
                rates={rates}
                source={source}
                onSlicerFigures={(rowKey, figures) => {
                  const stored = source.rows.find((r) => r.key === rowKey)?.slicerKey;
                  if (stored && stored !== rowKey) setSlicerFigures(figuresOwner, stored, null);
                  setSlicerFigures(figuresOwner, rowKey, figures);
                }}
              />
            )}
          </Tabs.Panel>
          <Tabs.Panel tabId="shopping" activeTab={tab} className="pt-[var(--space-lg)]">
            {empty ? (
              emptyNote
            ) : (
              <ShoppingListView list={shoppingList} symbol={rates.currencySymbol} />
            )}
          </Tabs.Panel>
          <Tabs.Panel tabId="priceList" activeTab={tab} className="pt-[var(--space-lg)]">
            <PriceListView list={priceList} symbol={rates.currencySymbol} />
          </Tabs.Panel>
          <Tabs.Panel tabId="rates" activeTab={tab} className="pt-[var(--space-lg)]">
            <RatesPanel />
          </Tabs.Panel>
        </Tabs.Root>
      </Dialog.Body>
      <Dialog.Footer bordered>
        <div className="flex w-full flex-wrap items-center justify-between gap-[var(--space-md)]">
          <div className="flex items-center gap-[var(--space-lg)]">
            <SegmentedControl<PriceChannel>
              aria-label={t('quoting.channel')}
              size="sm"
              value={channel}
              onChange={setChannel}
              options={[
                { value: 'direct', label: t('quoting.channelDirect') },
                { value: 'trade', label: t('quoting.channelTrade') },
              ]}
            />
            <Switch
              size="sm"
              label={t('quoting.delivery')}
              checked={delivery}
              onChange={setDelivery}
            />
          </div>
          <div className="flex items-center gap-[var(--space-sm)]">
            {canCopy && (
              <CopyButton
                value={copyText}
                aria-label={t('quoting.copy')}
                label={t('quoting.copy')}
                copiedLabel={t('quoting.copied')}
              />
            )}
            {!empty && (
              <Button variant="secondary" size="sm" onClick={showClient}>
                {QUOTING_TEXT.client.show}
              </Button>
            )}
            {tab === 'client' && !empty && (
              <Button variant="primary" size="sm" onClick={savePdf}>
                {t('quoting.savePdf')}
              </Button>
            )}
          </div>
        </div>
      </Dialog.Footer>
    </Dialog.Root>
  );
}
