import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useJobsStore } from '@/core/store/jobs';
import { useViewStore } from '@/core/store/view';
import { PrivateAppBar } from './PrivateAppBar';

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('PrivateAppBar', () => {
  beforeEach(() => {
    useJobsStore.setState({ open: false, photoAsked: false });
    useViewStore.setState({ quoteOpen: false });
  });

  it('leads to the photo page, the jobs and the quote', () => {
    render(<PrivateAppBar withQuote />);
    press('Photo');
    expect(useJobsStore.getState().photoAsked).toBe(true);
    press('Jobs');
    expect(useJobsStore.getState().open).toBe(true);
    press('Quote');
    expect(useViewStore.getState().quoteOpen).toBe(true);
  });

  it('leaves the quote out where no layout is open', () => {
    render(<PrivateAppBar />);
    expect(screen.queryByRole('button', { name: 'Quote' })).toBeNull();
  });
});
