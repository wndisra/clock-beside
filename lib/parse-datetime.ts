import { instantFromOffset, instantFromTimeZone, isValidYmd, wallFromOffset, partsInTimeZone } from './civil';
import { zoneFromAbbreviation, zoneFromIana, zoneFromOffset, type SourceZone } from './zones';

export type ParsedDateTime = {
  instant: Date;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  zone: SourceZone;
  dateInferred: boolean;
  assumed: boolean;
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
type FoundTime = { start: number; end: number; hour: number; minute: number; second: number };
type FoundDate = { year: number; month: number; day: number };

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
  const match =
    /\b(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d+))?\s*(Z|[+\-−]\d{2}:?\d{2})\b/i.exec(
      text,
    );
  if (!match) return null;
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
  return { instant, year, month, day, hour, minute, zone, dateInferred: false, assumed: false };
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
  const zoneHit = findZone(text, options.now);
  const assumed = !zoneHit && Boolean(options.assumeZone);
  const zone = zoneHit?.zone ?? (options.assumeZone ? zoneFromIana(options.assumeZone, options.now) : null);
  if (!zone) return null;

  const time = pickTime(findTimes(text), zoneHit?.start ?? text.length);
  if (!time) return null;

  const dateHit = findDate(text);
  if (dateHit === 'ambiguous') return null;

  const date = dateHit ?? todayInZone(options.now, zone);
  if (!isValidYmd(date.year, date.month, date.day)) return null;

  const instant =
    zone.kind === 'iana' && zone.iana
      ? instantFromTimeZone(date.year, date.month, date.day, time.hour, time.minute, time.second, zone.iana)
      : instantFromOffset(
          date.year,
          date.month,
          date.day,
          time.hour,
          time.minute,
          time.second,
          zone.offsetMinutes,
        );

  const resolved = zone.kind === 'iana' && zone.iana ? zoneFromIana(zone.iana, instant) : zone;
  if (!resolved) return null;
  if (zone.kind === 'iana' && !zone.token.includes('/')) {
    resolved.token = zone.token;
    resolved.label = zone.label;
  }

  return {
    instant,
    year: date.year,
    month: date.month,
    day: date.day,
    hour: time.hour,
    minute: time.minute,
    zone: resolved,
    dateInferred: !dateHit,
    assumed,
  };
}

function todayInZone(now: Date, zone: SourceZone): FoundDate {
  if (zone.kind === 'iana' && zone.iana) {
    const wall = partsInTimeZone(now, zone.iana);
    return { year: wall.year, month: wall.month, day: wall.day };
  }
  const wall = wallFromOffset(now, zone.offsetMinutes);
  return { year: wall.year, month: wall.month, day: wall.day };
}

function findZone(text: string, instant: Date): FoundZone | null {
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

  return dominant(hits);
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

function dominant(hits: FoundZone[]): FoundZone | null {
  const sorted = [...hits].sort((a, b) => b.end - b.start - (a.end - a.start) || b.end - a.end);
  const kept: FoundZone[] = [];
  for (const hit of sorted) {
    if (kept.some((other) => hit.start >= other.start && hit.end <= other.end)) continue;
    kept.push(hit);
  }
  if (!kept.length) return null;
  return kept.reduce((best, hit) => (hit.end >= best.end ? hit : best));
}

function findTimes(text: string): FoundTime[] {
  const found: FoundTime[] = [];
  const clock = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?/gi;
  for (const match of text.matchAll(clock)) {
    const start = match.index ?? 0;
    if (start > 0 && /[\d:$]/.test(text[start - 1] ?? '')) continue;
    const hour = to24(Number(match[1]), match[4]);
    const minute = Number(match[2]);
    const second = match[3] ? Number(match[3]) : 0;
    if (hour == null || !validHms(hour, minute, second, true)) continue;
    found.push({ start, end: start + match[0].length, hour, minute, second });
  }
  const spoken = /(\d{1,2})\s*([ap]\.?m\.?)/gi;
  for (const match of text.matchAll(spoken)) {
    const start = match.index ?? 0;
    if (start > 0 && text[start - 1] === ':') continue;
    if (start > 0 && /[\d$]/.test(text[start - 1] ?? '')) continue;
    if (found.some((time) => start >= time.start && start < time.end)) continue;
    const hour = to24(Number(match[1]), match[2]);
    if (hour == null) continue;
    found.push({ start, end: start + match[0].length, hour, minute: 0, second: 0 });
  }
  return found;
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
