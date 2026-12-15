export type ClockStyle = 'locale' | 'h12' | 'h24';

export type Settings = {
  targetMode: 'computer' | 'pinned';
  pinnedZone: string;
  zonelessMode: 'ignore' | 'assume';
  assumeZone: string;
  clock: ClockStyle;
};

export const DEFAULT_SETTINGS: Settings = {
  targetMode: 'computer',
  pinnedZone: 'UTC',
  zonelessMode: 'ignore',
  assumeZone: 'UTC',
  clock: 'locale',
};

export function isValidTimeZone(zone: string): boolean {
  if (!zone) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function readComputerZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isValidTimeZone(zone) ? zone : 'UTC';
}

export function normalizeSettings(value: unknown): Settings {
  const raw = value && typeof value === 'object' ? (value as Partial<Settings>) : {};
  const targetMode = raw.targetMode === 'pinned' ? 'pinned' : 'computer';
  const zonelessMode = raw.zonelessMode === 'assume' ? 'assume' : 'ignore';
  const clock = raw.clock === 'h12' || raw.clock === 'h24' ? raw.clock : 'locale';
  const pinnedZone =
    typeof raw.pinnedZone === 'string' && isValidTimeZone(raw.pinnedZone) ? raw.pinnedZone : 'UTC';
  const assumeZone =
    typeof raw.assumeZone === 'string' && isValidTimeZone(raw.assumeZone) ? raw.assumeZone : 'UTC';
  return { targetMode, pinnedZone, zonelessMode, assumeZone, clock };
}

export function resolveTargetZone(settings: Settings): string {
  if (settings.targetMode === 'pinned' && isValidTimeZone(settings.pinnedZone)) {
    return settings.pinnedZone;
  }
  return readComputerZone();
}

export function hour12Option(clock: ClockStyle): boolean | undefined {
  if (clock === 'h12') return true;
  if (clock === 'h24') return false;
  return undefined;
}
