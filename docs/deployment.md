# Deploy the static files

The app is published at **<https://dhl22thu-arch.github.io/lacefolio/>** through [GitHub Pages](#4-github-pages). The build is a folder of static files, so any other host that serves them over HTTPS would do as well. Nothing in this project publishes anything by itself.

## 1. Build

```sh
npm ci
npm run typecheck
npm test
npm run build
```

GitHub Pages runs these commands on GitHub. For any other host, run them here and upload the **contents** of `dist/`. The same build works at a domain root and in a subfolder, because all paths are relative.

## 2. What the host must provide

| Requirement | Reason |
| --- | --- |
| HTTPS | Without it, browsers block offline use, photo processing, full backups and file sharing. The app shows a warning. |
| `index.html`, `sw.js` and `manifest.webmanifest` without long caching | Updates are found through these files. GitHub Pages lets browsers keep them for ten minutes. |
| Files in `assets/` may be cached for a year | Their names change with their contents |
| No rewrite rules | Screens use `#/` addresses, so reloading never asks the server for another file |

An address like `http://192.168.x.x:5173` on your own network is not enough for testing on the phone, because it has no HTTPS.

## 3. Keep the same address

Browsers separate stored data by **origin**, which is the part of the address before the first `/` of the path.

- **A new address starts empty.** Renaming the GitHub account or the repository also changes the address. Before moving, make a full backup at the old address and restore it at the new one.
- **Sites on the same origin share access.** All project sites of one GitHub account live at `https://<account>.github.io`. Any script on one of them could read this app's data, and clearing the data of one clears all of them. When this app was published, it was the only site of its account. Do not publish other people's projects there, only things you wrote yourself.

The site address is public, but the published files contain no records. Everyone who opens it gets an empty ledger of their own, stored on their own device. The host sees ordinary web requests, never the ledger.

## 4. GitHub Pages

The repository [dhl22thu-arch/lacefolio](https://github.com/dhl22thu-arch/lacefolio) is public, because Pages is free only for public repositories. Everyone can read the code and these guides. `.gitignore` keeps exported backups out of it.

The workflow [`pages.yml`](../.github/workflows/pages.yml) installs the packages, runs the type check and the unit tests, builds the app and publishes it. It only runs when you start it by hand. The first run on 24 December 2026 succeeded, and all 12 published files were identical to the tested local build.

To set up the same thing under another account:

1. Create a repository and push the project.
2. In the repository, open **Settings › Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions › Deploy to GitHub Pages › Run workflow**.
4. Visit `https://<account>.github.io/<repository>/`, including the final slash.

## 5. Publish a new version

1. Raise the version with `npm version patch --no-git-tag-version`. Settings shows this number.
2. Run the checks from section 1, then the browser tests with `npm run test:e2e`. GitHub does not repeat the browser tests.
3. Commit and push. This alone publishes nothing.
4. Open **Actions › Deploy to GitHub Pages › Run workflow**.
5. The app looks for updates when it starts, and when it returns to the foreground after more than an hour.
6. It then shows 新版本已准备好. The new version starts when the user taps 更新, or the next time the app is opened after it was closed completely. Unsaved input is kept as a draft.

An update replaces the app and leaves the ledger alone. Make a backup first anyway if the version changes how data is stored.
