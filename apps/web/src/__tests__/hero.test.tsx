import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import Hero from '../components/Hero';
import type { Card } from '../types';
import { MemoryRouter } from 'react-router-dom';

const card = (n: number, extra: Partial<Card> = {}): Card => ({ id: `id${n}`, type: 'video', title: `Film ${n}`, thumbnailUrl: null, durationSec: 3600, isPaid: false, pricePaise: null, locked: false, language: 'Tamil', description: `About film ${n}`, previewUrl: null, ...extra });

describe('hero slider', () => {
  it('shows the first item with its description and switches slides with the dots', async () => {
    render(<MemoryRouter><Hero items={[card(1), card(2), card(3)]} /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Film 1' })).toBeTruthy();
    expect(screen.getByText('About film 1')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Show Film 3' }));
    expect(screen.getByRole('heading', { name: 'Film 3' })).toBeTruthy();
  });
  it('offers Unlock instead of Play for a locked item and shows no video', () => {
    const { container } = render(<MemoryRouter><Hero items={[card(1, { locked: true, isPaid: true })]} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeTruthy();
    expect(container.querySelector('video')).toBeNull();
  });
});
