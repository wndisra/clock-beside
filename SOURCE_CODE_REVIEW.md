# Source code review

ClockBeside is built with [WXT](https://wxt.dev/) and Vite. Reviewers need this archive so they can rebuild the Firefox add-on and compare it with the uploaded package.

## Environment

- Ubuntu (AMO’s default reviewer image is fine)
- Node.js 24
- npm (the version that ships with Node.js 24)

No other global tools are required. Dependencies come from the public npm registry.

## Rebuild

From the directory that contains this file:

```bash
npm ci
npm run zip:firefox
```

`npm ci` installs the locked dependencies and runs `wxt prepare`. `npm run zip:firefox` builds the Firefox MV3 add-on and writes:

- `.output/firefox-mv3/` — unpacked extension files
- `.output/clockbeside-<version>-firefox.zip` — the same package uploaded to Firefox Add-ons

Compare `.output/firefox-mv3/` with the uploaded add-on. The two trees should match.
