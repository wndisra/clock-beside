import './style.css';
import { formatZonedDate, formatZonedTime, sampleInstant } from '../../lib/convert';
import {
  normalizeSettings,
  readComputerZone,
  resolveTargetZone,
  type ClockStyle,
  type Settings,
} from '../../lib/settings';
import { COMMON_ZONES, cityName, describeZone, listTimeZones } from '../../lib/zones';

const status = document.querySelector<HTMLElement>('#status')!;
const computerZone = document.querySelector<HTMLElement>('#computer-zone')!;
const pinField = document.querySelector<HTMLElement>('#pin-field')!;
const assumeField = document.querySelector<HTMLElement>('#assume-field')!;
const sample = document.querySelector<HTMLElement>('#sample')!;
const zonelessHelp = document.querySelector<HTMLElement>('#zoneless-help')!;
const targetRadios = [...document.querySelectorAll<HTMLInputElement>('input[name="target"]')];
const zonelessRadios = [...document.querySelectorAll<HTMLInputElement>('input[name="zoneless"]')];
const clockButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-clock]')];

let settings = normalizeSettings(undefined);
let announce = false;

const computer = readComputerZone();
const computerInfo = describeZone(computer, new Date());
computerZone.textContent = [computerInfo.id, computerInfo.abbr, computerInfo.offsetLabel]
  .filter(Boolean)
  .join(' · ');

const pinPicker = mountZonePicker(pinField, () => settings.pinnedZone, (zone) => {
  settings = { ...settings, pinnedZone: zone, targetMode: 'pinned' };
  void save();
});
const assumePicker = mountZonePicker(assumeField, () => settings.assumeZone, (zone) => {
  settings = { ...settings, assumeZone: zone, zonelessMode: 'assume' };
  void save();
});

function paint() {
  for (const radio of targetRadios) radio.checked = radio.value === settings.targetMode;
  for (const radio of zonelessRadios) radio.checked = radio.value === settings.zonelessMode;
  pinField.hidden = settings.targetMode !== 'pinned';
  assumeField.hidden = settings.zonelessMode !== 'assume';
  for (const button of clockButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.clock === settings.clock));
  }
  const target = resolveTargetZone(settings);
  const instant = sampleInstant();
  const date = formatZonedDate(instant, target, navigator.language || 'en');
  const time = formatZonedTime(instant, target, navigator.language || 'en', settings.clock);
  sample.textContent = `${date}, ${time}`;
  zonelessHelp.textContent =
    settings.zonelessMode === 'assume'
      ? 'A time like 3:00 PM is read in the zone you pick.'
      : 'A time like 3:00 PM with no EST or UTC is not converted.';
  pinPicker.sync();
  assumePicker.sync();
}

async function save() {
  await browser.storage.local.set({ settings });
  paint();
  if (!announce) return;
  status.textContent = '';
  status.textContent = 'Saved';
}

for (const radio of targetRadios) {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    announce = true;
    settings = { ...settings, targetMode: radio.value === 'pinned' ? 'pinned' : 'computer' };
    void save();
  });
}

for (const radio of zonelessRadios) {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    announce = true;
    settings = { ...settings, zonelessMode: radio.value === 'assume' ? 'assume' : 'ignore' };
    void save();
  });
}

for (const button of clockButtons) {
  button.addEventListener('click', () => {
    announce = true;
    settings = { ...settings, clock: button.dataset.clock as ClockStyle };
    void save();
  });
}

const stored = await browser.storage.local.get('settings');
settings = normalizeSettings(stored.settings);
paint();

type Picker = { sync(): void };

function mountZonePicker(root: HTMLElement, getValue: () => string, onPick: (zone: string) => void): Picker {
  root.classList.add('picker');
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Search cities or zones';
  input.autocomplete = 'off';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-autocomplete', 'list');
  const list = document.createElement('ul');
  list.className = 'results';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  root.append(input, list);

  let matches: string[] = [];
  let active = 0;
  let open = false;

  const renderList = () => {
    list.replaceChildren();
    matches.forEach((zone, index) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'option');
      button.dataset.active = String(index === active);
      const info = describeZone(zone, new Date());
      const hit = document.createElement('span');
      hit.className = 'hit';
      hit.textContent = `${info.city} · ${info.id}`;
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = [info.abbr, info.offsetLabel].filter(Boolean).join(' · ');
      button.append(hit, sub);
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => choose(zone));
      item.append(button);
      list.append(item);
    });
    const activeButton = list.querySelector<HTMLButtonElement>('[data-active="true"]');
    activeButton?.scrollIntoView({ block: 'nearest' });
  };

  const setOpen = (next: boolean) => {
    open = next;
    list.hidden = !next;
    input.setAttribute('aria-expanded', String(next));
  };

  const search = (query: string) => {
    const q = query.trim().toLowerCase();
    const all = listTimeZones();
    const pool = q
      ? all.filter((zone) => zone.toLowerCase().includes(q) || cityName(zone).toLowerCase().includes(q))
      : COMMON_ZONES;
    matches = pool.slice(0, 8);
    active = 0;
    renderList();
    setOpen(matches.length > 0);
  };

  const choose = (zone: string) => {
    input.value = zone;
    setOpen(false);
    announce = true;
    onPick(zone);
  };

  input.addEventListener('focus', () => search(input.value === getValue() ? '' : input.value));
  input.addEventListener('input', () => search(input.value));
  input.addEventListener('keydown', (event) => {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      search(input.value === getValue() ? '' : input.value);
      event.preventDefault();
      return;
    }
    if (event.key === 'ArrowDown') {
      active = Math.min(active + 1, matches.length - 1);
      renderList();
      event.preventDefault();
    } else if (event.key === 'ArrowUp') {
      active = Math.max(active - 1, 0);
      renderList();
      event.preventDefault();
    } else if (event.key === 'Enter' && open) {
      const picked = matches[active];
      if (picked) choose(picked);
      event.preventDefault();
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  });
  input.addEventListener('blur', () => {
    setOpen(false);
    input.value = getValue();
  });

  return {
    sync() {
      if (document.activeElement !== input) input.value = getValue();
    },
  };
}
