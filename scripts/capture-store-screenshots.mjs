import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const extensionDir = join(process.cwd(), '.output/chrome-mv3');
const outDir = join(process.cwd(), 'docs/store');
const demoUrl = 'http://127.0.0.1:4731/index.html';
const width = 1280;
const height = 800;

mkdirSync(outDir, { recursive: true });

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

  const page = await openPage(browser, demoUrl);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('article'))`);
  await page.send('Runtime.evaluate', {
    expression: `
      (() => {
        const style = document.createElement('style');
        style.textContent = 'html,body{overflow:hidden!important} ::-webkit-scrollbar{display:none} main{padding-top:120px} .lead{margin-bottom:96px} article{margin-bottom:108px}';
        document.head.append(style);
      })()
    `,
  });
  await delay(500);
  await saveShot(page, '00-page.png');

  await page.send('Runtime.evaluate', {
    expression: `document.querySelector('.lead').style.visibility = 'hidden'`,
  });
  await selectText(page, 'Dec 14, 2026, 3:00 PM EST');
  await waitForCard(page);
  await saveShot(page, '01-highlight-est.png');
  await page.send('Runtime.evaluate', {
    expression: `document.querySelector('.lead').style.visibility = 'visible'`,
  });

  await selectText(page, 'Dec 1, 02:00-02:45p.m. EST');
  await waitForCard(page);
  await saveShot(page, '02-highlight-span.png');

  await selectText(page, '2026-12-14T08:00:00Z');
  await waitForCard(page);
  await saveShot(page, '03-highlight-iso.png');

  await page.send('Page.navigate', { url: `chrome-extension://${extensionId}/options.html` });
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('#computer-zone')?.textContent)`);
  await delay(300);
  await saveShot(page, '04-options.png');

  await page.send('Page.navigate', { url: `chrome-extension://${extensionId}/popup.html` });
  await waitFor(page, `document.readyState === 'complete' && Boolean(document.querySelector('#zone')?.textContent?.trim())`);
  const popupSize = await page.send('Runtime.evaluate', {
    expression: `({ width: Math.ceil(document.body.scrollWidth), height: Math.ceil(document.body.scrollHeight) })`,
    returnByValue: true,
  });
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: popupSize.result.value.width,
    height: popupSize.result.value.height,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await delay(300);
  await saveShot(page, '05-popup-raw.png');

  browser.close();
  composePopup();
  console.log(`wrote screenshots to ${outDir}`);
} catch (error) {
  console.error(chromeLog);
  throw error;
} finally {
  chrome.kill('SIGTERM');
}

function composePopup() {
  const background = join(outDir, '00-page.png');
  const popup = join(outDir, '05-popup-raw.png');
  const output = join(outDir, '05-popup.png');
  const script = `
from PIL import Image, ImageDraw, ImageFilter
bg = Image.open(${JSON.stringify(background)}).convert('RGBA')
draw_bg = ImageDraw.Draw(bg)
draw_bg.rectangle((1236, 0, 1279, 799), fill=(250, 248, 245, 255))
popup = Image.open(${JSON.stringify(popup)}).convert('RGBA')
popup = popup.resize((popup.width // 2, popup.height // 2), Image.Resampling.LANCZOS)
shadow = Image.new('RGBA', bg.size, (0, 0, 0, 0))
draw = ImageDraw.Draw(shadow)
x, y = 1280 - popup.width - 28, 28
draw.rounded_rectangle((x + 6, y + 10, x + popup.width + 6, y + popup.height + 10), radius=14, fill=(28, 25, 23, 50))
shadow = shadow.filter(ImageFilter.GaussianBlur(10))
bg = Image.alpha_composite(bg, shadow)
mask = Image.new('L', popup.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, popup.width - 1, popup.height - 1), radius=12, fill=255)
rounded = Image.new('RGBA', popup.size, (0, 0, 0, 0))
rounded.paste(popup, mask=mask)
bg.paste(rounded, (x, y), rounded)
bg.convert('RGB').save(${JSON.stringify(output)})
`;
  const result = spawnSync('python3', ['-c', script], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(result.stderr || 'Failed to compose popup screenshot');
  }
  unlinkSync(popup);
  unlinkSync(background);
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
