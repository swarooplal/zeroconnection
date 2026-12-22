import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Photos from '../pages/Photos';
import { MemoryRouter } from 'react-router-dom';
import { mockApi } from './helpers';

const renderAt = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

const photo = (n: number, extra: Record<string, unknown> = {}) => ({ id: `p${n}`, caption: `Photo ${n}`, postedAs: 'Aarthi', isPaid: false, pricePaise: null, locked: false, imageUrl: `http://x/i${n}.png`, previewUrl: null, rank: null, likes: 0, comments: 0, liked: false, commentsEnabled: true, createdAt: new Date().toISOString(), ...extra });
const sections = [
  { key: 'top10', title: 'Top 10 photos', items: [photo(1, { rank: 1 }), photo(2, { rank: 2, locked: true, isPaid: true, pricePaise: 2900, imageUrl: null, previewUrl: 'http://x/prev2.jpg' })] },
  { key: 'hot', title: 'Hot', items: [photo(3)] },
];

beforeEach(() => { localStorage.clear(); });
afterEach(() => vi.unstubAllGlobals());

describe('photos page', () => {
  it('shows a ranked Top 10 row with big numbers, then the other rows', async () => {
    mockApi({ 'GET /v1/photos/home': { body: { sections } } });
    const { container } = renderAt(<Photos />);
    await screen.findByRole('region', { name: 'Top 10 photos' });
    expect([...container.querySelectorAll('.rankrow .num')].map((n) => n.textContent)).toEqual(['1', '2']);
    expect(screen.getByRole('region', { name: 'Hot' })).toBeTruthy();
  });
  it('a locked photo shows only the tiny preview and offers Unlock in the viewer', async () => {
    mockApi({ 'GET /v1/photos/home': { body: { sections } }, 'GET /v1/photos/p2/comments': { body: { items: [] } } });
    const { container } = renderAt(<Photos />);
    const locked = await screen.findByRole('button', { name: 'Photo 2 (locked)' });
    expect((locked.querySelector('img') as HTMLImageElement).src).toContain('prev2.jpg');
    await userEvent.setup().click(locked);
    expect(await screen.findByRole('button', { name: /Unlock/ })).toBeTruthy();
    expect(document.body.querySelector('.viewer .vstage > img')).toBeNull();
    expect(container).toBeTruthy();
  });
  it('switches to the grid view and loads all photos', async () => {
    mockApi({ 'GET /v1/photos/home': { body: { sections } }, 'GET /v1/photos?tab=latest&page=1': { body: { items: [photo(1), photo(3), photo(4)] } } });
    const { container } = renderAt(<Photos />);
    await screen.findByRole('region', { name: 'Hot' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Grid' }));
    await waitFor(() => expect(container.querySelectorAll('.pgrid .ptile').length).toBe(3));
  });
});
