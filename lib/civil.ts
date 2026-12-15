export type Ymd = { year: number; month: number; day: number };

export type WallTime = Ymd & { hour: number; minute: number; second: number };

export function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || year < 1900 || year > 2100) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

export function partsInTimeZone(instant: Date, timeZone: string): WallTime {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const bag: Record<string, string> = {};
  for (const part of dtf.formatToParts(instant)) {
    if (part.type !== 'literal') bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  let day = Number(bag.day);
  const month = Number(bag.month);
  let year = Number(bag.year);
  if (hour === 24) hour = 0;
  return {
    year,
    month,
    day,
    hour,
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

/** Minutes east of UTC. Positive for zones ahead of UTC. */
export function offsetMinutes(instant: Date, timeZone: string): number {
  const wall = partsInTimeZone(instant, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return Math.round((asUtc - instant.getTime()) / 60000);
}

export function wallFromOffset(instant: Date, minutesEast: number): WallTime {
  const shifted = new Date(instant.getTime() + minutesEast * 60000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

export function instantFromOffset(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  minutesEast: number,
): Date {
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second) - minutesEast * 60000);
}

export function instantFromTimeZone(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const first = offsetMinutes(new Date(guess), timeZone);
  let utc = guess - first * 60000;
  const secondOffset = offsetMinutes(new Date(utc), timeZone);
  if (secondOffset !== first) utc = guess - secondOffset * 60000;
  return new Date(utc);
}

export function formatOffset(minutesEast: number): string {
  const sign = minutesEast < 0 ? '−' : '+';
  const abs = Math.abs(minutesEast);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (mins === 0) return `UTC${sign}${hours}`;
  return `UTC${sign}${hours}:${String(mins).padStart(2, '0')}`;
}
