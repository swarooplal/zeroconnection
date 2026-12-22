import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, clearTokens, deviceId, saveTokens, setLogoutHandler, takeNotice } from '../api';
import { mockApi } from './helpers';

beforeEach(() => localStorage.clear());
afterEach(() => { vi.unstubAllGlobals(); setLogoutHandler(null); });

describe('api client', () => {
  it('sends the bearer token and a JSON body', async () => {
    saveTokens({ accessToken: 'a1', refreshToken: 'r1' });
    const calls = mockApi({ 'POST /x': { body: { ok: 1 } } });
    await api('POST', '/x', { a: 1 });
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/x', body: { a: 1 }, auth: 'Bearer a1' });
  });

  it('turns server errors into ApiError with the server message', async () => {
    mockApi({ 'GET /x': { status: 403, body: { error: { code: 'payment_required', message: 'Subscribe first' } } } });
    await expect(api('GET', '/x')).rejects.toMatchObject({ status: 403, code: 'payment_required', message: 'Subscribe first' });
  });

  it('reports an unreachable server in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(api('GET', '/x')).rejects.toThrow('Cannot reach the server');
  });

  it('on 401 it refreshes once, saves the new tokens and retries the request', async () => {
    saveTokens({ accessToken: 'old', refreshToken: 'r1' });
    let first = true;
    const calls = mockApi({
      'GET /v1/me': () => { if (first) { first = false; return { status: 401, body: { error: { code: 'invalid_token', message: 'x' } } }; } return { body: { ok: true } }; },
      'POST /v1/auth/refresh': { body: { accessToken: 'new', refreshToken: 'r2' } },
    });
    await expect(api('GET', '/v1/me')).resolves.toEqual({ ok: true });
    expect(calls.map((c) => c.path)).toEqual(['/v1/me', '/v1/auth/refresh', '/v1/me']);
    expect(calls[1]!.body).toMatchObject({ refreshToken: 'r1', deviceId: deviceId() });
    expect(calls[2]!.auth).toBe('Bearer new');
    expect(localStorage.getItem('zc_refresh')).toBe('r2');
  });

  it('several calls failing together share ONE refresh (a refresh token works only once)', async () => {
    saveTokens({ accessToken: 'old', refreshToken: 'r1' });
    const calls = mockApi({
      'GET /v1/a': (_p, _b) => ({ status: 401, body: {} }),
      'GET /v1/b': { status: 401, body: {} },
      'POST /v1/auth/refresh': { status: 401, body: { error: { code: 'session_revoked', message: 'x' } } },
    });
    const h = vi.fn(); setLogoutHandler(h);
    await Promise.allSettled([api('GET', '/v1/a'), api('GET', '/v1/b')]);
    expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
  });

  it('signed out on another device: clears the session, leaves a notice, calls the logout handler', async () => {
    saveTokens({ accessToken: 'old', refreshToken: 'r1' });
    mockApi({
      'GET /v1/me': { status: 401, body: {} },
      'POST /v1/auth/refresh': { status: 401, body: { error: { code: 'session_revoked', message: 'x' } } },
    });
    const h = vi.fn(); setLogoutHandler(h);
    await expect(api('GET', '/v1/me')).rejects.toBeInstanceOf(ApiError);
    expect(h).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('zc_refresh')).toBeNull();
    expect(takeNotice()).toMatch(/another device/);
    expect(takeNotice()).toBeNull(); // shown once
  });

  it('a wrong OTP (401 on an unauthenticated call) does not sign anyone out', async () => {
    clearTokens();
    const h = vi.fn(); setLogoutHandler(h);
    mockApi({ 'POST /v1/auth/otp/verify': { status: 401, body: { error: { code: 'invalid_otp', message: 'That code is not right' } } } });
    await expect(api('POST', '/v1/auth/otp/verify', {}, { auth: false })).rejects.toThrow('That code is not right');
    expect(h).not.toHaveBeenCalled();
  });

  it('keeps one stable device id per browser', () => {
    expect(deviceId()).toBe(deviceId());
    expect(deviceId()).toMatch(/^web-/);
  });
});
