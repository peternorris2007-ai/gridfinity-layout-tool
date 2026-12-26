import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useJobsStore } from '@/core/store/jobs';
import { syncOpenDrawer } from '../../jobs/drawerSync';
import { workspace } from '../../workspace/workspace';
import { QuotingRoot } from './QuotingRoot';

vi.mock('../../jobs/drawerSync', () => ({ syncOpenDrawer: vi.fn(() => Promise.resolve()) }));
vi.mock('../JobsDialog', () => ({ JobsDialog: () => <p>jobs</p> }));

afterEach(() => act(() => useJobsStore.getState().setOpen(false)));

describe('QuotingRoot', () => {
  it('shows nothing until asked, then the jobs', async () => {
    const { container } = render(<QuotingRoot />);
    expect(container).toBeEmptyDOMElement();
    act(() => useJobsStore.getState().setOpen(true));
    expect(await screen.findByText('jobs')).toBeInTheDocument();
  });

  it('looks at the open drawer once the jobs are read', async () => {
    render(<QuotingRoot />);
    act(() => workspace.store.setState({ loaded: true }));
    await vi.waitFor(() => expect(syncOpenDrawer).toHaveBeenCalled(), { timeout: 3000 });
  });
});
