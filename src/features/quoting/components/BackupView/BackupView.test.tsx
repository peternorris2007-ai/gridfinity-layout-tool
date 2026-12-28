import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BACKUP_FORMAT } from '../../backup/backupFile';
import type { DriveBackup } from '../../hooks/useDriveBackup';
import { workspace } from '../../workspace/workspace';
import { BackupView } from './BackupView';

const PHOTO = 'photo-11111111-2222-4333-8444-555555555555';
const drive = (status: Partial<DriveBackup['status']>, stale = false): DriveBackup => ({
  status: { on: false, last: null, photosLeft: 0, ...status },
  checking: false,
  stale,
  refresh: () => Promise.resolve(),
});
const show = (state: DriveBackup) => render(<BackupView drive={state} onBack={() => {}} />);

beforeEach(async () => {
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      url === '/api/backup/key'
        ? Response.json({ key: 'abc123' })
        : Response.json({ error: 'missing' }, { status: 404 })
    )
  );
  await workspace.load();
  for (const id of Object.keys(workspace.store.getState().docs)) await workspace.save(id, null);
  workspace.store.setState({ status: 'synced' });
});

describe('BackupView', () => {
  it('hands over a script with its own key', async () => {
    show(drive({}));
    expect(screen.getByText('Not set up yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Set up' }));
    const script = await screen.findByLabelText<HTMLTextAreaElement>('Script');
    expect(script.value).toContain("const KEY = 'abc123';");
    expect(script.value).toContain(`const SITE = '${location.origin}';`);
  });

  it('says when the last backup was, and warns when they have stopped', () => {
    const { rerender } = show(drive({ on: true, last: '2026-12-28T10:00:00Z' }));
    expect(screen.getByText(/Last backup: 28 December 2026/)).toBeInTheDocument();
    rerender(
      <BackupView
        drive={drive({ on: true, last: '2026-12-20T10:00:00Z' }, true)}
        onBack={() => {}}
      />
    );
    expect(screen.getByText(/Something stopped it/)).toBeInTheDocument();
  });

  it('shows what a backup would bring back, asks for its photo, then puts it back', async () => {
    const body = {
      kind: 'job',
      client: 'Example family',
      drawers: [{ id: 'd', name: 'Cutlery', layout: {}, plan: { photoId: PHOTO, state: '' } }],
    };
    const file = { format: BACKUP_FORMAT, version: 1, made: '2026-12-28T10:00:00Z' };
    const json = new File(
      [JSON.stringify({ ...file, docs: [{ id: 'job-1', body }] })],
      'Backup 2026-12-28 02-10.json'
    );
    show(drive({}));
    const input = screen.getByTestId('backup-files');
    await userEvent.upload(input, json);
    expect(await screen.findByText(/no longer here: 1 job, 0 quotes/)).toBeInTheDocument();
    expect(screen.getByText(/1 photo is not in the file/)).toBeInTheDocument();
    expect(workspace.store.getState().docs).toEqual({});

    await userEvent.upload(
      input,
      new File(['x'], `Example family, Cutlery (${PHOTO}).jpg`, { type: 'image/jpeg' })
    );
    await waitFor(() => expect(screen.queryByText(/not in the file/)).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Put back' }));
    await waitFor(() => expect(workspace.store.getState().docs['job-1']).toEqual(body));
    expect(await workspace.read(PHOTO)).toMatchObject({
      jpeg: expect.stringMatching(/^data:image\/jpeg;base64,/),
    });
  });
});
