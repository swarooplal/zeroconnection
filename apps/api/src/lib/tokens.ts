import { SignJWT, jwtVerify } from 'jose';
import type { Config } from '../config.js';

const ISS = 'zeroconnection';
const key = (cfg: Config) => new TextEncoder().encode(cfg.JWT_SECRET);

export async function signUserToken(cfg: Config, userId: string, sessionId: string) {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISS)
    .setAudience('user')
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${cfg.ACCESS_TTL_MIN}m`)
    .sign(key(cfg));
}

export async function verifyUserToken(cfg: Config, token: string) {
  const { payload } = await jwtVerify(token, key(cfg), { issuer: ISS, audience: 'user', algorithms: ['HS256'] });
  if (!payload.sub || typeof payload.sid !== 'string') throw new Error('bad claims');
  return { userId: payload.sub, sessionId: payload.sid };
}

export async function signAdminToken(cfg: Config, adminId: string, role: string) {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISS)
    .setAudience('admin')
    .setSubject(adminId)
    .setIssuedAt()
    .setExpirationTime('30m')
    .sign(key(cfg));
}

export async function verifyAdminToken(cfg: Config, token: string) {
  const { payload } = await jwtVerify(token, key(cfg), { issuer: ISS, audience: 'admin', algorithms: ['HS256'] });
  if (!payload.sub || typeof payload.role !== 'string') throw new Error('bad claims');
  return { adminId: payload.sub, role: payload.role };
}
