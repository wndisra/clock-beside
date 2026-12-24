import type { CardModel } from './convert';

export type Popover = {
  host: HTMLElement;
  show(model: CardModel, rect: DOMRect): void;
  hide(): void;
  isOpen(): boolean;
  containsFocus(): boolean;
};

const STYLE = `
:host {
  all: initial;
  position: fixed;
  z-index: 2147483647;
  pointer-events: none;
  color-scheme: light dark;
}
.card {
  --paper: #faf8f5;
  --ink: #1c1917;
  --muted: #78716c;
  --teal: #0f766e;
  --border: #e7e5e4;
  --shift: 4px;
  color-scheme: inherit;
  box-sizing: border-box;
  min-width: 220px;
  max-width: 320px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--paper);
  color: var(--ink);
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  pointer-events: auto;
  position: relative;
  opacity: 0;
  transform: translateY(var(--shift));
}
.card.is-in {
  opacity: 1;
  transform: none;
  transition: opacity 120ms ease-out, transform 120ms ease-out;
}
.card[data-side="above"] { --shift: -4px; }
.card[data-side="below"] { --shift: 4px; }
.card[data-theme="dark"] {
  --paper: #1c1917;
  --ink: #faf8f5;
  --muted: #a8a29e;
  --teal: #5eead4;
  --border: rgba(255, 255, 255, 0.08);
}
@media (prefers-color-scheme: dark) {
  .card:not([data-theme="light"]) {
    --paper: #1c1917;
    --ink: #faf8f5;
    --muted: #a8a29e;
    --teal: #5eead4;
    --border: rgba(255, 255, 255, 0.08);
  }
}
@media (prefers-reduced-motion: reduce) {
  .card, .card.is-in { transition: none; transform: none; }
}
.top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.time {
  font-size: 20px;
  font-weight: 600;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.date { margin-top: 2px; font-size: 13px; line-height: 1.3; color: color-mix(in srgb, var(--ink) 80%, transparent); }
.zone { margin-top: 2px; font-size: 12px; line-height: 1.3; color: var(--teal); }
.rule { margin: 8px 0; border: 0; border-top: 1px solid var(--border); }
.source { font-size: 12px; line-height: 1.35; color: var(--muted); }
.copy {
  flex: none;
  width: 28px;
  height: 28px;
  margin: -4px -6px 0 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.copy:hover, .copy:focus-visible { background: color-mix(in srgb, var(--ink) 8%, transparent); outline: none; }
.copy svg { width: 15px; height: 15px; display: block; }
.caret {
  position: absolute;
  width: 6px;
  height: 6px;
  background: var(--paper);
  z-index: 1;
}
.card[data-side="above"] .caret {
  bottom: -3px;
  border-right: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  transform: rotate(45deg);
}
.card[data-side="below"] .caret {
  top: -3px;
  border-left: 1px solid var(--border);
  border-top: 1px solid var(--border);
  transform: rotate(45deg);
}
.clip {
  position: fixed;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
`;

export function createPopover(doc: Document): Popover {
  const host = doc.createElement('div');
  host.hidden = true;
  const shadow = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLE);
  shadow.adoptedStyleSheets = [sheet];

  const card = doc.createElement('div');
  card.className = 'card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'false');
  card.setAttribute('aria-label', 'ClockBeside');

  const caret = doc.createElement('div');
  caret.className = 'caret';
  caret.setAttribute('aria-hidden', 'true');

  const top = doc.createElement('div');
  top.className = 'top';
  const time = doc.createElement('div');
  time.className = 'time';
  const copy = doc.createElement('button');
  copy.type = 'button';
  copy.className = 'copy';
  copy.setAttribute('aria-label', 'Copy for chat');
  const copyIcon = icon(doc, 'copy');
  const checkIcon = icon(doc, 'check');
  checkIcon.style.display = 'none';
  const live = doc.createElement('span');
  live.className = 'sr';
  live.setAttribute('aria-live', 'polite');
  copy.append(copyIcon, checkIcon, live);

  const date = doc.createElement('div');
  date.className = 'date';
  const zone = doc.createElement('div');
  zone.className = 'zone';
  const rule = doc.createElement('hr');
  rule.className = 'rule';
  const source = doc.createElement('div');
  source.className = 'source';
  const clip = doc.createElement('textarea');
  clip.className = 'clip';
  clip.tabIndex = -1;
  clip.setAttribute('aria-hidden', 'true');

  top.append(time, copy);
  card.append(caret, top, date, zone, rule, source, clip);
  shadow.append(card);
  doc.documentElement.append(host);

  let copyText = '';
  let copiedTimer = 0;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const syncTheme = () => {
    card.dataset.theme = pageTheme(doc);
  };
  syncTheme();
  new MutationObserver(syncTheme).observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'style', 'class'],
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTheme);

  copy.addEventListener('click', () => {
    if (!copyText) return;
    clip.value = copyText;
    clip.focus();
    clip.select();
    let ok = false;
    try {
      ok = doc.execCommand('copy');
    } catch {
      ok = false;
    }
    copy.focus();
    if (!ok) return;
    copyIcon.style.display = 'none';
    checkIcon.style.display = '';
    copy.setAttribute('aria-label', 'Copied');
    live.textContent = 'Copied';
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copyIcon.style.display = '';
      checkIcon.style.display = 'none';
      copy.setAttribute('aria-label', 'Copy for chat');
      live.textContent = '';
    }, 1200);
  });

  const show = (model: CardModel, rect: DOMRect) => {
    syncTheme();
    const wasOpen = !host.hidden;
    copyText = model.copyText;
    time.textContent = model.time;
    date.textContent = model.date;
    zone.textContent = model.zoneLine;
    source.textContent = model.sourceLine;
    host.hidden = false;
    host.style.display = 'block';
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    let side: 'above' | 'below' = 'above';
    let topPx = rect.top - height - 8;
    if (topPx < 8) {
      side = 'below';
      topPx = rect.bottom + 8;
    }
    if (topPx + height > viewH - 8) topPx = Math.max(8, viewH - height - 8);
    let leftPx = rect.left + rect.width / 2 - width / 2;
    leftPx = Math.min(Math.max(8, leftPx), Math.max(8, viewW - width - 8));
    host.style.left = `${leftPx}px`;
    host.style.top = `${topPx}px`;
    card.dataset.side = side;
    const center = rect.left + rect.width / 2 - leftPx;
    caret.style.left = `${Math.min(Math.max(12, center), width - 18)}px`;
    if (!wasOpen) card.classList.remove('is-in');
    if (reduce || wasOpen) card.classList.add('is-in');
    else requestAnimationFrame(() => card.classList.add('is-in'));
  };

  return {
    host,
    show,
    hide() {
      host.hidden = true;
      host.style.display = 'none';
      card.classList.remove('is-in');
    },
    isOpen: () => !host.hidden,
    containsFocus: () => shadow.activeElement != null,
  };
}

function pageTheme(doc: Document): 'light' | 'dark' {
  const scheme = getComputedStyle(doc.documentElement).colorScheme.trim();
  if (scheme === 'light' || scheme === 'dark') return scheme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function icon(doc: Document, kind: 'copy' | 'check'): SVGElement {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (kind === 'copy') {
    const back = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
    back.setAttribute('x', '5.5');
    back.setAttribute('y', '5.5');
    back.setAttribute('width', '8');
    back.setAttribute('height', '8');
    back.setAttribute('rx', '1.2');
    const front = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    front.setAttribute('d', 'M3.5 10.5h-1a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v1');
    svg.append(back, front);
  } else {
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M3 8.5 6.2 12 13 4.5');
    svg.append(path);
  }
  return svg;
}
