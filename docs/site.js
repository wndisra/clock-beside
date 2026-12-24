const ZONES = [
  { id: 'Pacific/Honolulu', label: 'Honolulu' },
  { id: 'America/Los_Angeles', label: 'Los Angeles' },
  { id: 'America/New_York', label: 'New York' },
  { id: 'Europe/London', label: 'London' },
  { id: 'Asia/Jakarta', label: 'Jakarta' },
  { id: 'Asia/Tokyo', label: 'Tokyo' },
];

const HERO_INSTANT = new Date('2026-12-14T20:00:00.000Z');

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const locale = navigator.language || 'en';

function zoneCity(zone) {
  const part = zone.split('/').pop() || zone;
  return part.replaceAll('_', ' ');
}

function formatTime(date, zone, options = {}) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
    ...options,
  }).format(date);
}

function formatDate(date, zone) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function offsetLabel(date, zone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    timeZoneName: 'shortOffset',
    hour: 'numeric',
  }).formatToParts(date);
  return parts.find((part) => part.type === 'timeZoneName')?.value || '';
}

function fillLocalLabels() {
  const city = zoneCity(localZone);
  document.querySelectorAll('[data-local-zone]').forEach((node) => {
    node.textContent = city;
  });
}

function tickClocks() {
  const now = new Date();
  document.querySelectorAll('[data-local-time]').forEach((node) => {
    node.textContent = formatTime(now, localZone);
  });

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: localZone,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value || 0);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value || 0);
  const second = Number(parts.find((part) => part.type === 'second')?.value || 0);
  setHand('hour', (hour % 12) * 30 + minute * 0.5);
  setHand('minute', minute * 6 + second * 0.1);
  setHand('second', second * 6);

  const row = document.querySelector('[data-world-clocks]');
  if (row && row.childElementCount === 0) {
    for (const zone of ZONES) {
      const item = document.createElement('li');
      item.dataset.zone = zone.id;
      item.innerHTML = `<span class="city">${zone.label}</span><span class="time"></span>`;
      row.append(item);
    }
  }
  row?.querySelectorAll('li').forEach((item) => {
    const time = item.querySelector('.time');
    if (time) time.textContent = formatTime(now, item.dataset.zone);
    item.classList.toggle('is-local', item.dataset.zone === localZone);
  });
}

function setHand(name, degrees) {
  const hand = document.querySelector(`[data-hand="${name}"]`);
  if (hand) hand.setAttribute('transform', `rotate(${degrees} 100 100)`);
}

function fillHeroCard() {
  const time = document.querySelector('[data-hero-time]');
  const date = document.querySelector('[data-hero-date]');
  const zone = document.querySelector('[data-hero-zone]');
  if (time) time.textContent = formatTime(HERO_INSTANT, localZone);
  if (date) date.textContent = formatDate(HERO_INSTANT, localZone);
  if (zone) {
    zone.textContent = `${zoneCity(localZone)} · ${offsetLabel(HERO_INSTANT, localZone)}`;
  }
}

function drawTicks() {
  const group = document.querySelector('.ticks');
  if (!group) return;
  for (let i = 0; i < 12; i += 1) {
    const angle = (i * 30 * Math.PI) / 180;
    const inner = i % 3 === 0 ? 74 : 80;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(100 + Math.sin(angle) * inner));
    line.setAttribute('y1', String(100 - Math.cos(angle) * inner));
    line.setAttribute('x2', String(100 + Math.sin(angle) * 86));
    line.setAttribute('y2', String(100 - Math.cos(angle) * 86));
    group.append(line);
  }
}

function selectNode(node) {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(range);
  const rect = node.getBoundingClientRect();
  const offscreen = rect.top < 80 || rect.bottom > window.innerHeight - 24;
  if (offscreen) node.scrollIntoView({ block: 'center', behavior: 'auto' });
  window.setTimeout(() => window.clockBeside?.refresh(), 60);
}

function bindSelections() {
  document.querySelectorAll('[data-select]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.getAttribute('data-select');
      const target = id ? document.getElementById(id) : null;
      if (target) selectNode(target);
    });
  });

  const chipTarget = document.getElementById('chip-target');
  document.querySelectorAll('[data-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (!chipTarget) return;
      chipTarget.hidden = false;
      chipTarget.textContent = chip.getAttribute('data-chip') || '';
      selectNode(chipTarget);
    });
  });
}

function watchHeader() {
  const header = document.querySelector('.top');
  if (!header) return;
  const onScroll = () => header.classList.toggle('is-stuck', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

fillLocalLabels();
fillHeroCard();
drawTicks();
tickClocks();
bindSelections();
watchHeader();
window.setInterval(tickClocks, 1000);
