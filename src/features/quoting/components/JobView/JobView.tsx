import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  SegmentedControl,
  Switch,
  Textarea,
} from '@/design-system';
import { useClientModeStore } from '@/core/store/clientMode';
import { useJobsStore } from '@/core/store/jobs';
import { useLayoutStore } from '@/core/store/layout';
import { useToastStore } from '@/core/store/toast';
import { useTranslation } from '@/i18n';
import { useLayoutActivation } from '@/shared/hooks/useLayoutActivation';
import { formatMoney } from '../../engine/formatQuote';
import type { PriceChannel } from '../../engine/rates';
import { useJobQuote, useSentQuotes } from '../../hooks/useJobs';
import { useOpenDrawer } from '../../hooks/useOpenDrawer';
import { addOpenDrawer } from '../../jobs/drawerSync';
import { isToFill, nextQuoteReference, type Job, type JobDrawer } from '../../jobs/job';
import { deleteJob, keepQuote, removeDrawer, updateJob } from '../../jobs/jobActions';
import type { JobQuoteDrawer } from '../../jobs/jobQuote';
import { readLinks } from '../../jobs/links';
import { changedSincePlan } from '../../jobs/photoPlan';
import { layoutOf } from '../../jobs/drawerLayout';
import { addSameSize, copyLayout, layoutToCopy } from '../../jobs/sameSize';
import { useQuotingStore } from '../../store/quotingStore';
import { QUOTING_TEXT } from '../../text';
import { clientContents, clientProjectName } from '../../utils/clientContents';
import { clientQuoteHtml, drawerPlanSvg, quoteReference } from '../../utils/clientQuoteDocument';
import { drawerSizeMm } from '../../utils/clientScene';
import { enterFullscreen } from '../../utils/fullscreen';
import { printDocument } from '../../utils/printDocument';
import { today } from '../../utils/today';
import '../../styles/jobs.css';

const text = QUOTING_TEXT.jobs;

interface JobViewProps {
  readonly job: Job;
  readonly onBack: () => void;
  readonly onClose: () => void;
}

const fail = (message: string): void => {
  useToastStore.getState().addToast(message, 'error');
};

interface DrawerRowProps {
  readonly drawer: JobDrawer;
  /** Missing when the drawer could not be read. */
  readonly priced: JobQuoteDrawer | undefined;
  readonly money: (n: number) => string;
  readonly isOpen: boolean;
  readonly onOpen: () => void;
  readonly onRemove: () => void;
  readonly onPhoto: () => void;
  readonly onAnother: () => void;
  /** Name of the drawer whose layout an empty one can take over. */
  readonly copyFrom: string | undefined;
  readonly onCopy: () => void;
}

function DrawerRow({
  drawer,
  priced,
  money,
  isOpen,
  onOpen,
  onRemove,
  onPhoto,
  onAnother,
  copyFrom,
  onCopy,
}: DrawerRowProps) {
  const toFill = isToFill(drawer);
  const layout = priced?.layout ?? (toFill ? layoutOf(drawer) : null);
  const plan = useMemo(() => (layout ? drawerPlanSvg(layout, { numbers: false }) : ''), [layout]);
  const size = layout && drawerSizeMm(layout);
  return (
    <li>
      <Card padding="md" className="flex flex-wrap items-center gap-[var(--space-lg)]">
        {/* Built from the layout, with every label escaped. */}
        <div className="job-plan" aria-hidden="true" dangerouslySetInnerHTML={{ __html: plan }} />
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate font-medium text-content">{drawer.name || text.untitled}</p>
          {size && (
            <p className="text-content-secondary">
              {text.size(size.width, size.depth, size.height)}
            </p>
          )}
          {priced && <p className="tabular-nums text-content">{money(priced.total)}</p>}
          {toFill && <p className="text-content-secondary">{text.toFill}</p>}
          {priced?.needsCheck && <p className="text-warning">{text.check}</p>}
        </div>
        <div className="flex flex-wrap gap-[var(--space-sm)]">
          {toFill && (
            <Button variant="primary" size="sm" onClick={onPhoto}>
              {text.takePhoto}
            </Button>
          )}
          {toFill && copyFrom !== undefined && (
            <Button variant="secondary" size="sm" onClick={onCopy}>
              {text.copyLayout(copyFrom)}
            </Button>
          )}
          <Button variant="secondary" size="sm" disabled={isOpen || !layout} onClick={onOpen}>
            {isOpen ? text.isOpen : text.open}
          </Button>
          {!toFill && drawer.plan && (
            <Button variant="secondary" size="sm" onClick={onPhoto}>
              {text.photo}
            </Button>
          )}
          {priced && (
            <Button variant="ghost" size="sm" onClick={onAnother}>
              {text.anotherSame}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onRemove}>
            {text.remove}
          </Button>
        </div>
      </Card>
    </li>
  );
}

function GivenQuotes({ jobId }: { readonly jobId: string }) {
  const quotes = useSentQuotes(jobId);
  if (quotes.length === 0) return <p className="text-content-secondary">{text.noQuotes}</p>;
  return (
    <ul className="flex flex-col gap-[var(--space-sm)]">
      {quotes.map((q) => (
        <li key={q.id} className="flex flex-wrap items-center gap-[var(--space-md)]">
          <span className="min-w-0 flex-1 text-content">{q.ref}</span>
          <span className="tabular-nums text-content">
            {formatMoney(q.total, q.currencySymbol)}
          </span>
          <Button variant="ghost" size="sm" onClick={() => printDocument(q.html, `Quote ${q.ref}`)}>
            {text.print}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function useDrawerInEditor() {
  const layout = useLayoutStore((s) => s.layout);
  const layoutId = useLayoutStore((s) => s.activeLayoutId);
  const link = layoutId === null ? undefined : readLinks()[layoutId];
  return {
    name: clientProjectName(layout.name) || text.untitled,
    empty: clientContents(layout, '-').length === 0,
    jobId: link?.jobId,
    drawerId: link?.drawerId,
  };
}

/** One client: details, drawers, the price of everything together and the quotes given. */
export function JobView({ job, onBack, onClose }: JobViewProps) {
  const t = useTranslation();
  const { quote, drawers, unreadable, toFill } = useJobQuote(job);
  const rates = useQuotingStore((s) => s.rates);
  const business = useQuotingStore((s) => s.business);
  const sent = useSentQuotes(job.id);
  const editor = useDrawerInEditor();
  const { activateLayout } = useLayoutActivation();
  const openDrawer = useOpenDrawer();
  const [removing, setRemoving] = useState<JobDrawer | null>(null);
  const [replacing, setReplacing] = useState<JobDrawer | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  const money = (n: number) => formatMoney(n, rates.currencySymbol);
  const change = (patch: Partial<Job>) => void updateJob(job.id, () => patch);
  const openIsHere = editor.jobId === job.id && job.drawers.some((d) => d.id === editor.drawerId);
  const canQuote = drawers.length > 0 && unreadable.length === 0 && toFill.length === 0;

  const run = async (work: () => Promise<boolean>, failure: string): Promise<boolean> => {
    setBusy(true);
    const ok = await work().catch(() => false);
    setBusy(false);
    if (!ok) fail(failure);
    return ok;
  };

  const add = () => run(() => addOpenDrawer(job.id, activateLayout), text.addFailed);

  const open = async (drawer: JobDrawer) => {
    setBusy(true);
    const ok = await openDrawer(job.id, drawer);
    setBusy(false);
    if (ok) onClose();
  };

  const plan = (drawerId: string | null) =>
    useJobsStore.getState().openPlanner({ jobId: job.id, drawerId });

  const showClient = () => {
    enterFullscreen();
    useClientModeStore.getState().setOpen(true, job.id);
    onClose();
  };

  const saveQuote = () => {
    const date = today();
    const ref = nextQuoteReference(
      quoteReference(job.id, date),
      sent.map((q) => q.ref)
    );
    const project = job.client || (drawers.length === 1 ? drawers[0]?.name : '') || '';
    const html = clientQuoteHtml({
      quote,
      rates,
      drawers,
      ref,
      project: clientProjectName(project),
      business,
      date,
      channel: job.channel,
    });
    printDocument(html, `Quote ${ref}`);
    const { currencySymbol } = rates;
    void keepQuote({ jobId: job.id, ref, date, total: quote.total, currencySymbol, html });
  };

  return (
    <div className="flex flex-col gap-[var(--space-xl)] text-sm">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {text.back}
        </Button>
      </div>

      <section className="grid gap-[var(--space-lg)] sm:grid-cols-2">
        <Field label={text.client} htmlFor="job-client">
          <Input
            id="job-client"
            wrapperClassName="w-full"
            value={job.client}
            maxLength={120}
            onChange={(e) => change({ client: e.target.value })}
          />
        </Field>
        <Field label={text.notes} htmlFor="job-notes">
          <Textarea
            id="job-notes"
            rows={3}
            value={job.notes}
            maxLength={4000}
            placeholder={text.notesHint}
            onChange={(e) => change({ notes: e.target.value })}
          />
        </Field>
      </section>

      <section className="flex flex-col gap-[var(--space-md)]">
        <h3 className="font-medium text-content">{text.drawers}</h3>
        {job.drawers.length === 0 && <p className="text-content-secondary">{text.noDrawers}</p>}
        <ul className="flex flex-col gap-[var(--space-sm)]">
          {job.drawers.map((drawer) => (
            <DrawerRow
              key={drawer.id}
              drawer={drawer}
              priced={drawers.find((d) => d.id === drawer.id)}
              money={money}
              isOpen={openIsHere && drawer.id === editor.drawerId}
              onOpen={() => void open(drawer)}
              onRemove={() => setRemoving(drawer)}
              onAnother={() => void addSameSize(job.id, drawer.id)}
              copyFrom={layoutToCopy(drawer, job.drawers)?.name}
              onCopy={() => void copyLayout(job.id, drawer.id)}
              onPhoto={() => (changedSincePlan(drawer) ? setReplacing(drawer) : plan(drawer.id))}
            />
          ))}
        </ul>
        {openIsHere && <p className="text-content-secondary">{text.openIsIn}</p>}
        {!openIsHere && editor.empty && (
          <p className="text-content-secondary">{text.nothingOpen}</p>
        )}
        <div className="flex flex-wrap gap-[var(--space-sm)]">
          <Button variant="secondary" size="sm" onClick={() => plan(null)}>
            {text.photograph}
          </Button>
          {!openIsHere && !editor.empty && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void add()}>
              {text.addOpen(editor.name)}
            </Button>
          )}
        </div>
        {toFill.length > 0 && <p className="text-content-secondary">{text.toFillNote(toFill)}</p>}
        {unreadable.length > 0 && <p className="text-warning">{text.unreadable(unreadable)}</p>}
      </section>

      {drawers.length > 0 && (
        <section className="flex flex-col gap-[var(--space-md)]">
          <div className="flex flex-wrap items-center gap-[var(--space-lg)]">
            <SegmentedControl<PriceChannel>
              aria-label={t('quoting.channel')}
              size="sm"
              value={job.channel}
              onChange={(channel) => change({ channel })}
              options={[
                { value: 'direct', label: t('quoting.channelDirect') },
                { value: 'trade', label: t('quoting.channelTrade') },
              ]}
            />
            <Switch
              size="sm"
              label={t('quoting.delivery')}
              checked={job.delivery}
              onChange={(delivery) => change({ delivery })}
            />
          </div>
          <div>
            <h3 className="font-medium text-content">{text.total}</h3>
            <p className="text-2xl tabular-nums text-content">{money(quote.total)}</p>
            <p className="text-content-secondary">
              {text.totalIncludes(job.delivery, rates.vatEnabled)}
            </p>
            <p className="text-content-secondary">{text.profit(money(quote.internal.profit))}</p>
          </div>
          <div className="flex flex-wrap gap-[var(--space-sm)]">
            <Button variant="secondary" onClick={showClient}>
              {text.showClient}
            </Button>
            <Button variant="primary" disabled={!canQuote} onClick={saveQuote}>
              {text.saveQuote}
            </Button>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-[var(--space-md)]">
        <h3 className="font-medium text-content">{text.quotes}</h3>
        <GivenQuotes jobId={job.id} />
      </section>

      <div>
        <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
          {text.delete}
        </Button>
      </div>

      <ConfirmDialog
        isOpen={removing !== null}
        title={text.removeTitle}
        message={text.removeMessage(removing?.name ?? '')}
        confirmText={text.remove}
        cancelText={text.cancel}
        destructive
        onConfirm={() => {
          if (removing) void removeDrawer(job.id, removing.id);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmDialog
        isOpen={replacing !== null}
        title={text.replaceTitle}
        message={text.replaceMessage(replacing?.name ?? '')}
        confirmText={text.replace}
        cancelText={text.cancel}
        onConfirm={() => {
          if (replacing) plan(replacing.id);
        }}
        onCancel={() => setReplacing(null)}
      />
      <ConfirmDialog
        isOpen={deleting}
        title={text.deleteTitle}
        message={text.deleteMessage(job.client)}
        confirmText={text.delete}
        cancelText={text.cancel}
        destructive
        onConfirm={() => {
          void deleteJob(job.id);
          onBack();
        }}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
