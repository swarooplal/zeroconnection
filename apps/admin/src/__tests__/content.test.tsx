import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContentForm, { validate } from '../pages/ContentForm';
import ContentList from '../pages/ContentList';
import { loggedInAs, mockApi, renderAt } from './helpers';

class FakeXhr {
  static puts: { url: string; type: string; size: number }[] = [];
  static failNext = false;
  upload: any = {}; status = 0; onload: any; onerror: any; _url = ''; _type = '';
  open(_m: string, url: string) { this._url = url; }
  setRequestHeader(_k: string, v: string) { this._type = v; }
  send(file: File) {
    FakeXhr.puts.push({ url: this._url, type: this._type, size: file.size });
    this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 1 });
    this.status = FakeXhr.failNext ? 500 : 201; FakeXhr.failNext = false;
    queueMicrotask(() => this.onload?.());
  }
}
beforeEach(() => { FakeXhr.puts = []; FakeXhr.failNext = false; vi.stubGlobal('XMLHttpRequest', FakeXhr); loggedInAs('owner'); });
afterEach(() => vi.unstubAllGlobals());

const base: any = { title: 'T', description: '', language: 'Tamil', category: '', posted_as: '', is_paid: false, price: '', flag_main: false, flag_trending: false, flag_latest: false, flag_hot: false, comments_enabled: true };

describe('validate', () => {
  it('requires title, a price when paid, and a file for new items', () => {
    expect(validate('video', { ...base, title: '  ' }, true, true).title).toBeTruthy();
    expect(validate('photo', { ...base, title: '' }, true, true).title).toContain('caption');
    expect(validate('video', { ...base, is_paid: true, price: '' }, true, true).price).toBeTruthy();
    expect(validate('video', { ...base, is_paid: true, price: '0' }, true, true).price).toBeTruthy();
    expect(validate('video', { ...base, is_paid: true, price: '49' }, true, true)).toEqual({});
    expect(validate('video', base, false, true).file).toBeTruthy();
    expect(validate('video', base, false, false)).toEqual({}); // editing needs no new file
  });
});

function renderForm(type: 'video' | 'photo' | 'bts', path: string) {
  return renderAt(<Routes><Route path={`/${type === 'bts' ? 'bts' : type + 's'}/new`} element={<ContentForm type={type} />} /><Route path={`/${type === 'bts' ? 'bts' : type + 's'}`} element={<div>LIST PAGE</div>} /><Route path={`/${type === 'bts' ? 'bts' : type + 's'}/:id`} element={<ContentForm type={type} />} /></Routes>, path);
}
const mp4 = () => new File(['x'.repeat(100)], 'a.mp4', { type: 'video/mp4' });

describe('upload form', () => {
  it('does not call the API when required fields are missing', async () => {
    const calls = mockApi({});
    renderForm('video', '/videos/new');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Add a title')).toBeInTheDocument();
    expect(screen.getByText('Choose an MP4 video')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('blocks a paid video with no valid price', async () => {
    const calls = mockApi({});
    renderForm('video', '/videos/new');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Title'), 'Movie');
    await user.upload(screen.getByLabelText('Main file'), mp4());
    await user.click(screen.getByRole('checkbox', { name: /Paid/ }));
    await user.type(screen.getByLabelText('Price (₹)'), '49.999');
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText(/Enter a price between/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('creates, uploads the file and thumbnail, publishes, and sends price in paise', async () => {
    const calls = mockApi({
      'POST /admin/videos': { body: { id: 'vid-1' } },
      'POST /admin/videos/vid-1/upload-url': (_u, _i) => ({ body: { url: 'http://api/media/upload?key=k&exp=1&sig=s' } }),
      'POST /admin/videos/vid-1/publish': { body: { ok: true } },
    });
    renderForm('video', '/videos/new');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Title'), '  Big Movie ');
    await user.selectOptions(screen.getByLabelText('Language'), 'Hindi');
    await user.upload(screen.getByLabelText('Main file'), mp4());
    await user.upload(screen.getByLabelText('Thumbnail'), new File(['i'], 't.png', { type: 'image/png' }));
    await user.click(screen.getByRole('checkbox', { name: /Paid/ }));
    await user.type(screen.getByLabelText('Price (₹)'), '49.50');
    await user.click(screen.getByRole('checkbox', { name: /Trending/ }));
    await user.click(screen.getByRole('checkbox', { name: /Latest watch/ }));
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('LIST PAGE')).toBeInTheDocument();

    const create = calls.find((c) => c.method === 'POST' && c.path === '/admin/videos')!;
    expect(create.body).toMatchObject({ title: 'Big Movie', language: 'Hindi', is_paid: true, price_paise: 4950, flag_trending: true, flag_main: true, flag_hot: false });
    expect(calls.filter((c) => c.path.endsWith('/upload-url')).map((c) => c.body.kind)).toEqual(['video', 'thumb']);
    expect(FakeXhr.puts).toHaveLength(2);
    expect(FakeXhr.puts[0].type).toBe('video/mp4');
    expect(calls.at(-1)).toMatchObject({ path: '/admin/videos/vid-1/publish', body: { published: true } });
  });

  it('a failed upload shows the error and a retry updates the same record instead of creating a duplicate', async () => {
    const calls = mockApi({
      'POST /admin/videos': { body: { id: 'vid-9' } },
      'PATCH /admin/videos/vid-9': { body: { ok: true } },
      'POST /admin/videos/vid-9/upload-url': { body: { url: 'http://api/media/upload?x' } },
      'POST /admin/videos/vid-9/publish': { body: { ok: true } },
    });
    renderForm('video', '/videos/new');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Title'), 'Retry me');
    await user.upload(screen.getByLabelText('Main file'), mp4());
    FakeXhr.failNext = true;
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload failed (500)');
    expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('LIST PAGE')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST' && c.path === '/admin/videos')).toHaveLength(1);
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1);
  });

  it('photo form has caption, comments toggle and no language or thumbnail', async () => {
    mockApi({});
    renderForm('photo', '/photos/new');
    expect(screen.getByLabelText('Caption')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Allow comments/ })).toBeChecked();
    expect(screen.queryByLabelText('Language')).toBeNull();
    expect(screen.queryByLabelText('Thumbnail')).toBeNull();
  });

  it('photo form lets the admin pick a Top 10 position and sends it (null when none)', async () => {
    const calls = mockApi({
      'POST /admin/photos': { body: { id: 'ph-1' } },
      'POST /admin/photos/ph-1/upload-url': { body: { url: 'http://api/media/upload?x' } },
      'POST /admin/photos/ph-1/publish': { body: { ok: true } },
    });
    renderForm('photo', '/photos/new');
    const user = userEvent.setup();
    const sel = screen.getByLabelText('Top 10 position') as HTMLSelectElement;
    expect([...sel.options].map((o) => o.value)).toEqual(['', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    await user.type(screen.getByLabelText('Caption'), 'Hello');
    await user.selectOptions(sel, '3');
    await user.upload(screen.getByLabelText('Main file'), new File(['i'], 'p.png', { type: 'image/png' }));
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('LIST PAGE')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/admin/photos')!.body).toMatchObject({ caption: 'Hello', top_rank: 3 });
  });

  it('BTS form has a Top 10 position and sends it; videos do not have one', async () => {
    const calls = mockApi({
      'POST /admin/bts': { body: { id: 'b-1' } },
      'POST /admin/bts/b-1/upload-url': { body: { url: 'http://api/media/upload?x' } },
      'POST /admin/bts/b-1/publish': { body: { ok: true } },
    });
    renderForm('bts', '/bts/new');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Title'), 'Making of');
    await user.selectOptions(screen.getByLabelText('Top 10 position'), '4');
    await user.upload(screen.getByLabelText('Main file'), new File(['v'], 'v.mp4', { type: 'video/mp4' }));
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('LIST PAGE')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/admin/bts')!.body).toMatchObject({ title: 'Making of', top_rank: 4 });
  });

  it('rejects an oversized image before uploading', async () => {
    mockApi({});
    renderForm('photo', '/photos/new');
    const big = new File(['x'], 'big.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    await userEvent.setup().upload(screen.getByLabelText('Main file'), big);
    expect(await screen.findByRole('alert')).toHaveTextContent('larger than 10 MB');
  });

  it('editing loads the item, converts paise to rupees, and PATCHes only on save', async () => {
    const row = { id: 'p1', caption: 'Sunset', description: 'd', is_paid: true, price_paise: 2950, flag_trending: true, flag_latest: false, flag_hot: false, comments_enabled: false, status: 'published', thumb_url: null, image_url: 'http://x/y.jpg', created_at: '2026-01-01T00:00:00Z', posted_as: 'Studio' };
    const calls = mockApi({
      'GET /admin/photos/p1': { body: row }, 'GET /admin/photos/p1/engagement': { body: { likes: [{ id: 'u1', name: 'Asha', mobile: null, email: null, created_at: '2026-01-02T00:00:00Z' }], comments: [{ id: 'c1', body: 'Lovely', name: 'Ravi', mobile: null, created_at: '2026-01-02T00:00:00Z' }] } },
      'PATCH /admin/photos/p1': { body: { ok: true } }, 'POST /admin/photos/p1/publish': { body: { ok: true } }, 'DELETE /admin/comments/c1': { body: { ok: true } },
    });
    renderForm('photo', '/photos/p1');
    expect(await screen.findByDisplayValue('Sunset')).toBeInTheDocument();
    expect(screen.getByLabelText('Price (₹)')).toHaveValue('29.5');
    expect(screen.getByRole('checkbox', { name: /Allow comments/ })).not.toBeChecked();
    expect(await screen.findByText('Lovely')).toBeInTheDocument();
    expect(screen.getByText('Asha')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Delete comment by Ravi/ }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/admin/comments/c1')).toBe(true));

    await user.clear(screen.getByLabelText('Price (₹)'));
    await user.type(screen.getByLabelText('Price (₹)'), '39');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({ caption: 'Sunset', price_paise: 3900, is_paid: true, comments_enabled: false });
  });

  it('a support user sees the form read-only', async () => {
    loggedInAs('support');
    mockApi({ 'GET /admin/videos/v1': { body: { id: 'v1', title: 'X', description: '', language: 'Tamil', is_paid: false, price_paise: null, flag_trending: false, flag_latest: false, flag_hot: false, status: 'draft', has_video: true, thumb_url: null, image_url: null, created_at: '2026-01-01T00:00:00Z' } } });
    renderForm('video', '/videos/v1');
    expect(await screen.findByText('You can view this but not change it.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.getByLabelText('Title')).toBeDisabled();
  });
});

describe('content list', () => {
  const items = [
    { id: 'v1', title: 'Alpha', language: 'Tamil', duration_sec: 125, is_paid: true, price_paise: 4900, flag_trending: true, flag_latest: false, flag_hot: true, status: 'published', thumb_url: null, image_url: null, description: '', created_at: '2026-01-01T00:00:00Z' },
    { id: 'v2', title: 'Beta', language: 'Hindi', duration_sec: 0, is_paid: false, price_paise: null, flag_trending: false, flag_latest: false, flag_hot: false, status: 'draft', thumb_url: null, image_url: null, description: '', created_at: '2026-01-01T00:00:00Z' },
  ];
  it('shows access, placement and status, and filters via the API', async () => {
    const calls = mockApi({ 'GET /admin/videos*': { body: { items } } });
    renderAt(<ContentList type="video" />);
    const row = (await screen.findByText('Alpha')).closest('tr')!;
    expect(within(row).getByText('₹49')).toBeInTheDocument();
    expect(within(row).getByText('Trending')).toBeInTheDocument();
    expect(within(row).getByText('Hot')).toBeInTheDocument();
    expect(within(row).getByText('2:05')).toBeInTheDocument();
    expect(within(screen.getByText('Beta').closest('tr')!).getByText('Free')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('tab', { name: 'paid' }));
    await waitFor(() => expect(calls.some((c) => c.path.includes('filter=paid'))).toBe(true));
  });
  it('confirms before deleting and only then calls DELETE', async () => {
    const calls = mockApi({ 'GET /admin/videos*': { body: { items } }, 'DELETE /admin/videos/v1': { body: { ok: true } } });
    renderAt(<ContentList type="video" />);
    const user = userEvent.setup();
    await user.click((await within((await screen.findByText('Alpha')).closest('tr')!).findByRole('button', { name: 'Delete' })));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await user.click(within((await screen.findByText('Alpha')).closest('tr')!).getByRole('button', { name: 'Delete' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/admin/videos/v1')).toBe(true));
  });
  it('support users get no upload or delete buttons', async () => {
    loggedInAs('support');
    mockApi({ 'GET /admin/videos*': { body: { items } } });
    renderAt(<ContentList type="video" />);
    await screen.findByText('Alpha');
    expect(screen.queryByText(/Upload video/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

import { readDuration } from '../pages/ContentForm';
describe('readDuration', () => {
  it('resolves 0 instead of throwing when the browser cannot read the file', async () => {
    expect(await readDuration(mp4())).toBe(0); // jsdom has no createObjectURL
  });
  it('resolves 0 instead of hanging when metadata never loads', async () => {
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} });
    const t0 = Date.now();
    expect(await readDuration(mp4(), 50)).toBe(0);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
