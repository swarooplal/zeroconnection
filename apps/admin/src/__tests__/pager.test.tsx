import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pager } from '../components/ui';

describe('pager', () => {
  it('shows the range and total, and moves between pages', async () => {
    const onPage = vi.fn();
    const onLimit = vi.fn();
    render(<Pager page={2} total={37} limit={10} onPage={onPage} onLimit={onLimit} />);
    expect(screen.getByText('Showing 11–20 of 37')).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPage).toHaveBeenCalledWith(3);
    await user.click(screen.getByRole('button', { name: '4' }));
    expect(onPage).toHaveBeenCalledWith(4);
    await user.selectOptions(screen.getByLabelText('Rows per page'), '50');
    expect(onLimit).toHaveBeenCalledWith(50);
  });
  it('disables Previous on the first page and Next on the last', () => {
    const { rerender } = render(<Pager page={1} total={5} limit={10} onPage={() => {}} onLimit={() => {}} />);
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<Pager page={1} total={0} limit={10} onPage={() => {}} onLimit={() => {}} />);
    expect(screen.getByText('No results')).toBeTruthy();
  });
});
