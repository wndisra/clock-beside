# ClockBeside

![ClockBeside: highlight a time and see it on your clock](docs/clockbeside-hero.jpg)

ClockBeside is a browser extension for people converting time instantly across zones. Select a datetime on a page, such as `Dec 14, 2026, 3:00 PM EST` or `2026-12-14T08:00:00Z`, and a small card shows that moment in your computer’s timezone. A span such as `Dec 1, 02:00-02:45p.m. EST` converts both ends, and a month-day with no year uses the current year in the source zone. Copy the line from the card when you want to use it somewhere else.

A time with no zone, such as `3:00 PM`, stays quiet unless you opt in and name the zone it should be read as. `EST` stays UTC−5 even in July. `CST` is labeled as US Central, `IST` as India, and `BST` as Britain.

## Try the card

```bash
npm install
npm run demo
```

Open [http://127.0.0.1:4731/preview.html](http://127.0.0.1:4731/preview.html) and select a time. That page runs the same card without installing the extension.

## Install the extension

Install ClockBeside from the [Chrome Web Store](https://chromewebstore.google.com/detail/kjfcbmfigdbjlalknahnhppkhakjickb?utm_source=item-share-cb) or [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/clockbeside).

To load a local build:

```bash
npm run build
```

- Chrome, Edge, Brave, or Opera: load `.output/chrome-mv3` as an unpacked extension.
- Firefox: load `.output/firefox-mv3` as a temporary add-on.

The toolbar icon shows the clock in use. Options can pin a different zone, assume a zone for times that don’t name one, and switch the clock between 12-hour, 24-hour, and the computer’s own preference.

`demo/index.html` is the same thread without the preview script, so the installed extension can run on it.

## Releasing

Store updates go out from a version tag. Bump `"version"` in `package.json` and `package-lock.json`, commit to `main`, tag that commit `vX.Y.Z`, and push the tag. GitHub Actions then zips the extension and submits Chrome Web Store and Firefox Add-ons.

Credential setup, required secrets, and failure cases are in [docs/releasing.md](docs/releasing.md). Firefox reviewers rebuild from [SOURCE_CODE_REVIEW.md](SOURCE_CODE_REVIEW.md).

## Support

ClockBeside is free. If it helps you, you can support the work on [SociaBuzz](https://sociabuzz.com/wndisra/support) or [GitHub Sponsors](https://github.com/sponsors/wndisra).

## Limits

The card reads text the page exposes through the selection. Google Docs, Figma, and other canvas apps do not, so selecting a time there does nothing. The builds here are desktop Chrome (and other Chromium browsers) and Firefox. A Safari build can be produced from this project with WXT, then wrapped in Xcode on a Mac. Phone browsers are not a target.
