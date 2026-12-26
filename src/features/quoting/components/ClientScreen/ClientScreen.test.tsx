import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createTestBin, createTestLayout } from '@/test/testUtils';
import { ClientScreen, type ClientDrawer } from './ClientScreen';

const drawer = (name: string, label: string): ClientDrawer => ({
  id: name,
  name,
  layout: createTestLayout({ bins: [createTestBin({ label })] }),
  designs: new Map(),
});
const show = (drawers: [ClientDrawer, ...ClientDrawer[]], onClose = vi.fn()) => {
  render(
    <ClientScreen drawers={drawers} total={1234.5} channel="direct" delivery onClose={onClose} />
  );
  return onClose;
};

describe('ClientScreen', () => {
  it('goes from drawer to drawer, with one price for all of them', async () => {
    show([drawer('Cutlery', 'Forks'), drawer('Pantry', 'Spices')]);
    expect(screen.getByRole('heading', { name: 'Cutlery' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show price' }));
    await userEvent.click(screen.getByRole('button', { name: 'Pantry' }));
    expect(screen.getByRole('heading', { name: 'Pantry' })).toBeInTheDocument();
    expect(screen.getByText('Spices')).toBeInTheDocument();
    expect(screen.getByText('R1,234.50')).toBeInTheDocument();
  });

  it('has no drawer choice for one drawer, and closes', async () => {
    const onClose = show([drawer('Cutlery', 'Forks')]);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
