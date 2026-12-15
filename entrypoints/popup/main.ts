import './style.css';
import { describeZone } from '../../lib/zones';
import { normalizeSettings, readComputerZone, resolveTargetZone } from '../../lib/settings';

const mode = document.querySelector<HTMLElement>('#mode')!;
const zone = document.querySelector<HTMLElement>('#zone')!;
const meta = document.querySelector<HTMLElement>('#meta')!;
const note = document.querySelector<HTMLElement>('#note')!;

const stored = await browser.storage.local.get('settings');
const settings = normalizeSettings(stored.settings);
const computer = readComputerZone();
const target = resolveTargetZone(settings);
const info = describeZone(target, new Date());

mode.textContent = settings.targetMode === 'pinned' ? 'Pinned zone' : 'This computer';
zone.textContent = info.id;
meta.textContent = [info.abbr, info.offsetLabel].filter(Boolean).join(' · ');
if (settings.targetMode === 'pinned') {
  note.hidden = false;
  note.textContent = `This computer is ${computer}.`;
}

document.querySelector<HTMLButtonElement>('#options')!.addEventListener('click', () => {
  void browser.runtime.openOptionsPage();
});
