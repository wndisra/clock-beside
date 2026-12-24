import { startClockBeside } from '../lib/start';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '../lib/settings';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  matchOriginAsFallback: {
    chrome: true,
    firefox: false,
  },
  runAt: 'document_idle',
  noScriptStartedPostMessage: true,
  main() {
    if (document.querySelector('meta[name="clockbeside-demo"]')) return;
    if (document.documentElement.hasAttribute('data-clockbeside')) return;
    let settings: Settings = { ...DEFAULT_SETTINGS };
    const ui = startClockBeside(() => settings);

    const apply = (value: unknown) => {
      settings = normalizeSettings(value);
      ui.refresh();
    };

    void browser.storage.local.get('settings').then((stored) => apply(stored.settings));
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.settings) return;
      apply(changes.settings.newValue);
    });
  },
});
