import { useJobsStore } from '@/core/store/jobs';
import { useViewStore } from '@/core/store/view';
import { Button } from '@/design-system';
import { useTranslation } from '@/i18n';

/** English only, like the rest of this fork's own wording. */
const TEXT = { photo: 'Photo', jobs: 'Jobs' } as const;

/**
 * Title bar of the private app on phones and small tablets: its name and the way
 * to its other screens.
 */
export function PrivateAppBar({ withQuote = false }: { withQuote?: boolean }) {
  const t = useTranslation();
  const links = [
    {
      label: TEXT.photo,
      onClick: () => useJobsStore.getState().askPhoto(true),
    },
    { label: TEXT.jobs, onClick: () => useJobsStore.getState().setOpen(true) },
    ...(withQuote
      ? [{ label: t('header.quote'), onClick: () => useViewStore.getState().setQuoteOpen(true) }]
      : []),
  ];
  return (
    <div className="private-app-bar flex items-center justify-between pl-3 pr-1 bg-surface border-b border-stroke-subtle">
      <span className="private-app-name text-content">
        {t('toolSwitcher.gridfinityLayoutTool')}
      </span>
      <nav className="flex items-center">
        {links.map(({ label, onClick }) => (
          <Button
            key={label}
            variant="ghost"
            onClick={onClick}
            className="h-11 px-2.5 text-accent-hover"
          >
            {label}
          </Button>
        ))}
      </nav>
    </div>
  );
}
