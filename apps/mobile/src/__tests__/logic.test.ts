import { describe, expect, it } from 'vitest';
import { compact, duration, rupees, timeLeft } from '../format';
import { localizeUrls } from '../url';

describe('mobile helpers', () => {
  it('formats money and time like the web app', () => {
    expect(rupees(29900)).toBe('₹299');
    expect(duration(7380)).toBe('2h 03m');
    expect(duration(31)).toBe('31s');
    expect(timeLeft(600, 60)).toBe('9 min left');
    expect(compact(1500)).toBe('1.5K');
  });
  it('points media links at the address the phone can reach', () => {
    const d = { items: [{ thumbnailUrl: 'http://localhost:4000/media/file?key=a&sig=1' }], n: 3 };
    const out = localizeUrls(d, 'http://192.168.1.5:4000');
    expect(out.items[0]!.thumbnailUrl).toBe('http://192.168.1.5:4000/media/file?key=a&sig=1');
    expect(out.n).toBe(3);
    expect(localizeUrls(d, 'http://localhost:4000')).toEqual(d);
    expect(localizeUrls(null, 'http://x')).toBeNull();
  });
});
