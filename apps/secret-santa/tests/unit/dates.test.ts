import { describe, expect, it } from 'vitest';
import { formatRelativeTime, formatTimestamp } from '@/utils/validation';

const ago = (minutes: number) => Date.now() - minutes * 60_000;

describe('dates in the chosen language', () => {
  it.each([
    ['en', 'now', '5 minutes ago', '2 hours ago', '3 days ago'],
    ['de', 'jetzt', 'vor 5 Minuten', 'vor 2 Stunden', 'vor 3 Tagen'],
    ['hr', 'sad', 'prije 5 minuta', 'prije 2 sata', 'prije 3 dana'],
  ])('%s', (language, now, minutes, hours, days) => {
    expect(formatRelativeTime(ago(0.5), language)).toBe(now);
    expect(formatRelativeTime(ago(5), language)).toBe(minutes);
    expect(formatRelativeTime(ago(120), language)).toBe(hours);
    expect(formatRelativeTime(ago(3 * 1440), language)).toBe(days);
  });

  it('names the month in the chosen language', () => {
    const time = new Date('2025-12-25T12:00:00').getTime();
    expect(formatTimestamp(time, 'en')).toMatch(/Dec.*25.*2025/);
    expect(formatTimestamp(time, 'de')).toMatch(/25.*Dez.*2025/);
    expect(formatTimestamp(time, 'hr')).toMatch(/25.*pro.*2025/);
  });
});
