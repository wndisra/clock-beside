# Releasing ClockBeside

Pushing a tag `vX.Y.Z` is the store-deploy trigger. GitHub Actions tests the commit, zips the Chrome and Firefox builds, submits both stores, and attaches the zips to a GitHub Release.

Store review still happens after upload. When Chrome approves the submission it publishes automatically. Firefox listed submissions publish when Mozilla signs them.

The first automated release must be newer than the live `0.1.0` listings. Re-uploading `0.1.0` will fail.

## One-time credential setup

Automation can update the existing listings only:

- Chrome: `kjfcbmfigdbjlalknahnhppkhakjickb`
- Firefox: `clockbeside@clockbeside.extension`

### Chrome Web Store API v2

Use a Google Cloud service account. API v1.1 is deprecated and shuts down on 30 Jun 2027.

1. Enable 2-Step Verification on the publisher Google account.
2. In Google Cloud, enable the Chrome Web Store API, create a service account, and download a JSON key.
3. In the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), add that service account email under Publisher settings. A publisher can link one service account.
4. Copy the Publisher ID UUID from Publisher settings.

### Firefox Add-ons

Create a JWT issuer and secret on the [AMO API credentials](https://addons.mozilla.org/developers/addon/api/key/) page.

### GitHub repository secrets

Add these under Settings → Secrets and variables → Actions:

| Secret | Value |
| --- | --- |
| `CHROME_PUBLISHER_ID` | Publisher ID UUID from the Chrome dashboard |
| `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` | `client_email` from the service account JSON key |
| `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY` | `private_key` from the JSON key, including the BEGIN/END lines |
| `FIREFOX_JWT_ISSUER` | AMO JWT issuer |
| `FIREFOX_JWT_SECRET` | AMO JWT secret |

The workflow already knows the public extension IDs, Chrome API v2, and the Firefox listed channel.

After the secrets exist, run **Release** from the Actions tab on a `v*` tag with **dry run** enabled. Dry run checks authentication and does not upload.

## Cut a release

1. Bump `"version"` in `package.json` and `package-lock.json`.
2. Commit to `main`.
3. Tag that commit `vX.Y.Z`. The tag must match `package.json`, including the `v` prefix.
4. Push the tag.

```bash
git tag v0.1.1
git push github v0.1.1
```

The remote for this repo is named `github`.

## Failure cases

**Tag does not match `package.json`.** The workflow stops before install. Retag the version-bump commit, or bump the version so it matches the tag.

**`workflow_dispatch` on a branch.** Manual runs must select a `vX.Y.Z` tag.

**Missing zip.** The job fails if Chrome, Firefox, or sources zip is absent after `npm run zip:all`.

**Pending Chrome review.** A second submit of a different version fails while Chrome is still reviewing the previous one. Wait for that review, or cancel it in the dashboard, then rerun. The workflow does not cancel a pending review on its own. If Chrome is already reviewing the version in `package.json`, the retry skips Chrome and continues.

**Chrome auth errors.** Confirm the service account email is linked in Publisher settings, the Chrome Web Store API is enabled on the key’s Google Cloud project, 2-Step Verification is on, and `CHROME_PUBLISHER_ID` matches the dashboard.

**AMO validation errors.** Firefox rejects a missing sources zip, or a sources archive that cannot rebuild the add-on. See [SOURCE_CODE_REVIEW.md](../SOURCE_CODE_REVIEW.md) for the rebuild commands.

**Retry after a partial publish.** If Chrome or Firefox already has the version in `package.json`, a rerun skips that store and still attaches the zips to the GitHub Release. Use this when one store succeeded and the other failed, or when the GitHub Release exists without assets.

**Version already published.** Stores reject a version that is not newer than the live listing, unless that exact version is already on the store. For a new release, bump `package.json` and tag again.
