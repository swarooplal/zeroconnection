import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { getToken } from '../api';
import { loggedInAs, mockApi, renderAt } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('login and session', () => {
  it('shows the sign-in form when logged out and signs in with valid credentials', async () => {
    const calls = mockApi({
      'POST /admin/auth/login': { body: { token: 'T1', admin: { id: 'a', name: 'Owner', role: 'owner' } } },
      'GET /admin/dashboard': { body: { totalUsers: 7, activeSubscriptions: 2, newUsersThisWeek: 3, newUsersByDay: [], revenueWeekPaise: 19900, revenueMonthPaise: 49900, paymentMethods: [], recentPayments: [] } },
    });
    renderAt(<App />);
    const user = userEvent.setup();
    const submit = screen.getByRole('button', { name: 'Sign in' });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Email'), 'owner@zc.test');
    await user.type(screen.getByLabelText('Password'), 'a-long-password');
    await user.click(submit);
    expect(await screen.findByText('Total users')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('₹199')).toBeInTheDocument();
    expect(getToken()).toBe('T1');
    expect(calls[0].body).toEqual({ email: 'owner@zc.test', password: 'a-long-password' });
  });

  it('shows the server message for wrong credentials and stays on the form', async () => {
    mockApi({ 'POST /admin/auth/login': { status: 401, body: { error: { code: 'invalid_credentials', message: 'Incorrect email or password' } } } });
    renderAt(<App />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'x@y.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    expect(getToken()).toBeNull();
  });

  it('an expired session sends the user back to sign-in with a notice', async () => {
    loggedInAs();
    mockApi({ 'GET /admin/dashboard': { status: 401, body: { error: { code: 'invalid_token', message: 'x' } } } });
    renderAt(<App />);
    expect(await screen.findByText('Your session expired. Please sign in again.')).toBeInTheDocument();
    expect(getToken()).toBeNull();
  });

  it('sign out clears the session', async () => {
    loggedInAs();
    mockApi({ 'GET /admin/dashboard': { body: { totalUsers: 0, activeSubscriptions: 0, newUsersThisWeek: 0, newUsersByDay: [], revenueWeekPaise: 0, revenueMonthPaise: 0, paymentMethods: [], recentPayments: [] } } });
    renderAt(<App />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument());
    expect(getToken()).toBeNull();
  });
});
