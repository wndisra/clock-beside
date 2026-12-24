import { toCard } from './convert';
import { parseDateTime } from './parse-datetime';
import { createPopover } from './popover';
import { resolveTargetZone, type Settings } from './settings';

export function startClockBeside(getSettings: () => Settings): { refresh(): void } {
  if (!document.documentElement) return { refresh() {} };
  const pop = createPopover(document);
  let dragging = false;

  const render = () => {
    try {
      const found = readSelection();
      if (!found) {
        if (!pop.containsFocus()) pop.hide();
        return;
      }
      const settings = getSettings();
      const parsed = parseDateTime(found.text, {
        now: new Date(),
        assumeZone: settings.zonelessMode === 'assume' ? settings.assumeZone : null,
      });
      if (!parsed) {
        if (!pop.containsFocus()) pop.hide();
        return;
      }
      const model = toCard(parsed, resolveTargetZone(settings), settings.clock, navigator.language || 'en');
      pop.show(model, found.rect);
    } catch {
      pop.hide();
    }
  };

  document.addEventListener('mousedown', () => {
    dragging = true;
  }, true);

  document.addEventListener('mouseup', (event) => {
    dragging = false;
    if (pop.isOpen() && event.composedPath().includes(pop.host)) return;
    render();
  }, true);

  document.addEventListener('keyup', (event) => {
    if (event.key === 'Escape') return;
    if (event.composedPath().includes(pop.host)) return;
    render();
  }, true);

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pop.isOpen()) pop.hide();
  }, true);

  window.addEventListener('scroll', () => {
    if (pop.isOpen() && !pop.containsFocus()) pop.hide();
  }, true);

  document.addEventListener('pointerdown', (event) => {
    if (!pop.isOpen()) return;
    if (!event.composedPath().includes(pop.host)) pop.hide();
  }, true);

  document.addEventListener('selectionchange', () => {
    if (dragging) return;
    if (readSelection()) return;
    if (!pop.isOpen() || pop.containsFocus()) return;
    requestAnimationFrame(() => {
      if (!pop.containsFocus() && !readSelection()) pop.hide();
    });
  });

  return { refresh: render };
}

function readSelection(): { text: string; rect: DOMRect } | null {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    const start = active.selectionStart;
    const end = active.selectionEnd;
    if (start == null || end == null || start === end) return null;
    const text = active.value.slice(start, end).trim();
    if (!text) return null;
    return { text, rect: active.getBoundingClientRect() };
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const text = selection.toString().trim();
  if (!text) return null;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return { text, rect };
}
