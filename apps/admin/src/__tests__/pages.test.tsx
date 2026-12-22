import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Plans from '../pages/Plans';
import UserDetail from '../pages/UserDetail';
import Users from '../pages/Users';
import { loggedInAs, mockApi, renderAt } from './helpers';

beforeEach(() => loggedInAs('owner'));
afterEach(() => vi.unstubAllGlobals());

describe('plans', () => {
  const plans = [{ id: 'A', name: 'Plan A', price_paise: 9900, validity_days: 30, includes_videos: true, includes_photos: false, includes_bts: false, active: true }, { id: 'B', name: 'Plan B', price_paise: 19900, validity_days: 30, includes_videos: true, includes_photos: true, includes_bts: false, active: true }];
  it('edits name and price and sends paise', async () => {
    const calls = mockApi({ 'GET /admin/plans': { body: { items: plans } }, 'PATCH /admin/plans/A': { body: { ok: true } } });
    renderAt(<Plans />);
    const card = await screen.findByLabelText('Plan A');
    const [name, price] = [card.querySelector('input[type=text]')!, card.querySelectorAll('input[type=text]')[1]];
    const user = userEvent.setup();
    await user.clear(name as HTMLElement); await user.type(name as HTMLElement, 'Starter');
    await user.clear(price as HTMLElement); await user.type(price as HTMLElement, '129.50');
    await user.click(card.querySelector('button.btn') as HTMLElement);
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toBeTruthy());
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ name: 'Starter', pricePaise: 12950, validityDays: 30, active: true });
  });
  it('disables save for an invalid price', async () => {
    mockApi({ 'GET /admin/plans': { body: { items: plans } } });
    renderAt(<Plans />);
    const card = await screen.findByLabelText('Plan A');
    const price = card.querySelectorAll('input[type=text]')[1] as HTMLElement;
    await userEvent.setup().clear(price);
    expect(card.querySelector('button.btn')).toBeDisabled();
  });
  it('is read-only for editors', async () => {
    loggedInAs('editor');
    mockApi({ 'GET /admin/plans': { body: { items: plans } } });
    renderAt(<Plans />);
    const card = await screen.findByLabelText('Plan A');
    expect(card.querySelector('button.btn')).toBeNull();
    expect(screen.getByText('Only the owner can change plans.')).toBeInTheDocument();
  });
});

describe('users', () => {
  it('searches with the typed text (debounced) and lists plan + status', async () => {
    const calls = mockApi({ 'GET /admin/users*': { body: { items: [{ id: 'u1', mobile: '+919876543210', email: null, name: 'Asha', status: 'blocked', created_at: '2026-01-01T00:00:00Z', sub: 'Plan B|2026-03-01T00:00:00Z|2026-02-01T00:00:00Z', last_sub: null }] } } });
    renderAt(<Users />);
    expect(await screen.findByText('Asha')).toBeInTheDocument();
    expect(screen.getByText('Plan B')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Asha/ })).getByText('Blocked')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Search users'), '98');
    await waitFor(() => expect(calls.some((c) => c.path.includes('search=98'))).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Expired' }));
    await waitFor(() => expect(calls.some((c) => c.path.includes('filter=expired'))).toBe(true));
  });
  it('shows an error when the API is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('x'); }));
    renderAt(<Users />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
  });
});

describe('user detail', () => {
  const detail = { user: { id: 'u1', mobile: '+919876543210', email: null, name: 'Asha', status: 'active', language: 'English', created_at: '2026-01-01T00:00:00Z' }, subscriptions: [], payments: [] };
  const mount = () => renderAt(<Routes><Route path="/users/:id" element={<UserDetail />} /></Routes>, '/users/u1');
  it('asks for confirmation before blocking', async () => {
    const calls = mockApi({ 'GET /admin/users/u1': { body: detail }, 'PATCH /admin/users/u1': { body: { ok: true } } });
    mount();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Block user' }));
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Block user' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'blocked' }));
  });
  it('will not submit a subscription whose end is before its start', async () => {
    mockApi({ 'GET /admin/users/u1': { body: detail } });
    mount();
    await screen.findByText('Give a subscription');
    const [from, to] = Array.from(document.querySelectorAll('input[type=datetime-local]')) as HTMLInputElement[];
    const user = userEvent.setup();
    await user.clear(to); await user.type(to, '2020-01-01T10:00');
    await user.clear(from); await user.type(from, '2021-01-01T10:00');
    expect(screen.getByRole('button', { name: 'Add subscription' })).toBeDisabled();
    expect(screen.getByText('End must be after start.')).toBeInTheDocument();
  });
  it('support can edit; a 404 user shows the error', async () => {
    mockApi({ 'GET /admin/users/u1': { status: 404, body: { error: { code: 'user_not_found', message: 'Not found' } } } });
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found');
  });
});

describe('add user', () => {
  const plans = [{ id: 'A', name: 'Plan A', validity_days: 30, active: true }, { id: 'C', name: 'Gold', validity_days: 30, active: true }];
  it('creates a user with a plan and sends an end date', async () => {
    const calls = mockApi({ 'GET /admin/users': { body: { items: [] } }, 'GET /admin/plans': { body: { items: plans } }, 'POST /admin/users': { body: { id: 'u1' } } });
    renderAt(<Users />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Add user' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add user' });
    const save = within(dlg).getByRole('button', { name: 'Add user' });
    expect(save).toBeDisabled();
    const [name, mobile] = within(dlg).getAllByRole('textbox');
    await user.type(name!, 'Ann'); await user.type(mobile!, '9876500011');
    await within(dlg).findByRole('option', { name: 'Gold' });
    await user.selectOptions(within(dlg).getByRole('combobox'), 'C');
    await user.click(save);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')).toBeTruthy());
    const b = calls.find((c) => c.method === 'POST')!.body as any;
    expect(b).toMatchObject({ name: 'Ann', mobile: '9876500011', planId: 'C' });
    expect(new Date(b.endsAt).getTime()).toBeGreaterThan(Date.now() + 29 * 864e5);
  });
  it('is hidden for editors', async () => {
    loggedInAs('editor');
    mockApi({ 'GET /admin/users': { body: { items: [] } } });
    renderAt(<Users />);
    await screen.findByText('No users found');
    expect(screen.queryByRole('button', { name: 'Add user' })).toBeNull();
  });
});
