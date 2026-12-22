import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveTokens } from '../api';
import { AuthProvider } from '../auth';
import App from '../App';
import Checkout from '../pages/Checkout';
import { mockApi } from './helpers';

const ME = { user: { id: 'u1', name: 'Asha', mobile: '+919876543210', email: null, language: 'Tamil' }, subscription: null };
const PLANS = { items: [
  { id: 'A', name: 'Plan A', price_paise: 9900, validity_days: 30, includes_photos: false, includes_bts: false },
  { id: 'B', name: 'Plan B', price_paise: 19900, validity_days: 30, includes_photos: true, includes_bts: false },
  { id: 'C', name: 'Plan C', price_paise: 29900, validity_days: 30, includes_photos: true, includes_bts: true },
] };
const card = (id: string, title: string, extra = {}) => ({ id, type: 'video', title, thumbnailUrl: null, durationSec: 7200, language: 'Tamil', isPaid: false, pricePaise: null, locked: false, ...extra });
const HOME = { sections: [
  { key: 'trending', title: 'Trending', items: [card('v1', 'Kadal Ellai'), card('v2', 'Nizhal', { isPaid: true, pricePaise: 4900, locked: true })] },
  { key: 'hot', title: 'Hot', items: [card('v3', 'Aaduthurai')] },
] };

beforeEach(() => { localStorage.clear(); });
afterEach(() => vi.unstubAllGlobals());

function renderApp(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

describe('sign in', () => {
  it('shows the sign-in page when there is no session, and rejects a short number without calling the API', async () => {
    const calls = mockApi({});
    renderApp();
    fireEvent.change(await screen.findByLabelText('Mobile number'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /send otp/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/10-digit/);
    expect(calls).toHaveLength(0);
  });

  it('asks for the code after the number is accepted, then signs in', async () => {
    const calls = mockApi({
      'POST /v1/auth/otp/request': { body: { ok: true } },
      'POST /v1/auth/otp/verify': { body: { accessToken: 'a', refreshToken: 'r', expiresInSec: 900 } },
      'GET /v1/me': { body: ME },
      'GET /v1/home': { body: HOME },
    });
    renderApp();
    fireEvent.change(await screen.findByLabelText('Mobile number'), { target: { value: '98765 43210' } });
    fireEvent.click(screen.getByRole('button', { name: /send otp/i }));
    const box = await screen.findByLabelText('Digit 1');
    fireEvent.change(box, { target: { value: '123456' } }); // pasting the whole code fills every box
    expect(await screen.findByText('Kadal Ellai')).toBeInTheDocument();
    const verify = calls.find((c) => c.path === '/v1/auth/otp/verify')!;
    expect(verify.body).toMatchObject({ code: '123456', mobile: '9876543210' });
    expect(verify.body.deviceId).toMatch(/^web-/);
  });
});

describe('home', () => {
  it('lists each section as a row and marks paid items', async () => {
    saveTokens({ accessToken: 'a', refreshToken: 'r' });
    mockApi({ 'GET /v1/me': { body: ME }, 'GET /v1/home': { body: HOME } });
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Trending' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hot' })).toBeInTheDocument();
    expect(screen.getByText('PAID')).toBeInTheDocument();
  });
});

describe('checkout', () => {
  function renderCheckout() {
    return render(<MemoryRouter initialEntries={['/checkout?plan=B']}><AuthProvider><Routes>
      <Route path="/checkout" element={<Checkout />} /><Route path="/payment-success" element={<div>SUCCESS PAGE</div>} />
    </Routes></AuthProvider></MemoryRouter>);
  }

  it('without payment keys it offers a test payment, and the button is usable (not stuck)', async () => {
    saveTokens({ accessToken: 'a', refreshToken: 'r' });
    const calls = mockApi({
      'GET /v1/me': { body: ME }, 'GET /v1/plans': { body: PLANS },
      'POST /v1/payments/plan-order': { body: { orderId: 'order_1', amountPaise: 19900, currency: 'INR', keyId: '' } },
      'POST /v1/payments/dev-complete': { body: { status: 'paid' } },
    });
    renderCheckout();
    fireEvent.click(await screen.findByRole('button', { name: 'Pay ₹199' }));
    const done = await screen.findByRole('button', { name: 'Complete test payment' });
    expect(done).toBeEnabled();
    expect(calls.find((c) => c.path === '/v1/payments/plan-order')!.body).toEqual({ planId: 'B' });
    fireEvent.click(done);
    expect(await screen.findByText('SUCCESS PAGE')).toBeInTheDocument();
  });

  it('lets the person switch plan on the checkout page, and the total follows', async () => {
    saveTokens({ accessToken: 'a', refreshToken: 'r' });
    const calls = mockApi({
      'GET /v1/me': { body: ME }, 'GET /v1/plans': { body: PLANS },
      'POST /v1/payments/plan-order': { body: { orderId: 'o', amountPaise: 29900, currency: 'INR', keyId: '' } },
    });
    renderCheckout();
    expect(await screen.findByRole('button', { name: 'Pay ₹199' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Plan C/ }));
    expect(await screen.findByRole('button', { name: 'Pay ₹299' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pay ₹299' }));
    await screen.findByRole('button', { name: 'Complete test payment' });
    expect(calls.find((c) => c.path === '/v1/payments/plan-order')!.body).toEqual({ planId: 'C' });
  });

  it('shows the server message when the order cannot be created', async () => {
    saveTokens({ accessToken: 'a', refreshToken: 'r' });
    mockApi({
      'GET /v1/me': { body: ME }, 'GET /v1/plans': { body: PLANS },
      'POST /v1/payments/plan-order': { status: 400, body: { error: { code: 'bad', message: 'Plan not available' } } },
    });
    renderCheckout();
    fireEvent.click(await screen.findByRole('button', { name: 'Pay ₹199' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Plan not available');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pay ₹199' })).toBeEnabled());
  });
});
