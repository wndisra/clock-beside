import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const extensionDir = join(process.cwd(), '.output/chrome-mv3');
const firefox = process.argv.includes('--firefox');
const outDir = join(process.cwd(), firefox ? 'docs/store/firefox' : 'docs/store');
const width = 1280;
const height = firefox ? 960 : 800;
const scale = firefox ? 2 : 1;
const exportWidth = firefox ? 2400 : width * scale;
const exportHeight = firefox ? 1800 : height * scale;
const sceneRoot = '/scripts/store-scenes';

mkdirSync(outDir, { recursive: true });

const port = await freePort();
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
  cwd: process.cwd(),
  stdio: 'ignore',
});
await waitForServer(port);

const userDataDir = join(tmpdir(), `clockbeside-store-shots-${Date.now()}`);
const chrome = spawn(
  chromePath,
  [
    `--user-data-dir=${userDataDir}`,
    '--remote-debugging-pipe',
    '--enable-unsafe-extension-debugging',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    `--window-size=${width},${height}`,
    `--force-device-scale-factor=${scale}`,
    '--headless=new',
    '--force-color-profile=srgb',
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] },
);

const incoming = chrome.stdio[4];
const outgoing = chrome.stdio[3];
let chromeLog = '';
chrome.stderr.on('data', (chunk) => {
  chromeLog += chunk.toString();
});

const browser = connectPipe(incoming, outgoing);

try {
  const loaded = await browser.send('Extensions.loadUnpacked', { path: extensionDir });
  const extensionId = loaded.id;
  console.log(`extension ${extensionId}`);

  const page = await openPage(browser, sceneUrl('mail.html'));
  await prepPage(page);
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('.read'))`);
  await delay(400);
  await saveShot(page, '00-mail.png');

  await selectText(page, 'Dec 28, 2026, 3:00 PM EST');
  await waitForCard(page);
  await saveShot(page, '01-highlight-est.png');

  await page.send('Page.navigate', { url: sceneUrl('calendar.html') });
  await prepPage(page);
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('.detail'))`);
  await delay(300);
  await selectText(page, 'Dec 29, 02:00-02:45p.m. EST');
  await waitForCard(page);
  await saveShot(page, '02-highlight-span.png');

  await page.send('Page.navigate', { url: sceneUrl('issue.html') });
  await prepPage(page);
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('.thread'))`);
  await delay(300);
  await selectText(page, '2026-12-28T08:00:00Z');
  await waitForCard(page);
  await saveShot(page, '03-highlight-iso.png');

  await page.send('Page.navigate', { url: sceneUrl('options-frame.html') });
  await prepPage(page);
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('.page'))`);
  const frameBox = await page.send('Runtime.evaluate', {
    expression: `(() => { const r = document.querySelector('.page').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
    returnByValue: true,
  });
  await saveShot(page, '04-frame.png');

  await page.send('Page.navigate', { url: `chrome-extension://${extensionId}/options.html` });
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: Math.round(frameBox.result.value.width),
    height: Math.round(frameBox.result.value.height),
    deviceScaleFactor: scale,
    mobile: false,
  });
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('#computer-zone')?.textContent)`);
  await delay(300);
  await saveShot(page, '04-options-raw.png');

  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  await page.send('Page.navigate', { url: `chrome-extension://${extensionId}/popup.html` });
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('#zone')?.textContent?.trim())`);
  const popupSize = await page.send('Runtime.evaluate', {
    expression: `({ width: Math.ceil(document.body.scrollWidth), height: Math.ceil(document.body.scrollHeight) })`,
    returnByValue: true,
  });
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: popupSize.result.value.width,
    height: popupSize.result.value.height,
    deviceScaleFactor: scale * 2,
    mobile: false,
  });
  await delay(300);
  await saveShot(page, '05-popup-raw.png');

  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  await page.send('Page.navigate', { url: sceneUrl('mail.html') });
  await prepPage(page);
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('.ext'))`);
  const extBox = await page.send('Runtime.evaluate', {
    expression: `(() => { const r = document.querySelector('.ext').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
    returnByValue: true,
  });

  browser.close();
  composeOptions(frameBox.result.value);
  composePopup(extBox.result.value);
  cleanupIntermediates();
  exportFinalSizes();
  console.log(`wrote screenshots to ${outDir}`);
} catch (error) {
  console.error(chromeLog);
  throw error;
} finally {
  chrome.kill('SIGTERM');
  server.kill('SIGTERM');
}

function sceneUrl(name) {
  return `http://127.0.0.1:${port}${sceneRoot}/${name}`;
}

function composeOptions(frame) {
  const background = join(outDir, '04-frame.png');
  const options = join(outDir, '04-options-raw.png');
  const output = join(outDir, '04-options.png');
  const script = `
from PIL import Image
bg = Image.open(${JSON.stringify(background)}).convert('RGB')
options = Image.open(${JSON.stringify(options)}).convert('RGB')
bg.paste(options, (${Math.round(frame.x * scale)}, ${Math.round(frame.y * scale)}))
bg.save(${JSON.stringify(output)})
`;
  runPython(script, 'Failed to compose options screenshot');
}

function composePopup(ext) {
  const background = join(outDir, '00-mail.png');
  const popup = join(outDir, '05-popup-raw.png');
  const output = join(outDir, '05-popup.png');
  const script = `
from PIL import Image, ImageDraw, ImageFilter
bg = Image.open(${JSON.stringify(background)}).convert('RGBA')
popup = Image.open(${JSON.stringify(popup)}).convert('RGBA')
resample = getattr(getattr(Image, 'Resampling', Image), 'LANCZOS', Image.LANCZOS)
popup = popup.resize((popup.width // 2, popup.height // 2), resample)
s = ${scale}
x = min(bg.width - popup.width - 16 * s, max(16 * s, int((${ext.x} + ${ext.width}) * s - popup.width)))
y = int((${ext.y} + ${ext.height}) * s + 10 * s)
shadow = Image.new('RGBA', bg.size, (0, 0, 0, 0))
draw = ImageDraw.Draw(shadow)
draw.rounded_rectangle((x + 6 * s, y + 10 * s, x + popup.width + 6 * s, y + popup.height + 10 * s), radius=14 * s, fill=(28, 25, 23, 50))
shadow = shadow.filter(ImageFilter.GaussianBlur(10 * s))
bg = Image.alpha_composite(bg, shadow)
mask = Image.new('L', popup.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, popup.width - 1, popup.height - 1), radius=12 * s, fill=255)
rounded = Image.new('RGBA', popup.size, (0, 0, 0, 0))
rounded.paste(popup, mask=mask)
bg.paste(rounded, (x, y), rounded)
bg.convert('RGB').save(${JSON.stringify(output)})
`;
  runPython(script, 'Failed to compose popup screenshot');
}

function exportFinalSizes() {
  if (exportWidth === width * scale && exportHeight === height * scale) return;
  const names = [
    '01-highlight-est.png',
    '02-highlight-span.png',
    '03-highlight-iso.png',
    '04-options.png',
    '05-popup.png',
  ];
  const script = `
from PIL import Image
resample = getattr(getattr(Image, 'Resampling', Image), 'LANCZOS', Image.LANCZOS)
for name in ${JSON.stringify(names)}:
    path = ${JSON.stringify(outDir)} + '/' + name
    image = Image.open(path).convert('RGB')
    image = image.resize((${exportWidth}, ${exportHeight}), resample)
    image.save(path)
`;
  runPython(script, 'Failed to export Firefox screenshot sizes');
}

function cleanupIntermediates() {
  for (const name of ['00-mail.png', '04-frame.png', '04-options-raw.png', '05-popup-raw.png']) {
    try {
      unlinkSync(join(outDir, name));
    } catch {}
  }
}

function runPython(script, message) {
  const result = spawnSync('python3', ['-c', script], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(result.stderr || message);
  }
}

async function prepPage(page) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
}

async function selectText(page, needle) {
  const found = await page.send('Runtime.evaluate', {
    expression: `
      (() => {
        const needle = ${JSON.stringify(needle)};
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const start = node.textContent.indexOf(needle);
          if (start === -1) continue;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + needle.length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          return selection.toString();
        }
        return '';
      })()
    `,
    returnByValue: true,
  });
  if (!found.result.value) throw new Error(`Could not find text: ${needle}`);
}

async function waitForCard(page) {
  const started = Date.now();
  while (Date.now() - started < 5000) {
    const result = await page.send('Runtime.evaluate', {
      expression: `
        [...document.documentElement.children].some((el) => el.tagName === 'DIV' && el.hidden === false)
      `,
      returnByValue: true,
    });
    if (result.result.value) {
      await delay(250);
      return;
    }
    await delay(100);
  }
  throw new Error('ClockBeside card did not appear');
}

async function saveShot(page, name) {
  const shot = await page.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = join(outDir, name);
  writeFileSync(file, Buffer.from(shot.data, 'base64'));
  console.log(`saved ${file}`);
}

async function waitFor(page, expression) {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    const result = await page.send('Runtime.evaluate', { expression, returnByValue: true });
    if (result.result.value) return;
    await delay(100);
  }
  throw new Error(`Timed out waiting for: ${expression}`);
}

async function openPage(browser, url) {
  const { targetId } = await browser.send('Target.createTarget', { url });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  return {
    send(method, params = {}) {
      return browser.send(method, params, sessionId);
    },
  };
}

function connectPipe(incoming, outgoing) {
  let nextId = 0;
  let buffer = '';
  const pending = new Map();
  incoming.on('data', (chunk) => {
    buffer += chunk.toString();
    let end = buffer.indexOf('\0');
    while (end !== -1) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      const message = JSON.parse(raw);
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result ?? {});
      }
      end = buffer.indexOf('\0');
    }
  });
  incoming.on('error', (error) => {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  });

  return {
    send(method, params = {}, sessionId) {
      const id = ++nextId;
      outgoing.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close() {
      incoming.destroy();
      outgoing.end();
    },
  };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const chosen = typeof address === 'object' && address ? address.port : 0;
      probe.close((error) => (error ? reject(error) : resolve(chosen)));
    });
    probe.on('error', reject);
  });
}

async function waitForServer(chosen) {
  const started = Date.now();
  while (Date.now() - started < 5000) {
    try {
      const response = await fetch(`http://127.0.0.1:${chosen}${sceneRoot}/mail.html`);
      if (response.ok) return;
    } catch {}
    await delay(100);
  }
  throw new Error('Store scene server did not start');
}
