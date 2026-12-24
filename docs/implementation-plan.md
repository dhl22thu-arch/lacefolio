# Implementation plan, decisions and test coverage

The owner keeps the requirements outside this repository. This page records how they were built and where each acceptance test lives.

## Phases

| Phase | Result | State |
| --- | --- | --- |
| 1. Calculations | Money, fees, payments, refunds, deadlines and totals as pure functions with tests | Done |
| 2. Storage | IndexedDB transactions, conflict checks, drafts, photos | Done |
| 3. Backup | Light and full formats, validation, restore, protection status, CSV and calendar export | Done |
| 4. Screens | Plans, timeline, wishlist, wardrobe, forms, payment sheets, details | Done |
| 5. Offline | Installable app, service worker, controlled updates, icons | Done |
| 6. Verification | Unit tests, browser tests, layout checks, production build | Done in Chrome and WebKit on a computer |
| 7. Publishing | [GitHub Pages](deployment.md#4-github-pages), checked at the live address in Chrome and WebKit, also without a network | Done |
| 8. Real iPhone | Installs and opens. The rest of the [device checklist](device-checklist.md) | **Open** |
| 9. Version 1.1.0 | [Shop information and restock status](#version-110-shop-information-and-restock-status) | Done in Chrome and WebKit on a computer |
| 10. Version 1.1.1 | [Three fixes](#version-111-three-fixes) | Done in Chrome and WebKit on a computer |

## Decisions

| Topic | Decision | Reason |
| --- | --- | --- |
| Addresses | `#/` routes and relative paths | One build works at any address, and reloading needs no server rules |
| Amounts | Integers up to 99,999,999,999 in the smallest unit | Totals of 90,000 such amounts still fit into exact integers |
| Unknown amounts | `null`, never `0` | An unpublished price must not look like a free dress |
| Corrections | Void and replace, linked to the original | History stays complete |
| Overpayments | Stay where they are until the user moves them | The app must not guess what a surplus was for |
| Moved overpayments | A linked refund and payment, voided together | Spending stays the same and no extra concept is needed in the formulas |
| Conflicts between tabs | The older save is refused, typed input is kept and merged | Nobody loses input, and nothing is overwritten unseen |
| Photos | Stored as bytes, JPEG with a longest edge of 2048 pixels | WebKit has had problems storing image objects in IndexedDB, and originals would fill the storage |
| Backup tracking | A ledger-wide revision number, including deletions | Shows exactly what changed since the confirmed file |
| Updates | Offered, never forced | A reload must not interrupt unsaved input |
| Network access | Restricted to the app's own origin by a content security policy | The browser enforces the privacy promise |
| Fonts | The fonts of the system | Nothing to download, and Chinese text looks native |

## Acceptance tests

Numbers refer to section 6 of the requirements.

| No. | Topic | Unit tests in `tests/unit` | Browser tests in `tests/e2e` |
| --- | --- | --- | --- |
| 1–3 | Deposit and balance | `finance` | `ledger` |
| 4 | Zero, unknown and free | `finance`, `form` | |
| 5–6 | Fee modes, combined example | `finance` | `ledger` |
| 7 | Overpayment | `finance`, `ledger` | `ledger` |
| 8 | Refunds | `ledger` | `ledger` |
| 9 | Cancellation, receipt, conversion | `finance`, `form` | `ledger` |
| 10 | Exact amounts, separate currencies | `money`, `selectors` | |
| 11 | Dates, time zones, deadlines | `dates`, `urgency` | |
| 12 | Monthly and overdue totals | `selectors` | |
| 13 | Repeated taps, two tabs | `repository`, `form` | `ledger` |
| 14 | Light backup | `backup` | `backup` |
| 15 | Full backup | `backup` | `backup` |
| 16 | Sharing is not delivery | `backup-status` | `backup` |
| 17 | Later edits stay pending | `backup-status` | `backup` |
| 18 | Rejected files, no space, cancelled import | `backup`, `repository` | `backup`, `photos` |
| 19 | Offline start, payment, reload, export | | `offline` |
| 20 | Long names, large totals, keyboard, dark mode, narrow screens | | `layout` |

`model.test.ts` adds random histories: 400 orders with up to 30 payments, refunds, corrections, transfers and cancellations each. After every step the results are compared with a second, separately written version of the formulas and with a simple cash book.

## Version 1.1.0: shop information and restock status

Every record can have a shop name, a shop link and a restock status. All three are optional.

| Topic | Decision | Reason |
| --- | --- | --- |
| Existing records | Not rewritten. `db.ts` fills in missing fields whenever a record is read | No migration can go wrong, and the database keeps its version |
| Backup format | Version 2, with a step that upgrades version 1 | Old backups can be restored, and an old app refuses new ones instead of losing the new fields |
| Restock status | Three values, 尚未公布 by default | "Not known" and "not planned" are different answers |
| Restock and money | No formula, filter or status of the payment plan reads it | It can never change an amount |
| Shop link and product link | Two fields. The existing product link keeps its name `url` and its rules | A shop outlives a single product page |
| Sharing messages | The address is picked out when the text is pasted. With several addresses the user chooses | The user sees what will be saved |
| Checking links | By form only, without a network. Refused: other schemes, a name before `@`, addresses without a public domain | They could run code or pose as a shop |
| Destination label | Host only: `taobao.com` and `tb.cn`, `tmall.com` and `tmall.hk`, everything else is a website | `taobao.com.example.com` is not Taobao |
| Place in the form | The folded part 更多资料 | Adding a record takes as few steps as before |

Numbers refer to section 11 of the update requirements. Unless noted otherwise, the unit tests are in `shop.test.ts` and the browser tests in `shop.spec.ts`.

| No. | Topic | Unit tests | Browser tests |
| --- | --- | --- | --- |
| 1–3 | Without the new fields, only a shop name, only a link | Yes | Yes |
| 4–6 | Sharing messages, wrong and unsafe links | Yes, and `links` | Yes |
| 7–8 | Badge, change visible everywhere at once | | Yes |
| 9 | Records and drafts from before the update | Yes | Yes |
| 10–11 | Brand unchanged, link cleared | Yes | Yes |
| 12–13 | Search and wishlist filter | Yes | Yes |
| 14–15 | Wish to plan to wardrobe | Yes | Yes |
| 16–17 | Backup and restore, files made with version 1.0.0 | Yes, and `backup` | Yes |
| 18 | Paid dress keeps its history and totals | Yes | Yes |
| 19 | Restart without a network | | `offline` |
| 20 | Everything from before | All earlier tests | All earlier tests |

`tests/fixtures` holds two backups with fictional records that the published version 1.0.0 wrote. Do not regenerate them: they prove that real old files can be restored.

Before release, the update itself was tried once in both browsers: version 1.0.0 with records, payments, photos, settings and an unsaved draft was updated through 新版本已准备好. The stored data was identical afterwards.

## Version 1.1.1: three fixes

All three problems existed since version 1.0.0.

| Problem | Cause | Fix |
| --- | --- | --- |
| WebKit on a computer crashed during animated page changes: from a page that fits on the screen to a longer one, or while a dialog was still closing | A scrollbar appeared during the animation | Every page keeps its scrollbar, and a page change unlocks the page behind a dialog at once. Phones look the same as before, computers show an empty track beside short pages |
| The title bar of a scrolled page disappeared behind an open sheet or dialog | The body was locked together with the root element | Only the root element is locked |
| The first visit in WebKit often offered an update that did not exist | WebKit may hand over control of the page before it reports that the service worker is installed | The first service worker is recognised when it starts to install |

The crash was missed because most browser tests run with reduced motion. On iOS the system handles page scrolling instead of the browser, so an iPhone is probably not affected by it. Nobody has tested that.

The tests are in `motion.spec.ts` and `offline.spec.ts`. They fail on the older versions.

## Left for later

Password-protected backups, instalments with separate dates, direct Gmail sending and synchronisation between devices are outside this version, as the requirements suggest.
