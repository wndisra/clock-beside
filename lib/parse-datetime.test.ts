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
