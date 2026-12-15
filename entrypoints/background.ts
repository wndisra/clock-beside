import { DEFAULT_SETTINGS } from '../lib/settings';

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void browser.storage.local.get('settings').then((stored) => {
      if (!stored.settings) void browser.storage.local.set({ settings: DEFAULT_SETTINGS });
    });
  });
});
