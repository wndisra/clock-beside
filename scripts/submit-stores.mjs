import { spawnSync } from 'node:child_process';
import { createHmac, createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const chromeZip = `.output/clockbeside-${version}-chrome.zip`;
const firefoxZip = `.output/clockbeside-${version}-firefox.zip`;
const firefoxSourcesZip = `.output/clockbeside-${version}-sources.zip`;
const dryRun = isTruthy(process.env.DRY_RUN);

normalizeChromePrivateKey();

if (dryRun) {
  console.log(`Dry run: checking store credentials for ${version}`);
  runSubmit(['--chrome-zip', chromeZip, '--firefox-zip', firefoxZip, '--firefox-sources-zip', firefoxSourcesZip, '--dry-run']);
  process.exit(0);
}

const submitChrome = !(await chromeAlreadyHasVersion(version));
const submitFirefox = !(await firefoxAlreadyHasVersion(version));

if (!submitChrome && !submitFirefox) {
  console.log(`Chrome and Firefox already have ${version}; skipping store submit`);
  process.exit(0);
}

const args = [];
if (submitChrome) args.push('--chrome-zip', chromeZip);
else console.log(`Chrome already has ${version}; skipping Chrome submit`);

if (submitFirefox) args.push('--firefox-zip', firefoxZip, '--firefox-sources-zip', firefoxSourcesZip);
else console.log(`Firefox already has ${version}; skipping Firefox submit`);

const result = runSubmit(args);
if (result.status === 0) process.exit(0);

const chromeOk = !submitChrome || (await chromeAlreadyHasVersion(version));
const firefoxOk = !submitFirefox || (await firefoxAlreadyHasVersion(version)) || /Version .+ already exists/i.test(result.output);
if (chromeOk && firefoxOk) {
  console.log(`Store submit reported an error, but ${version} is already on the stores`);
  process.exit(0);
}

process.exit(result.status ?? 1);

function runSubmit(args) {
  const result = spawnSync('npx', ['wxt', 'submit', ...args], {
    encoding: 'utf8',
    env: process.env,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (output) process.stdout.write(output);
  if (result.error) throw result.error;
  return { status: result.status, output };
}

async function chromeAlreadyHasVersion(targetVersion) {
  const status = await fetchChromeStatus();
  const published = revisionVersions(status.publishedItemRevisionStatus);
  if (published.includes(targetVersion)) {
    console.log(`Chrome published version is ${targetVersion}`);
    return true;
  }

  const submitted = status.submittedItemRevisionStatus;
  const submittedVersions = revisionVersions(submitted);
  const submittedState = submitted?.state;
  if (
    submittedVersions.includes(targetVersion) &&
    ['PENDING_REVIEW', 'STAGED', 'PUBLISHED', 'PUBLISHED_TO_TESTERS'].includes(submittedState)
  ) {
    console.log(`Chrome already has ${targetVersion} in state ${submittedState}`);
    return true;
  }

  if (submittedState === 'PENDING_REVIEW') {
    const pending = submittedVersions.join(', ') || 'unknown';
    throw new Error(
      `Chrome is reviewing version ${pending}. Wait for that review, or cancel it, before submitting ${targetVersion}`,
    );
  }

  return false;
}

async function fetchChromeStatus() {
  const token = await chromeAccessToken();
  const publisherId = requiredEnv('CHROME_PUBLISHER_ID');
  const extensionId = requiredEnv('CHROME_EXTENSION_ID');
  const response = await fetch(
    `https://chromewebstore.googleapis.com/v2/publishers/${publisherId}/items/${extensionId}:fetchStatus`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-goog-api-version': '2',
      },
    },
  );
  if (!response.ok) {
    throw new Error(`Chrome fetchStatus failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function chromeAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const assertion = signRs256Jwt(
    {
      iss: requiredEnv('CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL'),
      scope: 'https://www.googleapis.com/auth/chromewebstore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    },
    requiredEnv('CHROME_SERVICE_ACCOUNT_PRIVATE_KEY'),
  );
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to exchange service account credentials for access token: ${response.status} ${response.statusText}`);
  }
  const body = await response.json();
  return body.access_token;
}

async function firefoxAlreadyHasVersion(targetVersion) {
  const versions = await listFirefoxVersions();
  if (versions.includes(targetVersion)) {
    console.log(`Firefox already has ${targetVersion}`);
    return true;
  }
  return firefoxVersionExists(targetVersion);
}

async function listFirefoxVersions() {
  const extensionId = encodeURIComponent(requiredEnv('FIREFOX_EXTENSION_ID'));
  const headers = firefoxAuthHeaders();
  const urls = [
    {
      url: `https://addons.mozilla.org/api/v5/addons/addon/${extensionId}/versions/?filter=all_without_unlisted&page_size=50`,
      headers,
    },
    {
      url: `https://addons.mozilla.org/api/v5/addons/addon/${extensionId}/versions/?page_size=50`,
    },
  ];

  for (const request of urls) {
    const response = await fetch(request.url, { headers: request.headers });
    if (!response.ok) continue;
    const body = await response.json();
    return (body.results ?? []).map((entry) => entry.version).filter(Boolean);
  }

  throw new Error('Could not list Firefox add-on versions');
}

async function firefoxVersionExists(targetVersion) {
  const extensionId = encodeURIComponent(requiredEnv('FIREFOX_EXTENSION_ID'));
  const encodedVersion = encodeURIComponent(targetVersion);
  const urls = [
    `https://addons.mozilla.org/api/v5/addons/addon/${extensionId}/versions/${encodedVersion}/`,
    `https://addons.mozilla.org/api/v5/addons/addon/${extensionId}/versions/v${encodedVersion}/`,
  ];
  for (const url of urls) {
    const response = await fetch(url, { headers: firefoxAuthHeaders() });
    if (response.ok) {
      console.log(`Firefox already has ${targetVersion}`);
      return true;
    }
  }
  return false;
}

function firefoxAuthHeaders() {
  const issuer = process.env.FIREFOX_JWT_ISSUER;
  const secret = process.env.FIREFOX_JWT_SECRET;
  if (!issuer || !secret) return undefined;
  return { Authorization: `JWT ${firefoxJwt(issuer, secret)}` };
}

function firefoxJwt(issuer, secret) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      iss: issuer,
      jti: Math.random().toString(),
      iat: now,
      exp: now + 60,
    }),
  ).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

function signRs256Jwt(payload, privateKey) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${body}`);
  return `${header}.${body}.${signer.sign(privateKey, 'base64url')}`;
}

function revisionVersions(revision) {
  return (revision?.distributionChannels ?? []).map((channel) => channel.crxVersion).filter(Boolean);
}

function normalizeChromePrivateKey() {
  const key = process.env.CHROME_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (key && !key.includes('\n')) {
    process.env.CHROME_SERVICE_ACCOUNT_PRIVATE_KEY = key.replaceAll('\\n', '\n');
  }
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function isTruthy(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}
