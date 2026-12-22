import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import SearchBox from '../components/SearchBox';

const Where = () => { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; };
const app = (start = '/') => render(
  <MemoryRouter initialEntries={[start]}>
    <SearchBox />
    <Routes><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter>,
);

describe('top-bar search', () => {
  it('stays on the page when opened, then sends the typed text to the results route', async () => {
    app();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Open search' }));
    expect(screen.getByTestId('where').textContent).toBe('/');
    await user.keyboard('ni');
    expect(screen.getByTestId('where').textContent).toBe('/search?q=ni');
    expect((screen.getByLabelText('Search videos') as HTMLInputElement).value).toBe('ni');
  });
  it('Escape closes it and goes back', async () => {
    app();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Open search' }));
    await user.keyboard('a');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open search' })).toBeTruthy();
  });
  it('opens already filled when loaded from a search link', () => {
    app('/search?q=maz');
    expect((screen.getByLabelText('Search videos') as HTMLInputElement).value).toBe('maz');
  });
});
