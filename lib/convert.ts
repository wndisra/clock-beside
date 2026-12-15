import { formatOffset, partsInTimeZone } from './civil';
import { hour12Option, type ClockStyle } from './settings';
import { describeZone, displayToken, zoneLine } from './zones';
import type { ParsedDateTime } from './parse-datetime';

export type CardModel = {
  time: string;
  date: string;
  zoneLine: string;
  sourceLine: string;
  copyText: string;
};

export function toCard(parsed: ParsedDateTime, targetZone: string, clock: ClockStyle, locale: string): CardModel {
  const described = describeZone(targetZone, parsed.instant);
  const time = formatZonedTime(parsed.instant, targetZone, locale, clock);
  const date = formatZonedDate(parsed.instant, targetZone, locale);
  const sourceTime = formatWallTime(parsed.hour, parsed.minute, locale, clock);
  const source = sourceLine(parsed, sourceTime, targetZone);
  const paren = [described.abbr, described.offsetLabel].filter(Boolean).join(', ');
  return {
    time,
    date,
    zoneLine: zoneLine(described),
    sourceLine: source,
    copyText: `${date}, ${time} ${described.city} time (${paren})`,
  };
}

function sourceLine(parsed: ParsedDateTime, sourceTime: string, targetZone: string): string {
  if (sameClock(parsed, targetZone)) return 'Already on this clock';
  if (parsed.assumed) {
    const name = parsed.zone.iana === 'UTC' ? 'UTC' : (parsed.zone.iana ?? parsed.zone.token);
    return `from ${sourceTime}, assumed ${name}`;
  }
  const token = displayToken(parsed.zone);
  let line = `from ${sourceTime} ${token}`;
  if (parsed.zone.ambiguous) {
    line += ` (read as ${parsed.zone.label}, ${formatOffset(parsed.zone.offsetMinutes)})`;
  }
  if (parsed.dateInferred) line += `. Date taken as today in ${token}`;
  return line;
}

function sameClock(parsed: ParsedDateTime, targetZone: string): boolean {
  let wall;
  try {
    wall = partsInTimeZone(parsed.instant, targetZone);
  } catch {
    return false;
  }
  return (
    wall.year === parsed.year &&
    wall.month === parsed.month &&
    wall.day === parsed.day &&
    wall.hour === parsed.hour &&
    wall.minute === parsed.minute
  );
}

export function formatZonedTime(instant: Date, timeZone: string, locale: string, clock: ClockStyle): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: hour12Option(clock),
  }).format(instant);
}

export function formatZonedDate(instant: Date, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(instant);
}

export function formatWallTime(hour: number, minute: number, locale: string, clock: ClockStyle): string {
  const date = new Date(Date.UTC(2026, 0, 1, hour, minute));
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    hour12: hour12Option(clock),
  }).format(date);
}

export function sampleInstant(): Date {
  return new Date('2026-12-15T08:00:00Z');
}
