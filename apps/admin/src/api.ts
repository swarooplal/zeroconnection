const BASE: string = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';
const KEY = 'zc_admin_token';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public issues?: { path: string; message: string }[]) {
    super(message);
  }
}

let unauthorizedHandler: (() => void) | null = null;
export const onUnauthorized = (fn: (() => void) | null) => {
  unauthorizedHandler = fn;
};

export const getToken = () => sessionStorage.getItem(KEY);
export const setToken = (t: string | null) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY));

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the server. Check your connection and that the API is running.');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) {
    const e = data?.error ?? {};
    // A rejected login attempt is a normal 401; only treat 401 on an authenticated call as "session ended".
    if (res.status === 401 && token) unauthorizedHandler?.();
    throw new ApiError(res.status, e.code ?? 'error', e.message ?? `Request failed (${res.status})`, e.issues);
  }
  return data as T;
}

/** Human-friendly text for any error, including field-level validation issues. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.issues?.length) return e.issues.map((i) => `${i.path || 'input'}: ${i.message}`).join('; ');
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong';
}

/** PUT a file to a signed upload URL with progress. */
export function uploadFile(url: string, file: File, onProgress?: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('content-type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new ApiError(x.status, 'upload_failed', `Upload failed (${x.status})`)));
    x.onerror = () => reject(new ApiError(0, 'network', 'Upload failed. Check your connection.'));
    x.send(file);
  });
}

export type ContentType = 'video' | 'photo' | 'bts';
export const SEGMENT: Record<ContentType, string> = { video: 'videos', photo: 'photos', bts: 'bts' };

export interface ContentRow {
  id: string;
  title?: string;
  caption?: string;
  description: string;
  language?: string;
  category?: string;
  posted_as?: string;
  duration_sec?: number;
  is_paid: boolean;
  price_paise: number | null;
  flag_main?: boolean;
  flag_trending: boolean;
  flag_latest: boolean;
  flag_hot: boolean;
  comments_enabled?: boolean;
  status: 'draft' | 'published';
  views?: number;
  has_video?: boolean;
  thumb_url: string | null;
  image_url: string | null;
  created_at: string;
  top_rank?: number | null; has_preview?: boolean;
}
