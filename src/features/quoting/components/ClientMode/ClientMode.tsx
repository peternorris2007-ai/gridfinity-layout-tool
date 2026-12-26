import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, SegmentedControl } from '@/design-system';
import { useClientModeStore } from '@/core/store/clientMode';
import { useLayoutStore } from '@/core/store/layout';
import { useQuote } from '../../hooks/useQuote';
import { clientSafe, formatMoney } from '../../engine/formatQuote';
import { useQuotingStore } from '../../store/quotingStore';
import { QUOTING_TEXT } from '../../text';
import { clientContents, clientProjectName } from '../../utils/clientContents';
import { drawerPlanSvg } from '../../utils/clientQuoteDocument';
import { buildClientScene, drawerSizeMm } from '../../utils/clientScene';
import { leaveFullscreen } from '../../utils/fullscreen';
import { DrawerModel } from '../DrawerModel';
import '../../styles/client.css';

const text = QUOTING_TEXT.client;

type ClientView = 'model' | 'plan';

function close(): void {
  leaveFullscreen();
  useClientModeStore.getState().setOpen(false);
}

/** What a client sees: their drawer, and the price only once it is asked for. No costs, rates or tool names. */
export function ClientMode() {
  const layout = useLayoutStore((s) => s.layout);
  const business = useQuotingStore((s) => s.business);
  const { quote, rates, channel, delivery, designs, loading } = useQuote();
  const [view, setView] = useState<ClientView>('model');
  const [priceShown, setPriceShown] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);

  const businessName = clientSafe(business.name.trim());
  const project = clientProjectName(layout.name) || text.label;
  const heading = businessName || project;
  const scene = useMemo(
    () => (loading ? null : buildClientScene(layout, designs, project)),
    [layout, designs, project, loading]
  );
  const contents = useMemo(() => clientContents(layout, text.storage), [layout]);
  const plan = useMemo(() => drawerPlanSvg(layout, { numbers: false }), [layout]);
  const size = drawerSizeMm(layout);

  // A drawer opened from a link and never saved is gone after a reload, and an
  // empty one is nothing to show a client.
  const empty = contents.length === 0;
  useEffect(() => {
    if (empty) close();
  }, [empty]);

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
      onClose={close}
      closeOnOverlayClick={false}
      fullScreen="always"
      initialFocus={mainRef}
      aria-label={project}
      className="client-mode"
    >
      <header className="client-mode-top">
        <p className="client-mode-brand">{businessName}</p>
        <Button variant="ghost" size="sm" className="client-mode-quiet" onClick={close}>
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
              <DrawerModel scene={scene} title={project} onEscape={close} />
              <p className="client-mode-hint">{text.modelHint}</p>
            </>
          ) : (
            // Built from the layout, with every label escaped.
            <div className="client-mode-plan" dangerouslySetInnerHTML={{ __html: plan }} />
          )}
        </section>
        <aside className="client-mode-side">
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
                <p className="client-mode-total">
                  {formatMoney(quote.total, rates.currencySymbol)}
                </p>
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
