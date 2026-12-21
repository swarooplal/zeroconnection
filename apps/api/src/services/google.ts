import { OAuth2Client } from 'google-auth-library';
import type { Config } from '../config.js';

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}
export interface GoogleVerifier {
  verify(idToken: string): Promise<GoogleIdentity>;
}

export class RealGoogleVerifier implements GoogleVerifier {
  private client = new OAuth2Client();
  constructor(private audiences: string[]) {}
  async verify(idToken: string): Promise<GoogleIdentity> {
    const ticket = await this.client.verifyIdToken({ idToken, audience: this.audiences });
    const p = ticket.getPayload();
    if (!p || !p.sub || !p.email) throw new Error('invalid google token');
    return { sub: p.sub, email: p.email.toLowerCase(), emailVerified: p.email_verified === true, name: p.name ?? '' };
  }
}

export function createGoogleVerifier(cfg: Config): GoogleVerifier {
  const ids = cfg.GOOGLE_CLIENT_IDS.split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) {
    return { async verify() { throw new Error('Google login is not configured (GOOGLE_CLIENT_IDS)'); } };
  }
  return new RealGoogleVerifier(ids);
}
