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
| 8. Real iPhone | [Device checklist](device-checklist.md) | **Open** |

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

## Left for later

Password-protected backups, instalments with separate dates, direct Gmail sending and synchronisation between devices are outside this version, as the requirements suggest.
