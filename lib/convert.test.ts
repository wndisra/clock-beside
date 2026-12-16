import { describe, expect, it } from 'vitest';
import { toCard } from './convert';
import { parseDateTime } from './parse-datetime';

const now = new Date('2026-12-14T10:00:00Z');

function card(text: string, zone: string, clock: 'locale' | 'h12' | 'h24' = 'locale') {
  const parsed = parseDateTime(text, { now, assumeZone: null });
  if (!parsed) throw new Error(`did not parse: ${text}`);
  return toCard(parsed, zone, clock, 'en-US');
}

describe('toCard', () => {
  it('converts 3:00 PM EST into Jakarta time', () => {
    const model = card('Dec 14, 2026, 3:00 PM EST', 'Asia/Jakarta');
    expect(model.time).toBe('3:00 AM');
    expect(model.date).toBe('Tue, Dec 15, 2026');
    expect(model.zoneLine).toBe('Jakarta · WIB · UTC+7');
    expect(model.sourceLine).toBe('from 3:00 PM EST');
    expect(model.copyText).toBe('Tue, Dec 15, 2026, 3:00 AM Jakarta time (WIB, UTC+7)');
  });

  it('says when the highlight is already on this clock', () => {
    const model = card('Dec 14, 2026, 3:00 PM EST', 'America/New_York');
    expect(model.time).toBe('3:00 PM');
    expect(model.sourceLine).toBe('Already on this clock');
    expect(model.zoneLine).toBe('New York · EST · UTC−5');
  });

  it('does not shift a written EST into EDT', () => {
    const parsed = parseDateTime('July 14, 2026, 3:00 PM EST', { now, assumeZone: null });
    const model = toCard(parsed!, 'America/New_York', 'locale', 'en-US');
    expect(model.time).toBe('4:00 PM');
    expect(model.zoneLine).toBe('New York · EDT · UTC−4');
    expect(model.sourceLine).toBe('from 3:00 PM EST');
  });

  it('names the assumption for ambiguous abbreviations', () => {
    const model = card('Dec 14, 2026, 3:00 PM CST', 'Asia/Jakarta');
    expect(model.sourceLine).toBe('from 3:00 PM CST (read as US Central, UTC−6)');
  });

  it('notes when the date was taken as today', () => {
    const model = card('3:00 PM EST', 'Asia/Jakarta');
    expect(model.sourceLine).toBe('from 3:00 PM EST. Date taken as today in EST');
  });

  it('formats a 24-hour clock', () => {
    const model = card('Dec 14, 2026, 3:00 PM EST', 'Asia/Jakarta', 'h24');
    expect(model.time).toBe('03:00');
  });

  it('converts a yearless afternoon range into the next Jakarta morning', () => {
    const model = card('Dec 1, 02:00-02:45p.m. EST', 'Asia/Jakarta');
    expect(model.time).toBe('2:00 – 2:45 AM');
    expect(model.date).toBe('Wed, Dec 2, 2026');
    expect(model.zoneLine).toBe('Jakarta · WIB · UTC+7');
    expect(model.sourceLine).toBe('from 2:00 – 2:45 PM EST. Year taken as 2026');
    expect(model.copyText).toBe('Wed, Dec 2, 2026, 2:00 – 2:45 AM Jakarta time (WIB, UTC+7)');
  });

  it('keeps a range on one target day and names both dates when it crosses midnight', () => {
    const sameDay = card('Dec 14, 2026, 3:00-3:45 PM EST', 'Asia/Jakarta');
    expect(sameDay.time).toBe('3:00 – 3:45 AM');
    expect(sameDay.date).toBe('Tue, Dec 15, 2026');
    expect(sameDay.sourceLine).toBe('from 3:00 – 3:45 PM EST');
    expect(sameDay.copyText).toBe('Tue, Dec 15, 2026, 3:00 – 3:45 AM Jakarta time (WIB, UTC+7)');

    const overnight = card('Dec 14, 2026, 11:30 AM-12:15 PM EST', 'Asia/Jakarta');
    expect(overnight.time).toBe('11:30 PM – 12:15 AM');
    expect(overnight.date).toBe('Mon, Dec 14 – Tue, Dec 15, 2026');
    expect(overnight.sourceLine).toBe('from 11:30 AM – 12:15 PM EST');
    expect(overnight.copyText).toBe(
      'Mon, Dec 14, 2026, 11:30 PM – Tue, Dec 15, 2026, 12:15 AM Jakarta time (WIB, UTC+7)',
    );

    const newYear = card('Dec 31, 2026, 11:30 AM-12:30 PM EST', 'Asia/Jakarta');
    expect(newYear.date).toBe('Thu, Dec 31, 2026 – Fri, Jan 1, 2027');
  });

  it('formats a range on a 24-hour clock, on this clock, and with an ambiguous abbreviation', () => {
    const hours = card('Dec 1, 02:00-02:45p.m. EST', 'Asia/Jakarta', 'h24');
    expect(hours.time).toBe('02:00 – 02:45');
    const here = card('Dec 14, 2026, 3:00-3:45 PM EST', 'America/New_York');
    expect(here.time).toBe('3:00 – 3:45 PM');
    expect(here.date).toBe('Mon, Dec 14, 2026');
    expect(here.sourceLine).toBe('Already on this clock');
    expect(here.zoneLine).toBe('New York · EST · UTC−5');
    const cst = card('Dec 14, 2026, 3:00-3:45 PM CST', 'Asia/Jakarta');
    expect(cst.sourceLine).toBe('from 3:00 – 3:45 PM CST (read as US Central, UTC−6)');
  });
});
