import { instantFromOffset, instantFromTimeZone, isValidYmd, wallFromOffset, partsInTimeZone } from './civil';
import { zoneFromAbbreviation, zoneFromIana, zoneFromOffset, type SourceZone } from './zones';

export type ParsedEnd = {
  instant: Date;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export type ParsedDateTime = {
  instant: Date;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  zone: SourceZone;
  dateInferred: boolean;
  yearInferred: boolean;
  assumed: boolean;
  end?: ParsedEnd;
};

export type ParseOptions = {
  now: Date;
  assumeZone?: string | null;
};

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const MONTH =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

const GATE =
  /\d{4}-\d{2}-\d{2}|[+\-−]\d{2}:?\d{2}|\d{1,2}:\d{2}|[A-Za-z]{2,}\/[A-Za-z]|\b(?:utc|gmt|ut|aest|aedt|acst|pst|pdt|est|edt|cst|cdt|mst|mdt|akst|akdt|hst|ist|jst|kst|cet|cest|bst|sgt|hkt|pht|wib|wita|wit|nzst|nzdt|et|ct|mt|pt)\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;

type FoundZone = { start: number; end: number; zone: SourceZone };
type Meridian = 'a' | 'p';
type FoundTime = {
  start: number;
  end: number;
  minute: number;
  second: number;
  /** Hour as written: 1–12 with a meridian, otherwise 0–23. */
  clockHour: number;
  meridian?: Meridian;
};
type FoundDate = { year: number | null; month: number; day: number };
type Clock = { hour: number; minute: number; second: number };
type PlacedDate = {
  year: number;
  month: number;
  day: number;
  dateInferred: boolean;
  yearInferred: boolean;
};

const ISO_STAMP =
  /(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d+))?\s*(Z|[+\-−]\d{2}:?\d{2})/i;

export function parseDateTime(raw: string, options: ParseOptions): ParsedDateTime | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 180) return null;
  const text = trimmed.replace(/\s+/g, ' ');
  if (!GATE.test(text) && !options.assumeZone) return null;

  const isoLike = /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text);
  const iso = parseIso(text);
  if (isoLike) return iso;
  return parseLoose(text, options);
}

function parseIso(text: string): ParsedDateTime | null {
  const ranged = parseIsoRange(text);
  if (ranged) return ranged;
  const match = new RegExp(`\\b${ISO_STAMP.source}\\b`, 'i').exec(text);
  if (!match) return null;
  return parsedFromIsoMatch(match);
}

function parseIsoRange(text: string): ParsedDateTime | null {
  const matches = [...text.matchAll(new RegExp(`\\b${ISO_STAMP.source}\\b`, 'gi'))];
  if (matches.length !== 2) return null;
  const first = matches[0];
  const second = matches[1];
  if (!first || !second || first.index == null || second.index == null) return null;
  const between = text.slice(first.index + first[0].length, second.index);
  if (!/^\s*\/\s*$/.test(between)) return null;
  const start = parsedFromIsoMatch(first);
  const end = parsedFromIsoMatch(second);
  if (!start || !end) return null;
  if (start.zone.offsetMinutes !== end.zone.offsetMinutes) return null;
  if (end.instant.getTime() <= start.instant.getTime()) return null;
  return {
    ...start,
    end: {
      instant: end.instant,
      year: end.year,
      month: end.month,
      day: end.day,
      hour: end.hour,
      minute: end.minute,
    },
  };
}

function parsedFromIsoMatch(match: RegExpMatchArray): ParsedDateTime | null {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  const millis = match[7] ? Number(match[7].padEnd(3, '0').slice(0, 3)) : 0;
  const suffix = match[8];
  if (!suffix || !isValidYmd(year, month, day) || !validHms(hour, minute, second, false)) return null;
  const zone = zoneFromIsoSuffix(suffix);
  if (!zone) return null;
  const instant = instantFromOffset(year, month, day, hour, minute, second, zone.offsetMinutes);
  if (millis) instant.setUTCMilliseconds(millis);
  return {
    instant,
    year,
    month,
    day,
    hour,
    minute,
    zone,
    dateInferred: false,
    yearInferred: false,
    assumed: false,
  };
}

function zoneFromIsoSuffix(suffix: string): SourceZone | null {
  if (/^z$/i.test(suffix)) return zoneFromOffset(0, 'UTC');
  const match = /^([+\-−])(\d{2}):?(\d{2})$/.exec(suffix);
  if (!match) return null;
  const sign = match[1] === '+' ? 1 : -1;
  const minutes = sign * (Number(match[2]) * 60 + Number(match[3]));
  if (Math.abs(minutes) > 14 * 60) return null;
  const hours = Number(match[2]);
  const mins = Number(match[3]);
  const token = `UTC${sign < 0 ? '−' : '+'}${hours}${mins ? `:${String(mins).padStart(2, '0')}` : ''}`;
  return zoneFromOffset(minutes, token);
}

function parseLoose(text: string, options: ParseOptions): ParsedDateTime | null {
  const zones = collectZones(text, options.now);
  const zoneHit = dominant(zones);
  const assumed = !zoneHit && Boolean(options.assumeZone);
  const zone = zoneHit?.zone ?? (options.assumeZone ? zoneFromIana(options.assumeZone, options.now) : null);
  if (!zone) return null;

  const times = findTimes(text);
  const dateHit = findDate(text);
  if (dateHit === 'ambiguous') return null;
  const placed = placeDate(dateHit, options.now, zone);
  if (!placed) return null;

  if (!conflictingZones(zones)) {
    const pair = rangePair(times, text);
    if (pair) {
      const clocks = resolveRangeClocks(pair[0], pair[1]);
      if (clocks && !clocks.same) {
        const parsed = buildParsed(placed, clocks.start, { clock: clocks.end, nextDay: clocks.nextDay }, zone, assumed);
        if (parsed?.end && parsed.end.instant.getTime() > parsed.instant.getTime()) return parsed;
      }
    }
  }

  const time = pickTime(times, zoneHit?.start ?? text.length);
  if (!time) return null;
  const hour = to24(time.clockHour, meridianText(time.meridian));
  if (hour == null) return null;
  return buildParsed(placed, { hour, minute: time.minute, second: time.second }, null, zone, assumed);
}

function placeDate(dateHit: FoundDate | null, now: Date, zone: SourceZone): PlacedDate | null {
  if (!dateHit) {
    const today = todayInZone(now, zone);
    if (!isValidYmd(today.year, today.month, today.day)) return null;
    return { ...today, dateInferred: true, yearInferred: false };
  }
  if (dateHit.year == null) {
    const today = todayInZone(now, zone);
    if (!isValidYmd(today.year, dateHit.month, dateHit.day)) return null;
    return {
      year: today.year,
      month: dateHit.month,
      day: dateHit.day,
      dateInferred: false,
      yearInferred: true,
    };
  }
  if (!isValidYmd(dateHit.year, dateHit.month, dateHit.day)) return null;
  return {
    year: dateHit.year,
    month: dateHit.month,
    day: dateHit.day,
    dateInferred: false,
    yearInferred: false,
  };
}

function buildParsed(
  date: PlacedDate,
  start: Clock,
  end: { clock: Clock; nextDay: boolean } | null,
  zone: SourceZone,
  assumed: boolean,
): ParsedDateTime | null {
  const instant = instantInZone(date, start, zone);
  const resolved = resolveZone(zone, instant);
  if (!resolved) return null;

  let endFields: ParsedEnd | undefined;
  if (end) {
    const endDate = end.nextDay ? addDays(date, 1) : date;
    if (!isValidYmd(endDate.year, endDate.month, endDate.day)) return null;
    const endInstant = instantInZone(endDate, end.clock, zone);
    if (endInstant.getTime() <= instant.getTime()) return null;
    endFields = {
      instant: endInstant,
      year: endDate.year,
      month: endDate.month,
      day: endDate.day,
      hour: end.clock.hour,
      minute: end.clock.minute,
    };
  }

  const parsed: ParsedDateTime = {
    instant,
    year: date.year,
    month: date.month,
    day: date.day,
    hour: start.hour,
    minute: start.minute,
    zone: resolved,
    dateInferred: date.dateInferred,
    yearInferred: date.yearInferred,
    assumed,
  };
  if (endFields) parsed.end = endFields;
  return parsed;
}

function instantInZone(date: { year: number; month: number; day: number }, time: Clock, zone: SourceZone): Date {
  if (zone.kind === 'iana' && zone.iana) {
    return instantFromTimeZone(date.year, date.month, date.day, time.hour, time.minute, time.second, zone.iana);
  }
  return instantFromOffset(
    date.year,
    date.month,
    date.day,
    time.hour,
    time.minute,
    time.second,
    zone.offsetMinutes,
  );
}

function resolveZone(zone: SourceZone, instant: Date): SourceZone | null {
  const resolved = zone.kind === 'iana' && zone.iana ? zoneFromIana(zone.iana, instant) : zone;
  if (!resolved) return null;
  if (zone.kind === 'iana' && !zone.token.includes('/')) {
    resolved.token = zone.token;
    resolved.label = zone.label;
  }
  return resolved;
}

function addDays(
  date: { year: number; month: number; day: number },
  days: number,
): { year: number; month: number; day: number } {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

function todayInZone(now: Date, zone: SourceZone): { year: number; month: number; day: number } {
  if (zone.kind === 'iana' && zone.iana) {
    const wall = partsInTimeZone(now, zone.iana);
    return { year: wall.year, month: wall.month, day: wall.day };
  }
  const wall = wallFromOffset(now, zone.offsetMinutes);
  return { year: wall.year, month: wall.month, day: wall.day };
}

function collectZones(text: string, instant: Date): FoundZone[] {
  const hits: FoundZone[] = [];

  const offsetRe = /\b(?:UTC|GMT)\s*([+\-−])\s*(\d{1,2})(?::(\d{2}))?\b/gi;
  for (const match of text.matchAll(offsetRe)) {
    const sign = match[1] === '+' ? 1 : -1;
    const minutes = sign * (Number(match[2]) * 60 + (match[3] ? Number(match[3]) : 0));
    if (Math.abs(minutes) > 14 * 60) continue;
    const hours = Number(match[2]);
    const mins = match[3] ? Number(match[3]) : 0;
    const token = `UTC${sign < 0 ? '−' : '+'}${hours}${mins ? `:${String(mins).padStart(2, '0')}` : ''}`;
    const start = match.index ?? 0;
    hits.push({ start, end: start + match[0].length, zone: zoneFromOffset(minutes, token) });
  }

  const ianaRe = /\b([A-Za-z]{2,}(?:\/[A-Za-z0-9_+-]+){1,2})\b/g;
  for (const match of text.matchAll(ianaRe)) {
    const written = match[1];
    if (!written) continue;
    const zone = zoneFromIana(written, instant);
    if (!zone) continue;
    const canonical = canonicalIana(written);
    if (canonical) zone.iana = canonical;
    zone.token = canonical ?? written;
    const start = match.index ?? 0;
    hits.push({ start, end: start + match[0].length, zone });
  }

  const zRe = /(\d:\d{2}(?::\d{2})?)\s*Z\b/gi;
  for (const match of text.matchAll(zRe)) {
    const timePart = match[1];
    if (!timePart) continue;
    const start = (match.index ?? 0) + timePart.length;
    const end = start + match[0].length - timePart.length;
    hits.push({ start, end, zone: zoneFromOffset(0, 'UTC') });
  }

  const tokens = [...abbreviationKeys()].sort((a, b) => b.length - a.length);
  const abbrRe = new RegExp(`\\b(${tokens.join('|')})\\b`, 'gi');
  for (const match of text.matchAll(abbrRe)) {
    const token = match[1];
    if (!token) continue;
    const zone = zoneFromAbbreviation(token, instant);
    if (!zone) continue;
    const start = match.index ?? 0;
    hits.push({ start, end: start + match[0].length, zone });
  }

  return keptZones(hits);
}

function conflictingZones(zones: FoundZone[]): boolean {
  if (zones.length < 2) return false;
  const signature = (zone: SourceZone) =>
    `${zone.kind}|${zone.offsetMinutes}|${zone.iana ?? ''}|${zone.token.toUpperCase()}`;
  const first = zones[0];
  if (!first) return false;
  const baseline = signature(first.zone);
  return zones.some((hit) => signature(hit.zone) !== baseline);
}

function abbreviationKeys(): string[] {
  return [
    'AEDT',
    'AEST',
    'ACST',
    'AKDT',
    'AKST',
    'NZDT',
    'NZST',
    'CEST',
    'WITA',
    'CDT',
    'CST',
    'EDT',
    'EST',
    'MDT',
    'MST',
    'PDT',
    'PST',
    'HST',
    'CET',
    'BST',
    'IST',
    'JST',
    'KST',
    'SGT',
    'HKT',
    'PHT',
    'WIB',
    'WIT',
    'GMT',
    'UTC',
    'UT',
    'ET',
    'CT',
    'MT',
    'PT',
  ];
}

function canonicalIana(written: string): string | null {
  const zones = ianaList();
  const found = zones.find((zone) => zone.toLowerCase() === written.toLowerCase());
  return found ?? null;
}

function ianaList(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  if (typeof intl.supportedValuesOf === 'function') return intl.supportedValuesOf('timeZone');
  return ['UTC'];
}

function keptZones(hits: FoundZone[]): FoundZone[] {
  const sorted = [...hits].sort((a, b) => b.end - b.start - (a.end - a.start) || b.end - a.end);
  const kept: FoundZone[] = [];
  for (const hit of sorted) {
    if (kept.some((other) => hit.start >= other.start && hit.end <= other.end)) continue;
    kept.push(hit);
  }
  return kept;
}

function dominant(hits: FoundZone[]): FoundZone | null {
  if (!hits.length) return null;
  return hits.reduce((best, hit) => (hit.end >= best.end ? hit : best));
}

function findTimes(text: string): FoundTime[] {
  const found: FoundTime[] = [];
  const clock = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?/gi;
  for (const match of text.matchAll(clock)) {
    const start = match.index ?? 0;
    if (start > 0 && /[\d:$]/.test(text[start - 1] ?? '')) continue;
    const clockHour = Number(match[1]);
    const minute = Number(match[2]);
    const second = match[3] ? Number(match[3]) : 0;
    const meridian = readMeridian(match[4]);
    const hour = to24(clockHour, meridianText(meridian));
    if (hour == null || !validHms(hour, minute, second, true)) continue;
    found.push({ start, end: start + match[0].length, clockHour, minute, second, meridian });
  }
  const spoken = /(\d{1,2})\s*([ap]\.?m\.?)/gi;
  for (const match of text.matchAll(spoken)) {
    const start = match.index ?? 0;
    if (start > 0 && text[start - 1] === ':') continue;
    if (start > 0 && /[\d$]/.test(text[start - 1] ?? '')) continue;
    if (found.some((time) => start >= time.start && start < time.end)) continue;
    const clockHour = Number(match[1]);
    const meridian = readMeridian(match[2]);
    const hour = to24(clockHour, meridianText(meridian));
    if (hour == null || !meridian) continue;
    found.push({ start, end: start + match[0].length, clockHour, minute: 0, second: 0, meridian });
  }
  return found;
}

function rangePair(times: FoundTime[], text: string): [FoundTime, FoundTime] | null {
  if (times.length !== 2) return null;
  const ordered = [...times].sort((a, b) => a.start - b.start);
  const left = ordered[0];
  const right = ordered[1];
  if (!left || !right) return null;
  const between = text.slice(left.end, right.start);
  if (!/^\s*(?:–|—|-|to)\s*$/i.test(between)) return null;
  return [left, right];
}

function resolveRangeClocks(start: FoundTime, end: FoundTime): { start: Clock; end: Clock; nextDay: boolean; same: boolean } | null {
  const hours = resolveMeridians(start, end);
  if (!hours) return null;
  const startKey = clockOrder(hours.startHour, start.minute, start.second);
  const endKey = clockOrder(hours.endHour, end.minute, end.second);
  return {
    start: { hour: hours.startHour, minute: start.minute, second: start.second },
    end: { hour: hours.endHour, minute: end.minute, second: end.second },
    nextDay: endKey < startKey,
    same: startKey === endKey,
  };
}

function resolveMeridians(start: FoundTime, end: FoundTime): { startHour: number; endHour: number } | null {
  if (start.meridian && end.meridian) {
    const startHour = to24(start.clockHour, meridianText(start.meridian));
    const endHour = to24(end.clockHour, meridianText(end.meridian));
    if (startHour == null || endHour == null) return null;
    return { startHour, endHour };
  }
  if (!start.meridian && !end.meridian) {
    if (start.clockHour > 23 || end.clockHour > 23) return null;
    return { startHour: start.clockHour, endHour: end.clockHour };
  }
  const written = start.meridian ?? end.meridian;
  if (!written) return null;
  const other: Meridian = written === 'a' ? 'p' : 'a';
  const startCopied = to24(start.clockHour, meridianText(start.meridian ?? written));
  const endCopied = to24(end.clockHour, meridianText(end.meridian ?? written));
  if (startCopied == null || endCopied == null) return null;
  if (clockOrder(startCopied, start.minute, start.second) < clockOrder(endCopied, end.minute, end.second)) {
    return { startHour: startCopied, endHour: endCopied };
  }
  if (!start.meridian) {
    const flipped = to24(start.clockHour, meridianText(other));
    if (flipped == null) return null;
    return { startHour: flipped, endHour: endCopied };
  }
  const flipped = to24(end.clockHour, meridianText(other));
  if (flipped == null) return null;
  return { startHour: startCopied, endHour: flipped };
}

function clockOrder(hour: number, minute: number, second: number): number {
  return hour * 3600 + minute * 60 + second;
}

function readMeridian(ampm: string | undefined): Meridian | undefined {
  if (!ampm) return undefined;
  return ampm.toLowerCase().startsWith('p') ? 'p' : 'a';
}

function meridianText(meridian: Meridian | undefined): string | undefined {
  if (meridian === 'p') return 'pm';
  if (meridian === 'a') return 'am';
  return undefined;
}

function pickTime(times: FoundTime[], zoneStart: number): FoundTime | null {
  if (!times.length) return null;
  const before = times.filter((time) => time.end <= zoneStart + 1);
  const pool = before.length ? before : times;
  return pool.reduce((best, time) =>
    Math.abs(time.end - zoneStart) < Math.abs(best.end - zoneStart) ? time : best,
  );
}

function findDate(text: string): FoundDate | 'ambiguous' | null {
  const monthFirst = new RegExp(`\\b(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\,?\\s+(\\d{4})\\b`, 'i');
  const monthHit = monthFirst.exec(text);
  if (monthHit) {
    const monthName = monthHit[1];
    const dayText = monthHit[2];
    const yearText = monthHit[3];
    if (!monthName || !dayText || !yearText) return null;
    const month = MONTHS[monthName.toLowerCase()];
    const day = Number(dayText);
    const year = Number(yearText);
    if (!month || !isValidYmd(year, month, day)) return null;
    return { year, month, day };
  }
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH})\\s+(\\d{4})\\b`, 'i');
  const dayHit = dayFirst.exec(text);
  if (dayHit) {
    const dayText = dayHit[1];
    const monthName = dayHit[2];
    const yearText = dayHit[3];
    if (!dayText || !monthName || !yearText) return null;
    const day = Number(dayText);
    const month = MONTHS[monthName.toLowerCase()];
    const year = Number(yearText);
    if (!month || !isValidYmd(year, month, day)) return null;
    return { year, month, day };
  }
  const monthLoose = new RegExp(`\\b(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, 'i');
  const monthLooseHit = monthLoose.exec(text);
  if (monthLooseHit) {
    const monthName = monthLooseHit[1];
    const dayText = monthLooseHit[2];
    if (!monthName || !dayText) return null;
    const loose = monthDay(monthName, dayText);
    if (loose) return loose;
  }
  const dayLoose = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH})\\b`, 'i');
  const dayLooseHit = dayLoose.exec(text);
  if (dayLooseHit) {
    const dayText = dayLooseHit[1];
    const monthName = dayLooseHit[2];
    if (!dayText || !monthName) return null;
    const loose = monthDay(monthName, dayText);
    if (loose) return loose;
  }
  const numeric = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/.exec(text);
  if (!numeric) return null;
  const first = Number(numeric[1]);
  const second = Number(numeric[2]);
  const year = Number(numeric[3]);
  if (first > 12 && second <= 12) {
    return isValidYmd(year, second, first) ? { year, month: second, day: first } : null;
  }
  if (second > 12 && first <= 12) {
    return isValidYmd(year, first, second) ? { year, month: first, day: second } : null;
  }
  return 'ambiguous';
}

function monthDay(monthName: string, dayText: string): FoundDate | null {
  const month = MONTHS[monthName.toLowerCase()];
  const day = Number(dayText);
  if (!month || day < 1 || day > 31) return null;
  return { year: null, month, day };
}

function to24(hour: number, ampm: string | undefined): number | null {
  if (!ampm) return hour <= 23 ? hour : null;
  const pm = ampm.toLowerCase().startsWith('p');
  if (hour < 1 || hour > 12) return null;
  if (hour === 12) return pm ? 12 : 0;
  return pm ? hour + 12 : hour;
}

function validHms(hour: number, minute: number, second: number, hourAlready24: boolean): boolean {
  if (!hourAlready24 && (hour < 0 || hour > 23)) return false;
  if (hour < 0 || hour > 23) return false;
  return minute >= 0 && minute <= 59 && second >= 0 && second <= 59;
}
