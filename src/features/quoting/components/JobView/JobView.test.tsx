import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useClientModeStore } from '@/core/store/clientMode';
import { useLayoutStore } from '@/core/store/layout';
import { layoutId } from '@/core/types';
import { createTestBin, createTestLayout, resetAllStores } from '@/test/testUtils';
import { useJobs } from '../../hooks/useJobs';
import { createJob } from '../../jobs/jobActions';
import { printDocument } from '../../utils/printDocument';
import { workspace } from '../../workspace/workspace';
import { JobView } from './JobView';

vi.mock('../../utils/printDocument', () => ({ printDocument: vi.fn() }));
vi.mock('@/shared/hooks/useLayoutSwitcher', () => ({
  useLayoutSwitcher: () => ({ switchLayout: vi.fn() }),
}));

const onBack = vi.fn();
const onClose = vi.fn();

function FirstJob() {
  const [job] = useJobs();
  return job ? <JobView job={job} onBack={onBack} onClose={onClose} /> : null;
}

beforeEach(async () => {
  resetAllStores();
  localStorage.clear();
  vi.clearAllMocks();
  await workspace.load();
  for (const id of Object.keys(workspace.store.getState().docs)) await workspace.save(id, null);
  useLayoutStore.setState({
    activeLayoutId: layoutId('l1'),
    layout: createTestLayout({ name: 'Pantry', bins: [createTestBin({ label: 'Spices' })] }),
  });
  await createJob('Example family');
});

describe('JobView', () => {
  it('adds the drawer in the editor, prices it and keeps the quote as given', async () => {
    render(<FirstJob />);
    expect(screen.queryByRole('button', { name: 'Show client' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add "Pantry"' }));
    expect(await screen.findByRole('button', { name: 'Open now' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Save and print quote' }));
    const [html] = vi.mocked(printDocument).mock.calls[0] ?? [];
    expect(html).toContain('Example family');
    expect(html).not.toMatch(/gridfinity|petg/i);

    await userEvent.type(screen.getByLabelText('Client'), '!');
    await userEvent.click(await screen.findByRole('button', { name: 'Print again' }));
    expect(vi.mocked(printDocument).mock.calls[1]?.[0]).toBe(html);
  });

  it('shows the whole job to the client', async () => {
    render(<FirstJob />);
    await userEvent.click(screen.getByRole('button', { name: 'Add "Pantry"' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Show client' }));
    expect(useClientModeStore.getState().open).toBe(true);
    expect(useClientModeStore.getState().jobId).toMatch(/^job-/);
    expect(onClose).toHaveBeenCalled();
    useClientModeStore.getState().setOpen(false);
  });

  it('asks before it deletes', async () => {
    render(<FirstJob />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete job' }));
    expect(Object.keys(workspace.store.getState().docs)).toHaveLength(1);
    const ask = screen.getByRole('dialog', { name: 'Delete this job?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Delete job' }));
    expect(onBack).toHaveBeenCalled();
    await vi.waitFor(() => expect(workspace.store.getState().docs).toEqual({}));
  });

  it('adds a second drawer of the same size, to be filled before the quote', async () => {
    render(<FirstJob />);
    await userEvent.click(screen.getByRole('button', { name: 'Add "Pantry"' }));
    await userEvent.click(await screen.findByRole('button', { name: 'One more this size' }));
    expect(await screen.findByText('Pantry 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Take its photo' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Save and print quote' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Same layout as "Pantry"' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save and print quote' })).toBeEnabled()
    );
  });
});
