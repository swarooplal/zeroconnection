import { describe, expect, it } from 'vitest';
import { canAccess, type ActivePlan } from '../src/domain/entitlement.js';

const A: ActivePlan = { id: 'A', includesVideos: true, includesPhotos: false, includesBts: false };
const B: ActivePlan = { id: 'B', includesVideos: true, includesPhotos: true, includesBts: false };
const C: ActivePlan = { id: 'C', includesVideos: true, includesPhotos: true, includesBts: true };

describe('canAccess', () => {
  it('free items are open to everyone, with or without a plan', () => {
    for (const t of ['video', 'photo', 'bts'] as const) {
      expect(canAccess(null, false, t, false).allowed).toBe(true);
      expect(canAccess(A, false, t, false).reason).toBe('free');
    }
  });
  it('paid items need a subscription when the user has none', () => {
    expect(canAccess(null, false, 'video', true)).toEqual({ allowed: false, reason: 'subscription_required' });
  });
  it('Plan A: videos yes, photos and BTS no (must buy or upgrade)', () => {
    expect(canAccess(A, false, 'video', true).allowed).toBe(true);
    expect(canAccess(A, false, 'photo', true)).toEqual({ allowed: false, reason: 'upgrade_or_purchase_required' });
    expect(canAccess(A, false, 'bts', true).allowed).toBe(false);
  });
  it('Plan B: videos and photos yes, BTS no', () => {
    expect(canAccess(B, false, 'photo', true).allowed).toBe(true);
    expect(canAccess(B, false, 'bts', true).allowed).toBe(false);
  });
  it('Plan C: everything', () => {
    for (const t of ['video', 'photo', 'bts'] as const) expect(canAccess(C, false, t, true).allowed).toBe(true);
  });
  it('a purchase unlocks the item without any plan, or on a lower plan', () => {
    expect(canAccess(null, true, 'photo', true)).toEqual({ allowed: true, reason: 'purchased' });
    expect(canAccess(A, true, 'bts', true).allowed).toBe(true);
  });
});
