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
  const paren = [described.abbr, described.offsetLabel].filter(Boolean).join(', ');
  const end = parsed.end;
  const time = end
    ? formatSpanTime(parsed.instant, end.instant, targetZone, locale, clock)
    : formatZonedTime(parsed.instant, targetZone, locale, clock);
  const date = end
    ? formatSpanDate(parsed.instant, end.instant, targetZone, locale)
    : formatZonedDate(parsed.instant, targetZone, locale);
  const sourceTime = end
    ? formatSpanTime(wallInstant(parsed.hour, parsed.minute), wallInstant(end.hour, end.minute), 'UTC', locale, clock)
    : formatWallTime(parsed.hour, parsed.minute, locale, clock);
  return {
    time,
    date,
    zoneLine: zoneLine(described),
    sourceLine: sourceLine(parsed, sourceTime, targetZone),
    copyText: end
      ? spanCopy(parsed, targetZone, locale, clock, time, described.city, paren)
      : `${date}, ${time} ${described.city} time (${paren})`,
  };
}

function spanCopy(
  parsed: ParsedDateTime,
  targetZone: string,
  locale: string,
  clock: ClockStyle,
  time: string,
  city: string,
  paren: string,
): string {
  const end = parsed.end;
  if (!end) return '';
  const startDate = formatZonedDate(parsed.instant, targetZone, locale);
  const endDate = formatZonedDate(end.instant, targetZone, locale);
  if (startDate === endDate) return `${startDate}, ${time} ${city} time (${paren})`;
  const startTime = formatZonedTime(parsed.instant, targetZone, locale, clock);
  const endTime = formatZonedTime(end.instant, targetZone, locale, clock);
  return `${startDate}, ${startTime} – ${endDate}, ${endTime} ${city} time (${paren})`;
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
  else if (parsed.yearInferred) line += `. Year taken as ${parsed.year}`;
  return line;
}

function sameClock(parsed: ParsedDateTime, targetZone: string): boolean {
  if (!matchesWall(parsed.instant, targetZone, parsed)) return false;
  if (!parsed.end) return true;
  return matchesWall(parsed.end.instant, targetZone, parsed.end);
}

function matchesWall(
  instant: Date,
  targetZone: string,
  wall: { year: number; month: number; day: number; hour: number; minute: number },
): boolean {
  try {
    const parts = partsInTimeZone(instant, targetZone);
    return (
      parts.year === wall.year &&
      parts.month === wall.month &&
      parts.day === wall.day &&
      parts.hour === wall.hour &&
      parts.minute === wall.minute
    );
  } catch {
    return false;
  }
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
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    hour12: hour12Option(clock),
  }).format(wallInstant(hour, minute));
}

function wallInstant(hour: number, minute: number): Date {
  return new Date(Date.UTC(2026, 0, 1, hour, minute));
}

type TimePieces = { time: string; dayPeriod?: string; periodFirst: boolean };

function formatSpanTime(start: Date, end: Date, timeZone: string, locale: string, clock: ClockStyle): string {
  const left = timePieces(start, timeZone, locale, clock);
  const right = timePieces(end, timeZone, locale, clock);
  const dash = ' – ';
  if (left.dayPeriod && left.dayPeriod === right.dayPeriod && left.periodFirst === right.periodFirst) {
    return left.periodFirst
      ? `${left.dayPeriod} ${left.time}${dash}${right.time}`
      : `${left.time}${dash}${right.time} ${left.dayPeriod}`;
  }
  return `${fullTime(left)}${dash}${fullTime(right)}`;
}

function formatSpanDate(start: Date, end: Date, timeZone: string, locale: string): string {
  let startParts;
  let endParts;
  try {
    startParts = partsInTimeZone(start, timeZone);
    endParts = partsInTimeZone(end, timeZone);
  } catch {
    return formatZonedDate(start, timeZone, locale);
  }
  const sameDay =
    startParts.year === endParts.year && startParts.month === endParts.month && startParts.day === endParts.day;
  if (sameDay) return formatZonedDate(start, timeZone, locale);
  const startText =
    startParts.year === endParts.year
      ? formatZonedDateWithoutYear(start, timeZone, locale)
      : formatZonedDate(start, timeZone, locale);
  return `${startText} – ${formatZonedDate(end, timeZone, locale)}`;
}

function formatZonedDateWithoutYear(instant: Date, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(instant);
}

function timePieces(instant: Date, timeZone: string, locale: string, clock: ClockStyle): TimePieces {
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: hour12Option(clock),
  }).formatToParts(instant);
  const bits: string[] = [];
  let period: string | undefined;
  let periodIndex = -1;
  for (const part of parts) {
    if (part.type === 'dayPeriod') {
      period = part.value;
      periodIndex = bits.length;
      continue;
    }
    bits.push(part.value);
  }
  return { time: bits.join('').trim(), dayPeriod: period, periodFirst: periodIndex === 0 };
}

function fullTime(pieces: TimePieces): string {
  if (!pieces.dayPeriod) return pieces.time;
  return pieces.periodFirst ? `${pieces.dayPeriod} ${pieces.time}` : `${pieces.time} ${pieces.dayPeriod}`;
}

export function sampleInstant(): Date {
  return new Date('2026-12-15T08:00:00Z');
}
