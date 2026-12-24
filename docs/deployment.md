# Deploy the static files

The build is a folder of static files. Any host that serves them over HTTPS will do. Nothing has been published yet, and nothing in this project publishes anything by itself.

## 1. Build

```sh
npm ci
npm run typecheck
npm test
npm run build
```

Upload the **contents** of `dist/`. The same build works at a domain root and in a subfolder, because all paths are relative.

## 2. What the host must provide

| Requirement | Reason |
| --- | --- |
| HTTPS | Without it, browsers block offline use, photo processing, full backups and file sharing. The app shows a warning. |
| `index.html`, `sw.js` and `manifest.webmanifest` without long caching | Updates are found through these files |
| Files in `assets/` may be cached for a year | Their names change with their contents |
| No rewrite rules | Screens use `#/` addresses, so reloading never asks the server for another file |

An address like `http://192.168.x.x:5173` on your own network is not enough for testing on the phone, because it has no HTTPS.

## 3. Choose the address carefully

Browsers separate stored data by **origin**, which is the part of the address before the first `/` of the path.

- **A new address starts empty.** Before moving, make a full backup at the old address and restore it at the new one.
- **Sites on the same origin share access.** All project sites of one GitHub account live at `https://<account>.github.io`. Any script on one of them could read this app's data, and clearing the data of one clears all of them. Use an account or a custom domain that hosts nothing else, or only things you wrote yourself.

The site address is public, but the published files contain no records. The host sees ordinary web requests, never the ledger.

## 4. Example: GitHub Pages

Pages is free for public repositories. For private ones, GitHub requires a paid plan.

1. Create the repository and push the project. `.gitignore` already excludes exported backups.
2. In the repository, open **Settings › Pages** and set **Source** to **GitHub Actions**.
3. Save the following as `.github/workflows/pages.yml`. It only runs when you start it by hand.

```yaml
name: Deploy to GitHub Pages

on:
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
      - uses: actions/upload-pages-artifact@v5
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v5
```

4. Open **Actions › Deploy to GitHub Pages › Run workflow**.
5. Visit `https://<account>.github.io/<repository>/`, including the final slash.

This workflow has not been run. The action versions were the current ones on 24 December 2026.

## 5. Publish a new version

1. Raise `version` in `package.json`. Settings shows this number.
2. Build and upload again.
3. The app looks for updates when it starts, and when it returns to the foreground after more than an hour.
4. It then shows 新版本已准备好. The new version starts only after the user taps 更新, and unsaved input is kept as a draft.

An update replaces the app and leaves the ledger alone. Make a backup first anyway if the version changes how data is stored.
