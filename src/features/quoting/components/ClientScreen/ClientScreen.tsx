import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, SegmentedControl } from '@/design-system';
import type { Layout } from '@/core/types';
import type { DesignEstimates } from '@/shared/hooks/useLinkedDesignEstimates';
import { clientSafe, formatMoney } from '../../engine/formatQuote';
import type { PriceChannel } from '../../engine/rates';
import { useQuotingStore } from '../../store/quotingStore';
import { QUOTING_TEXT } from '../../text';
import { clientContents, clientProjectName } from '../../utils/clientContents';
import { drawerPlanSvg } from '../../utils/clientQuoteDocument';
import { buildClientScene, drawerSizeMm } from '../../utils/clientScene';
import { DrawerModel } from '../DrawerModel';
import '../../styles/client.css';

const text = QUOTING_TEXT.client;

type ClientView = 'model' | 'plan';

export interface ClientDrawer {
  readonly id: string;
  readonly name: string;
  readonly layout: Layout;
  readonly designs: DesignEstimates;
}

interface ClientScreenProps {
  /** At least one. */
  readonly drawers: readonly [ClientDrawer, ...ClientDrawer[]];
  /** For all drawers together. */
  readonly total: number;
  readonly channel: PriceChannel;
  readonly delivery: boolean;
  /** Custom bin designs are still being read. */
  readonly loading?: boolean;
  readonly onClose: () => void;
}

/** What a client sees: their drawer, and the price only once it is asked for. No costs, rates or tool names. */
export function ClientScreen({
  drawers,
  total,
  channel,
  delivery,
  loading = false,
  onClose,
}: ClientScreenProps) {
  const business = useQuotingStore((s) => s.business);
  const rates = useQuotingStore((s) => s.rates);
  const [drawerId, setDrawerId] = useState(drawers[0].id);
  const { layout, designs, name } = drawers.find((d) => d.id === drawerId) ?? drawers[0];
  const [view, setView] = useState<ClientView>('model');
  const [priceShown, setPriceShown] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);

  const businessName = clientSafe(business.name.trim());
  const project = clientProjectName(name) || text.label;
  const heading = businessName || project;
  const scene = useMemo(
    () => (loading ? null : buildClientScene(layout, designs, project)),
    [layout, designs, project, loading]
  );
  const contents = useMemo(() => clientContents(layout, text.storage), [layout]);
  const plan = useMemo(() => drawerPlanSvg(layout, { numbers: false }), [layout]);
  const size = drawerSizeMm(layout);

  // The tab and the app switcher show this too.
  useEffect(() => {
    const before = document.title;
    document.title = heading;
    return () => {
      document.title = before;
    };
  }, [heading]);

  return (
    <Dialog.Root
      open
      onClose={onClose}
      closeOnOverlayClick={false}
      fullScreen="always"
      initialFocus={mainRef}
      aria-label={project}
      className="client-mode"
    >
      <header className="client-mode-top">
        <p className="client-mode-brand">{businessName}</p>
        <Button variant="ghost" size="sm" className="client-mode-quiet" onClick={onClose}>
          {text.close}
        </Button>
      </header>
      <div className="client-mode-main" ref={mainRef} tabIndex={-1}>
        <section className="client-mode-stage">
          <SegmentedControl<ClientView>
            aria-label={text.view}
            value={view}
            onChange={setView}
            options={[
              { value: 'model', label: text.model },
              { value: 'plan', label: text.plan },
            ]}
            className="client-mode-switch"
          />
          {view === 'model' ? (
            <>
              <DrawerModel scene={scene} title={project} onEscape={onClose} />
              <p className="client-mode-hint">{text.modelHint}</p>
            </>
          ) : (
            // Built from the layout, with every label escaped.
            <div className="client-mode-plan" dangerouslySetInnerHTML={{ __html: plan }} />
          )}
        </section>
        <aside className="client-mode-side">
          {drawers.length > 1 && (
            <nav className="client-mode-drawers" aria-label={text.drawers}>
              {drawers.map((d) => (
                <Button
                  key={d.id}
                  variant="ghost"
                  size="sm"
                  aria-pressed={d.id === drawerId}
                  onClick={() => setDrawerId(d.id)}
                >
                  {clientProjectName(d.name) || text.label}
                </Button>
              ))}
            </nav>
          )}
          <h1>{project}</h1>
          <p className="client-mode-soft">{text.size(size.width, size.depth, size.height)}</p>
          <h2>{text.contents}</h2>
          <ul>
            {contents.map(({ name, count }) => (
              <li key={name}>
                <span>{name}</span>
                {count > 1 && <span className="client-mode-soft">{count}</span>}
              </li>
            ))}
          </ul>
          <div className="client-mode-price" aria-live="polite">
            {priceShown && (
              <>
                <h2>{channel === 'trade' ? text.tradePrice : text.price}</h2>
                <p className="client-mode-total">{formatMoney(total, rates.currencySymbol)}</p>
                <p className="client-mode-soft">{text.includes(delivery, rates.vatEnabled)}</p>
              </>
            )}
            <Button
              variant="secondary"
              className="client-mode-button"
              disabled={loading}
              onClick={() => setPriceShown((shown) => !shown)}
            >
              {priceShown ? text.hidePrice : text.showPrice}
            </Button>
          </div>
        </aside>
      </div>
    </Dialog.Root>
  );
}
