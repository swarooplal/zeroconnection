import { describe, expect, it } from 'vitest';
import { duration, fromLocalInput, rupees, rupeesToPaise, toLocalInput } from '../format';

describe('rupeesToPaise', () => {
  it.each([['49', 4900], ['49.5', 4950], ['49.50', 4950], ['1,299', 129900], [' 10 ', 1000], ['0.10', null], ['1', 100], ['100000', 10_000_000]])('%s -> %s', (i, o) => expect(rupeesToPaise(i as string)).toBe(o));
  it.each(['', 'abc', '-5', '0', '49.999', '1e3', '100001', '49.', '.5', '₹49'])('rejects %j', (i) => expect(rupeesToPaise(i)).toBeNull());
  it('never produces floating point drift', () => {
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('0.29')).toBeNull(); // below ₹1 minimum
    expect(rupeesToPaise('1.15')).toBe(115);
  });
});
describe('rupees', () => {
  it('formats paise', () => {
    expect(rupees(4900)).toBe('₹49');
    expect(rupees(4950)).toBe('₹49.50');
    expect(rupees(12345600)).toBe('₹1,23,456');
    expect(rupees(0)).toBe('₹0');
    expect(rupees(null)).toBe('—');
  });
});
describe('duration', () => {
  it('formats', () => {
    expect(duration(0)).toBe('—');
    expect(duration(65)).toBe('1:05');
    expect(duration(3725)).toBe('1h 2m');
  });
});
describe('datetime-local round trip', () => {
  it('keeps the same instant to the minute', () => {
    const iso = '2026-03-04T10:30:00.000Z';
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
  });
});
