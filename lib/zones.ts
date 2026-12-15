import { formatOffset, offsetMinutes } from './civil';

export type SourceZone = {
  kind: 'offset' | 'iana';
  /** Minutes east of UTC. For IANA zones this is the offset at the instant. */
  offsetMinutes: number;
  iana?: string;
  /** Token to show, such as EST, UTC, or ET. */
  token: string;
  label: string;
  ambiguous: boolean;
};

type Abbr = {
  token: string;
  offsetMinutes: number;
  label: string;
  ambiguous?: boolean;
  iana?: string;
};

const ABBREVIATIONS: Abbr[] = [
  { token: 'UTC', offsetMinutes: 0, label: 'UTC' },
  { token: 'GMT', offsetMinutes: 0, label: 'GMT' },
  { token: 'UT', offsetMinutes: 0, label: 'UTC' },
  { token: 'EST', offsetMinutes: -5 * 60, label: 'US Eastern' },
  { token: 'EDT', offsetMinutes: -4 * 60, label: 'US Eastern Daylight' },
  { token: 'CST', offsetMinutes: -6 * 60, label: 'US Central', ambiguous: true },
  { token: 'CDT', offsetMinutes: -5 * 60, label: 'US Central Daylight' },
  { token: 'MST', offsetMinutes: -7 * 60, label: 'US Mountain' },
  { token: 'MDT', offsetMinutes: -6 * 60, label: 'US Mountain Daylight' },
  { token: 'PST', offsetMinutes: -8 * 60, label: 'US Pacific' },
  { token: 'PDT', offsetMinutes: -7 * 60, label: 'US Pacific Daylight' },
  { token: 'AKST', offsetMinutes: -9 * 60, label: 'Alaska' },
  { token: 'AKDT', offsetMinutes: -8 * 60, label: 'Alaska Daylight' },
  { token: 'HST', offsetMinutes: -10 * 60, label: 'Hawaii' },
  { token: 'WIB', offsetMinutes: 7 * 60, label: 'Western Indonesia' },
  { token: 'WITA', offsetMinutes: 8 * 60, label: 'Central Indonesia' },
  { token: 'WIT', offsetMinutes: 9 * 60, label: 'Eastern Indonesia' },
  { token: 'JST', offsetMinutes: 9 * 60, label: 'Japan' },
  { token: 'KST', offsetMinutes: 9 * 60, label: 'Korea' },
  { token: 'IST', offsetMinutes: 5 * 60 + 30, label: 'India', ambiguous: true },
  { token: 'CET', offsetMinutes: 60, label: 'Central European' },
  { token: 'CEST', offsetMinutes: 2 * 60, label: 'Central European Summer' },
  { token: 'BST', offsetMinutes: 60, label: 'Britain', ambiguous: true },
  { token: 'SGT', offsetMinutes: 8 * 60, label: 'Singapore' },
  { token: 'HKT', offsetMinutes: 8 * 60, label: 'Hong Kong' },
  { token: 'PHT', offsetMinutes: 8 * 60, label: 'Philippines' },
  { token: 'AEST', offsetMinutes: 10 * 60, label: 'Australian Eastern' },
  { token: 'AEDT', offsetMinutes: 11 * 60, label: 'Australian Eastern Daylight' },
  { token: 'ACST', offsetMinutes: 9 * 60 + 30, label: 'Australian Central' },
  { token: 'NZST', offsetMinutes: 12 * 60, label: 'New Zealand' },
  { token: 'NZDT', offsetMinutes: 13 * 60, label: 'New Zealand Daylight' },
  { token: 'ET', offsetMinutes: 0, label: 'US Eastern', iana: 'America/New_York' },
  { token: 'CT', offsetMinutes: 0, label: 'US Central', iana: 'America/Chicago' },
  { token: 'MT', offsetMinutes: 0, label: 'US Mountain', iana: 'America/Denver' },
  { token: 'PT', offsetMinutes: 0, label: 'US Pacific', iana: 'America/Los_Angeles' },
];

const ABBR_BY_TOKEN = new Map(ABBREVIATIONS.map((item) => [item.token, item]));

const FIXED_LETTER: Record<string, string> = {
  'Asia/Jakarta': 'WIB',
  'Asia/Pontianak': 'WIB',
  'Asia/Makassar': 'WITA',
  'Asia/Jayapura': 'WIT',
  'Asia/Tokyo': 'JST',
  'Asia/Seoul': 'KST',
  'Asia/Singapore': 'SGT',
  'Asia/Hong_Kong': 'HKT',
  'Asia/Manila': 'PHT',
  'Asia/Kolkata': 'IST',
  'Asia/Calcutta': 'IST',
};

export const COMMON_ZONES = [
  'UTC',
  'Asia/Jakarta',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Asia/Kolkata',
  'Asia/Shanghai',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Australia/Sydney',
];

export function listTimeZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  if (typeof intl.supportedValuesOf === 'function') return intl.supportedValuesOf('timeZone');
  return COMMON_ZONES;
}

export function cityName(timeZone: string): string {
  if (timeZone === 'UTC' || timeZone === 'Etc/UTC' || timeZone === 'Etc/GMT') return 'UTC';
  const part = timeZone.split('/').pop() ?? timeZone;
  return part.replace(/_/g, ' ');
}

export function abbreviation(token: string): Abbr | undefined {
  return ABBR_BY_TOKEN.get(token.toUpperCase());
}

export function zoneFromAbbreviation(token: string, instant: Date): SourceZone | null {
  const abbr = abbreviation(token);
  if (!abbr) return null;
  if (abbr.iana) {
    const minutes = offsetMinutes(instant, abbr.iana);
    return {
      kind: 'iana',
      offsetMinutes: minutes,
      iana: abbr.iana,
      token: abbr.token,
      label: abbr.label,
      ambiguous: false,
    };
  }
  return {
    kind: 'offset',
    offsetMinutes: abbr.offsetMinutes,
    token: abbr.token,
    label: abbr.label,
    ambiguous: Boolean(abbr.ambiguous),
  };
}

export function zoneFromIana(timeZone: string, instant: Date): SourceZone | null {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
  } catch {
    return null;
  }
  return {
    kind: 'iana',
    offsetMinutes: offsetMinutes(instant, timeZone),
    iana: timeZone,
    token: timeZone,
    label: cityName(timeZone),
    ambiguous: false,
  };
}

export function zoneFromOffset(minutesEast: number, token: string): SourceZone {
  return {
    kind: 'offset',
    offsetMinutes: minutesEast,
    token,
    label: token,
    ambiguous: false,
  };
}

export type ZoneDescription = {
  id: string;
  city: string;
  abbr: string;
  offsetLabel: string;
  offsetMinutes: number;
};

export function describeZone(timeZone: string, instant: Date): ZoneDescription {
  let minutes = 0;
  let intlShort = '';
  try {
    minutes = offsetMinutes(instant, timeZone);
    intlShort =
      new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
        .formatToParts(instant)
        .find((part) => part.type === 'timeZoneName')?.value ?? '';
  } catch {
    minutes = 0;
  }
  return {
    id: timeZone,
    city: cityName(timeZone),
    abbr: letterAbbr(timeZone, minutes, intlShort),
    offsetLabel: formatOffset(minutes),
    offsetMinutes: minutes,
  };
}

function letterAbbr(timeZone: string, minutes: number, intlShort: string): string {
  if (/^[A-Z]{2,5}$/.test(intlShort) && intlShort !== 'GMT' && intlShort !== 'UTC') return intlShort;
  if (FIXED_LETTER[timeZone]) return FIXED_LETTER[timeZone];
  if (timeZone === 'Europe/London' || timeZone === 'Europe/Dublin') {
    if (minutes === 0) return 'GMT';
    if (minutes === 60) return 'BST';
  }
  if (['Europe/Berlin', 'Europe/Paris', 'Europe/Amsterdam', 'Europe/Rome'].includes(timeZone)) {
    if (minutes === 60) return 'CET';
    if (minutes === 120) return 'CEST';
  }
  if (timeZone === 'Australia/Sydney' || timeZone === 'Australia/Melbourne') {
    if (minutes === 600) return 'AEST';
    if (minutes === 660) return 'AEDT';
  }
  if (timeZone === 'Pacific/Auckland') {
    if (minutes === 720) return 'NZST';
    if (minutes === 780) return 'NZDT';
  }
  return '';
}

export function displayToken(zone: SourceZone): string {
  if (zone.kind === 'iana' && zone.token.includes('/')) return cityName(zone.token);
  return zone.token;
}

export function zoneLine(description: ZoneDescription): string {
  return [description.city, description.abbr, description.offsetLabel].filter(Boolean).join(' · ');
}
