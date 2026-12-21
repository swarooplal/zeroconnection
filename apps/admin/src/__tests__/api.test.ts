import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorText, getToken, onUnauthorized, setToken } from '../api';
import { mockApi } from './helpers';

afterEach(() => { vi.unstubAllGlobals(); onUnauthorized(null); });

describe('api client', () => {
  it('sends the bearer token and JSON body', async () => {
    setToken('abc');
    const calls = mockApi({ 'POST /x': { body: { ok: 1 } } });
    const spy = (fetch as any);
    await api('POST', '/x', { a: 1 });
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/x', body: { a: 1 } });
    expect(spy.mock.calls[0][1].headers.authorization).toBe('Bearer abc');
    expect(spy.mock.calls[0][1].headers['content-type']).toBe('application/json');
  });

  it('turns server errors into ApiError with the server message', async () => {
    mockApi({ 'GET /x': { status: 403, body: { error: { code: 'forbidden', message: 'Nope' } } } });
    await expect(api('GET', '/x')).rejects.toMatchObject({ status: 403, code: 'forbidden', message: 'Nope' });
  });

  it('a 401 on an authenticated call triggers the sign-out handler', async () => {
    setToken('abc');
    const h = vi.fn(); onUnauthorized(h);
    mockApi({ 'GET /x': { status: 401, body: { error: { code: 'invalid_token', message: 'x' } } } });
    await expect(api('GET', '/x')).rejects.toBeInstanceOf(ApiError);
    expect(h).toHaveBeenCalledTimes(1);
  });

  it('a failed login (401 with no token) does not trigger sign-out', async () => {
    setToken(null);
    const h = vi.fn(); onUnauthorized(h);
    mockApi({ 'POST /admin/auth/login': { status: 401, body: { error: { code: 'invalid_credentials', message: 'Incorrect email or password' } } } });
    await expect(api('POST', '/admin/auth/login', {})).rejects.toThrow('Incorrect email or password');
    expect(h).not.toHaveBeenCalled();
  });

  it('reports an unreachable server in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(api('GET', '/x')).rejects.toMatchObject({ status: 0, code: 'network' });
  });

  it('survives an empty or non-JSON error body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 502, json: async () => { throw new Error('not json'); } })));
    await expect(api('GET', '/x')).rejects.toMatchObject({ status: 502, message: 'Request failed (502)' });
  });

  it('errorText lists validation issues', () => {
    expect(errorText(new ApiError(400, 'validation_error', 'Invalid input', [{ path: 'title', message: 'Required' }]))).toBe('title: Required');
    expect(errorText(new Error('boom'))).toBe('boom');
    expect(errorText('weird')).toBe('Something went wrong');
  });

  it('token storage is session-scoped and clearable', () => {
    setToken('t'); expect(getToken()).toBe('t'); setToken(null); expect(getToken()).toBeNull();
  });
});
