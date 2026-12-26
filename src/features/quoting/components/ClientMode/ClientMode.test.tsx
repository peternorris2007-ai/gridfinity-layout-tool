import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createDefaultLayout } from '@/core/constants';
import { useClientModeStore } from '@/core/store/clientMode';
import { useLayoutStore } from '@/core/store/layout';
import type { Bin } from '@/core/types';
import { useQuotingStore } from '../../store/quotingStore';
import { workspace } from '../../workspace/workspace';
import { ClientMode } from './ClientMode';

const initialQuoting = useQuotingStore.getState();

beforeEach(() => {
  localStorage.clear();
  useQuotingStore.setState(
    { ...initialQuoting, business: { ...initialQuoting.business, name: 'Example Interiors' } },
    true
  );
  useClientModeStore.getState().setOpen(true);
  const base = createDefaultLayout();
  const bin = {
    id: 'b1',
    layerId: base.layers[0]?.id,
    x: 0,
    y: 0,
    width: 2,
    depth: 2,
    height: 6,
    category: base.categories[0]?.id,
    label: 'Spices',
    notes: '',
  } as Bin;
  useLayoutStore.setState({ layout: { ...base, name: 'Pantry (imported)', bins: [bin] } });
});

describe('ClientMode', () => {
  it('shows the drawer without a price, costs or tool names', async () => {
    render(<ClientMode />);
    expect(screen.getByRole('heading', { name: 'Pantry' })).toBeInTheDocument();
    const shown = document.body.textContent;
    expect(shown).toContain('Example Interiors');
    expect(shown).not.toMatch(/gridfinity|petg|imported|profit|margin|R\d/i);
    expect(document.title).toBe('Example Interiors');

    await userEvent.click(screen.getByRole('button', { name: 'Show price' }));
    expect(document.body.textContent).toMatch(/Your priceR[\d,]+\.\d\d/);
    await userEvent.click(screen.getByRole('button', { name: 'Hide price' }));
    expect(document.body.textContent).not.toMatch(/R\d/);
  });

  it('waits for the jobs after a reload, then closes if the job is gone', () => {
    workspace.store.setState({ docs: {}, loaded: false });
    useClientModeStore.getState().setOpen(true, 'job-gone');
    render(<ClientMode />);
    expect(useClientModeStore.getState().open).toBe(true);
    act(() => workspace.store.setState({ loaded: true }));
    expect(useClientModeStore.getState().open).toBe(false);
  });

  it('closes itself when the drawer is empty', () => {
    useLayoutStore.setState({ layout: createDefaultLayout() });
    render(<ClientMode />);
    expect(useClientModeStore.getState().open).toBe(false);
  });
});
