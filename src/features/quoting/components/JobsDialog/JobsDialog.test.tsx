import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useJobsStore } from '@/core/store/jobs';
import { workspace } from '../../workspace/workspace';
import { JobsDialog } from './JobsDialog';

vi.mock('../JobView', () => ({
  JobView: ({ job, onBack }: { job: { client: string }; onBack: () => void }) => (
    <button onClick={onBack}>{`viewing ${job.client}`}</button>
  ),
}));

beforeEach(async () => {
  await workspace.load();
  workspace.store.setState({ docs: {}, status: 'synced' });
});

describe('JobsDialog', () => {
  it('starts a job, opens it and lists it afterwards', async () => {
    render(<JobsDialog />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved online');
    await userEvent.type(screen.getByLabelText('Client'), 'Example family');
    await userEvent.click(screen.getByRole('button', { name: 'New job' }));
    await userEvent.click(await screen.findByRole('button', { name: 'viewing Example family' }));
    expect(screen.getByRole('button', { name: /Example family.*0 drawers/ })).toBeInTheDocument();
  });

  it('says so when jobs are kept in this browser only', () => {
    workspace.store.setState({ status: 'none' });
    render(<JobsDialog />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved in this browser only');
  });

  it('closes', async () => {
    useJobsStore.getState().setOpen(true);
    render(<JobsDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(useJobsStore.getState().open).toBe(false);
  });
});
