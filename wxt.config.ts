import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  manifest: {
    name: 'ClockBeside - Time Zone Converter',
    description:
      'Highlight a time on any page and see it on your clock. Converts EST, UTC, ISO dates, and time spans.',
    permissions: ['storage'],
    action: {
      default_title: 'ClockBeside',
      theme_icons: [
        { light: 'icon/ink-16.png', dark: 'icon/paper-16.png', size: 16 },
        { light: 'icon/ink-32.png', dark: 'icon/paper-32.png', size: 32 },
        { light: 'icon/ink-48.png', dark: 'icon/paper-48.png', size: 48 },
        { light: 'icon/ink-96.png', dark: 'icon/paper-96.png', size: 96 },
        { light: 'icon/ink-128.png', dark: 'icon/paper-128.png', size: 128 },
      ],
    },
    browser_specific_settings: {
      gecko: {
        id: 'clockbeside@clockbeside.extension',
        strict_min_version: '128.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
  },
  hooks: {
    'build:manifestGenerated': (_wxt, manifest) => {
      if (_wxt.config.browser === 'firefox') {
        for (const script of manifest.content_scripts ?? []) {
          delete (script as { match_origin_as_fallback?: boolean }).match_origin_as_fallback;
        }
        return;
      }
      if (manifest.action) delete (manifest.action as { theme_icons?: unknown }).theme_icons;
    },
  },
});
