import { mkdirSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { Config } from '../config.js';
import { hmacHex, safeEqual } from '../lib/crypto.js';

/**
 * Local-disk media storage with signed, expiring URLs.
 * The same interface can be reimplemented over S3/Cloudflare R2 (presigned URLs) later.
 */
export class Storage {
  readonly root: string;
  constructor(private cfg: Config) {
    this.root = resolve(cfg.MEDIA_DIR);
    mkdirSync(this.root, { recursive: true });
  }

  private sig(method: 'GET' | 'PUT', key: string, exp: number) {
    return hmacHex(this.cfg.MEDIA_SECRET, `${method}:${key}:${exp}`);
  }

  signedUrl(method: 'GET' | 'PUT', key: string, ttlSec: number) {
    const exp = Math.floor(Date.now() / 1000) + ttlSec;
    const path = method === 'GET' ? '/media/file' : '/media/upload';
    const q = new URLSearchParams({ key, exp: String(exp), sig: this.sig(method, key, exp) });
    return { url: `${this.cfg.PUBLIC_BASE_URL}${path}?${q}`, expiresAt: new Date(exp * 1000).toISOString() };
  }

  verify(method: 'GET' | 'PUT', key: string, exp: number, sig: string): boolean {
    if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
    return safeEqual(this.sig(method, key, exp), sig);
  }

  /** Resolves a key to an absolute path, refusing anything that escapes the media root. */
  pathFor(key: string): string | null {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9/_.-]{0,200}$/.test(key) || key.includes('..')) return null;
    const p = resolve(this.root, key);
    return p.startsWith(this.root + sep) ? p : null;
  }
}
