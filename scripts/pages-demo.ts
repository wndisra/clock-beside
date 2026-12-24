import { startClockBeside } from '../lib/start';
import { DEFAULT_SETTINGS } from '../lib/settings';

const api = startClockBeside(() => ({ ...DEFAULT_SETTINGS }));

declare global {
  interface Window {
    clockBeside?: { refresh(): void };
  }
}

window.clockBeside = api;
