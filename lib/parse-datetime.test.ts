import { describe, expect, it } from 'vitest';
import { parseDateTime } from './parse-datetime';

const now = new Date('2026-12-14T10:00:00Z');

function parse(text: string, assumeZone?: string) {
  return parseDateTime(text, { now, assumeZone: assumeZone ?? null });
}

describe('parseDateTime', () => {
  it('parses ISO timestamps with Z and numeric offsets', () => {
    expect(parse('2026-12-14T01:00:00Z')?.instant.toISOString()).toBe('2026-12-14T01:00:00.000Z');
    expect(parse('Ship at 2026-12-14T15:00:00+07:00 please')?.instant.toISOString()).toBe(
      '2026-12-14T08:00:00.000Z',
    );
    expect(parse('2026-12-14 15:00 +0700')?.instant.toISOString()).toBe('2026-12-14T08:00:00.000Z');
    expect(parse('2026-12-14T15:00:00.123Z')?.instant.toISOString()).toBe('2026-12-14T15:00:00.123Z');
  });

  it('parses RFC 2822 and month-name dates', () => {
    expect(parse('Mon, 14 Dec 2026 15:00:00 GMT')?.instant.toISOString()).toBe('2026-12-14T15:00:00.000Z');
    expect(parse('Dec 14, 2026, 3:00 PM EST')?.instant.toISOString()).toBe('2026-12-14T20:00:00.000Z');
    expect(parse('14 Dec 2026 15:00 UTC')?.instant.toISOString()).toBe('2026-12-14T15:00:00.000Z');
    expect(parse('December 14, 2026 at 3:00 PM PT')?.zone.iana).toBe('America/Los_Angeles');
  });

  it('keeps EST at UTC−5 in July and lets IANA follow daylight time', () => {
    const est = parse('July 14, 2026, 3:00 PM EST');
    expect(est?.instant.toISOString()).toBe('2026-07-14T20:00:00.000Z');
    expect(est?.zone.offsetMinutes).toBe(-300);
    const eastern = parse('July 14, 2026, 3:00 PM America/New_York');
    expect(eastern?.instant.toISOString()).toBe('2026-07-14T19:00:00.000Z');
    expect(eastern?.zone.offsetMinutes).toBe(-240);
  });

  it('marks ambiguous abbreviations', () => {
    expect(parse('Dec 14, 2026, 3:00 PM CST')?.zone).toMatchObject({
      ambiguous: true,
      label: 'US Central',
      offsetMinutes: -360,
    });
    expect(parse('Dec 14, 2026, 3:00 PM IST')?.zone).toMatchObject({
      ambiguous: true,
      label: 'India',
      offsetMinutes: 330,
    });
    expect(parse('Dec 14, 2026, 3:00 PM BST')?.zone).toMatchObject({
      ambiguous: true,
      label: 'Britain',
      offsetMinutes: 60,
    });
  });

  it('infers today in the source zone when the date is missing', () => {
    const hit = parse('3:00 PM WIB');
    expect(hit?.dateInferred).toBe(true);
    expect(hit?.year).toBe(2026);
    expect(hit?.month).toBe(12);
    expect(hit?.day).toBe(14);
    expect(hit?.instant.toISOString()).toBe('2026-12-14T08:00:00.000Z');
  });

  it('accepts an unambiguous numeric date and skips an ambiguous one', () => {
    expect(parse('14/12/2026 15:00 UTC')?.instant.toISOString()).toBe('2026-12-14T15:00:00.000Z');
    expect(parse('01/13/2026 15:00 UTC')?.instant.toISOString()).toBe('2026-01-13T15:00:00.000Z');
    expect(parse('12/14/2026 3:00 PM EST')?.instant.toISOString()).toBe('2026-12-14T20:00:00.000Z');
    expect(parse('02/03/2026 3:00 PM EST')).toBeNull();
  });

  it('ignores zoneless text unless a source zone is assumed', () => {
    expect(parse('Dec 14, 2026, 3:00 PM')).toBeNull();
    expect(parse('3:00')).toBeNull();
    const assumed = parse('3:00 PM', 'UTC');
    expect(assumed?.assumed).toBe(true);
    expect(assumed?.instant.toISOString()).toBe('2026-12-14T15:00:00.000Z');
    const jakarta = parse('3:00 PM', 'Asia/Jakarta');
    expect(jakarta?.instant.toISOString()).toBe('2026-12-14T08:00:00.000Z');
  });

  it('parses a clock range, sharing one meridian and a yearless month-day', () => {
    const hit = parse('Dec 1, 02:00-02:45p.m. EST');
    expect(hit?.yearInferred).toBe(true);
    expect(hit?.dateInferred).toBe(false);
    expect(hit?.year).toBe(2026);
    expect(hit?.month).toBe(12);
    expect(hit?.day).toBe(1);
    expect(hit?.hour).toBe(14);
    expect(hit?.minute).toBe(0);
    expect(hit?.instant.toISOString()).toBe('2026-12-01T19:00:00.000Z');
    expect(hit?.end?.hour).toBe(14);
    expect(hit?.end?.minute).toBe(45);
    expect(hit?.end?.day).toBe(1);
    expect(hit?.end?.instant.toISOString()).toBe('2026-12-01T19:45:00.000Z');
  });

  it('accepts an explicit year, en dash, the word to, and a day-first month', () => {
    const explicit = parse('Dec 1, 2026, 02:00-02:45 p.m. EST');
    expect(explicit?.yearInferred).toBe(false);
    expect(explicit?.instant.toISOString()).toBe('2026-12-01T19:00:00.000Z');
    expect(explicit?.end?.instant.toISOString()).toBe('2026-12-01T19:45:00.000Z');
    expect(parse('Dec 1, 2026, 2:00–2:45 PM EST')?.end?.instant.toISOString()).toBe('2026-12-01T19:45:00.000Z');
    expect(parse('1 Dec, 2:00 PM to 2:45 PM EST')?.end?.instant.toISOString()).toBe('2026-12-01T19:45:00.000Z');
    expect(parse('Dec 1st, 02:00-02:45p.m. EST')?.day).toBe(1);
  });

  it('flips a single meridian so the range moves forward, and rolls the end to the next day', () => {
    const flipped = parse('Dec 14, 2026, 11:00-1:00 p.m. EST');
    expect(flipped?.hour).toBe(11);
    expect(flipped?.end?.hour).toBe(13);
    expect(flipped?.end?.day).toBe(14);
    expect(flipped?.instant.toISOString()).toBe('2026-12-14T16:00:00.000Z');
    expect(flipped?.end?.instant.toISOString()).toBe('2026-12-14T18:00:00.000Z');

    const overnight = parse('Dec 1, 2026, 11:00 p.m.-12:30 a.m. EST');
    expect(overnight?.hour).toBe(23);
    expect(overnight?.end?.day).toBe(2);
    expect(overnight?.end?.hour).toBe(0);
    expect(overnight?.end?.minute).toBe(30);
    expect(overnight?.end?.instant.toISOString()).toBe('2026-12-02T05:30:00.000Z');

    const hours = parse('Dec 14, 2026, 23:00-00:30 UTC');
    expect(hours?.end?.day).toBe(15);
    expect(hours?.end?.hour).toBe(0);
    expect(hours?.end?.minute).toBe(30);
  });

  it('parses an ISO slash interval and leaves a single ISO timestamp alone', () => {
    const range = parse('2026-12-01T19:00:00Z/2026-12-01T19:45:00Z');
    expect(range?.instant.toISOString()).toBe('2026-12-01T19:00:00.000Z');
    expect(range?.end?.instant.toISOString()).toBe('2026-12-01T19:45:00.000Z');
    expect(range?.yearInferred).toBe(false);
    expect(parse('2026-12-14T01:00:00Z')?.end).toBeUndefined();
  });

  it('does not invent a range from extra times, a second zone, a zero-length span, or a clock glued to a month', () => {
    const extra = parse('3:00 or 4:00-5:00 PM EST');
    expect(extra?.end).toBeUndefined();
    expect(extra?.hour).toBe(17);
    const zones = parse('2:00-3:00 EST PST');
    expect(zones?.end).toBeUndefined();
    expect(zones?.hour).toBe(3);
    expect(zones?.zone.token).toBe('PST');
    const zero = parse('Dec 14, 2026, 2:00 PM-2:00 PM EST');
    expect(zero?.end).toBeUndefined();
    expect(zero?.hour).toBe(14);
    const may = parse('May 3:00 PM EST');
    expect(may?.dateInferred).toBe(true);
    expect(may?.day).toBe(14);
    expect(may?.hour).toBe(15);
    expect(parse('Dec 1, 02:00-02:45p.m.')).toBeNull();
  });

  it('stays quiet on ordinary text, date-only text, and invalid timestamps', () => {
    expect(parse('The license is $49.00 for version 2.0')).toBeNull();
    expect(parse('ticket number is 4815162342')).toBeNull();
    expect(parse('Call 555-123-4567')).toBeNull();
    expect(parse('Dec 14, 2026')).toBeNull();
    expect(parse('version 2:00')).toBeNull();
    expect(parse('hello')).toBeNull();
    expect(parse('2026-13-14T08:00:00Z')).toBeNull();
    expect(parse(`${'a'.repeat(170)} 3:00 PM EST`)).toBeNull();
  });
});
