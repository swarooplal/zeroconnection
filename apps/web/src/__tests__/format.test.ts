import { describe, expect, it } from 'vitest';
import { ago, compact, duration, rupees, timeLeft } from '../format';

describe('format', () => {
  it('rupees from paise', () => { expect(rupees(19900)).toBe('₹199'); expect(rupees(4950)).toBe('₹49.5'); expect(rupees(12345600)).toBe('₹1,23,456'); });
  it('duration', () => { expect(duration(8040)).toBe('2h 14m'); expect(duration(7380)).toBe('2h 03m'); expect(duration(600)).toBe('10m'); expect(duration(45)).toBe('45s'); expect(duration(0)).toBe(''); });
  it('time left never shows zero', () => { expect(timeLeft(6000, 5990)).toBe('1 min left'); expect(timeLeft(8000, 3000)).toBe('1h 23m left'); });
  it('ago', () => { const now = Date.parse('2026-01-10T12:00:00Z'); expect(ago('2026-01-10T11:59:50Z', now)).toBe('now'); expect(ago('2026-01-10T11:30:00Z', now)).toBe('30m'); expect(ago('2026-01-10T09:00:00Z', now)).toBe('3h'); expect(ago('2026-01-08T12:00:00Z', now)).toBe('2d'); });
  it('compact counts', () => { expect(compact(999)).toBe('999'); expect(compact(1500)).toBe('1.5K'); expect(compact(2000000)).toBe('2M'); });
});
