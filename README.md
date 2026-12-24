# Lacefolio · 蕾丝手账

An offline-first web app for one person to track dress orders: agreed deposits, balance deadlines, separate fees, a wishlist and a private wardrobe. It installs on an iPhone from Safari, and its interface is in Simplified Chinese.

**Open the app: <https://dhl22thu-arch.github.io/lacefolio/>**. The [installation guide](docs/iphone-installation.md) shows how to put it on the home screen. Everyone who opens it gets an empty ledger of their own on their own device.

- **No account, server, analytics or third-party requests.** The production build carries a content security policy that only allows its own origin.
- **Data stays on the device.** Records and photos live in IndexedDB. They leave it only in files that the user exports.
- **Works offline after the first visit**, including photos, backup and restore.

## Quick start

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm ci
npm run dev
```

Open <http://localhost:5173>. The development server has no service worker. To try the offline behaviour, run the production build:

```sh
npm run build
npm run preview
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run typecheck` | Strict type check of the app, tests and configuration |
| `npm test` | Unit tests for calculations, storage, backup and exports |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serves `dist/` locally |
| `npm run test:e2e` | Browser tests against `dist/`, so build first. Uses the installed Chrome. |
| `npm run icons` | Renders the PNG icons from `public/icons/icon.svg` |

The browser tests can also run in WebKit, the engine behind Safari. Install Playwright's build once with `npx playwright install webkit` (about 70 MB), then set `PW_WEBKIT`:

```powershell
$env:PW_WEBKIT = 1; npm run test:e2e
```

```sh
PW_WEBKIT=1 npm run test:e2e
```

The first form is for PowerShell, the second for macOS and Linux. `PW_CHANNEL=msedge` uses Edge instead of Chrome.

On Windows, WebKit now and then stops drawing, and a single test times out while it waits for an element to be stable. Run that test again before looking for a bug.

## Guides

- [Deploy the static files and publish a new version](docs/deployment.md)
- [Install on an iPhone](docs/iphone-installation.md)
- [Back up by email and recover](docs/backup-and-recovery.md)
- [Checklist for a real iPhone](docs/device-checklist.md)
- [Implementation plan, decisions and test coverage](docs/implementation-plan.md)

The app contains its own Chinese instructions under 设置 › 安装与使用说明, which also work offline.

## Structure

| Folder | Contents |
| --- | --- |
| `src/domain` | Money, dates, payments, totals and deadlines as pure functions. No Vue, no browser APIs. |
| `src/storage` | IndexedDB schema, transactions, conflict checks, drafts, storage persistence |
| `src/backup` | Backup formats, validation, migrations, restore, protection status |
| `src/media` | Photo decoding, scaling and loading |
| `src/reports` | CSV and calendar exports |
| `src/stores` | Pinia stores that connect storage and screens |
| `src/features`, `src/views`, `src/components` | Screens and interface parts |
| `src/pwa` | Service worker registration and updates |
| `tests/unit`, `tests/e2e` | Vitest and Playwright tests. All fixtures are fictional. |

## Rules to keep when changing code

1. **Money is an integer** in the smallest unit: fen, cents or whole yen. Parse input with `parseMoney`, never with `Number` or `parseFloat`.
2. **`null` means unknown, `0` means zero.** Unknown amounts spread through the formulas and appear as 待确认.
3. **Every total comes from `computeFinance`.** Screens and exports display its results and do not calculate.
4. **History is never edited.** Payments and refunds are voided or replaced, and the original entry stays visible.
5. **Every write is one transaction** that checks the record's revision. Every operation has an ID, so a repeated tap cannot add a second payment.
6. **Stored records are never rewritten by an update.** A new optional field gets a default that `src/storage/db.ts` fills in whenever a record is read, as with `SHOP_DEFAULTS`. Changes that need a new index or another shape need a new Dexie version. In both cases raise `SCHEMA_VERSION` and add a step to `src/backup/migrations.ts`, so that old backups can still be restored.
7. **Links are untrusted text.** Product links go through `safeHttpUrl` and shop links through `toShopUrl` before they are stored and again before they are shown. Neither of them loads anything.

## Known limitations

- Hardly tried on a real iPhone. Version 1.0.0 installs there and opens. The automated tests run on a computer, in Chrome and WebKit at iPhone screen sizes. The iOS keyboard, Mail, Files, links into the Taobao app and updates still need the [device checklist](docs/device-checklist.md).
- Browsers may delete local data, and clearing website data always does. Only a backup outside the phone protects the records.
- Backup files are not encrypted. Password protection is left for a later version.
- A closed web app cannot send notifications or emails. Deadlines can be exported to the calendar as a snapshot.
- Photos are stored as JPEG with a longest edge of 2048 pixels. The original files are not kept.
- There is no synchronisation between devices. A restore replaces the ledger instead of merging two of them.
- Shop links are only checked for their form, on the device. The app does not know whether a shop still exists, and iOS decides whether a Taobao link opens in the Taobao app or in the browser.
- The restock status is a note that the user keeps up to date. Nothing looks it up or sends a reminder.
- All payments of one order share one balance deadline. Instalments with separate dates are not supported.

## License

No license has been chosen yet, so nobody else has permission to reuse the code. MIT is a suggestion for the owner to approve: add a `LICENSE` file with the MIT text and your own name, and set `"license": "MIT"` in `package.json`.
