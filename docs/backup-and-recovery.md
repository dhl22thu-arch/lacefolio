# Back up by email and recover

The ledger exists only on the phone until you store a backup somewhere else. The app never sends anything by itself and never asks for a mailbox login.

## Two formats

| | 轻量备份 `.json` | 完整备份 `.zip` |
| --- | --- | --- |
| Records, payments, refunds, voided entries, tags, shop information, preferences | Yes | Yes |
| Photos | **No**, only their references | Every stored photo |
| Typical use | Often; small enough for any mailbox | Before changing phones, and after adding photos |
| Suggested by the app | After 7 days with changes, or 10 changed records | After 30 days if photos changed |
| File name | `Lacefolio_2026-12-24_2030.json` | `Lacefolio_Full_2026-12-24_2030.zip` |

Neither format contains your mailbox address or unsaved drafts. Photos are the stored versions, with a longest edge of 2048 pixels, and not the originals from your photo library.

**The files are not encrypted.** Anyone who gets one can read what you bought and paid. Send them only to yourself.

## Send a backup to your own mailbox

1. Open the backup center with the box button at the top of the home page.
2. Optional: save your address under 备份邮箱 so that you can copy it later. It stays on the device.
3. Tap 生成备份 for the format you want. Check the number of records and photos and the file size.
4. Tap 分享到邮件 and choose **邮件 (Mail)**. Check that the attachment is there, paste your address and send.
5. **Open the received mail** and check the attachment.
6. Return to the backup center and tap 我已确认收到或保存.

Only step 6 counts as a backup. Opening the share menu proves nothing about delivery, so the app does not treat it as success. If you change something after creating the file, those newer changes stay marked as not backed up.

### If the file cannot be shared or is too large

- Tap 保存到文件, then attach the file from the Files app in your mail app. You can also choose **存储到文件 (Save to Files)** in the share menu.
- Mail providers have different size limits. The app warns from 20 MB. Store the full backup in Files, iCloud Drive or on a computer, and send yourself a light backup as well.

## Restore

A restore **replaces** the ledger on the device. It does not merge two ledgers.

1. On a new phone, [install the app](iphone-installation.md) and open it from its icon.
2. In Mail, touch and hold the attachment and choose **存储到文件 (Save to Files)**.
3. In the app, tap 从备份恢复 on the empty home page, or find it in 设置. Choose the file.
4. Compare the date, the number of records and the amounts in the preview with what you expect.
5. If the device already has records, the preview says how many are newer than the backup or missing from it. Create the suggested full backup of the current state first.
6. Tap 恢复到这台设备, or 替换当前账本并恢复 if there are records already.

What you can rely on:

- The file is checked completely before anything changes. Damaged, incomplete or foreign files are rejected with a reason.
- The replacement happens in one step. If it is interrupted or storage runs out, the previous ledger stays as it was.
- Restoring the same file twice does not duplicate payments.
- A light backup cannot bring back photos. Photos that are still on the device are linked again, and missing ones show a placeholder.
- Photos on the device are never deleted by a restore. Unused ones can be removed under 设置 › 这台设备.
- Restored records count as not backed up until you confirm a new backup.

Limits: 32 MB for a `.json` file, 600 MB for a `.zip` file and 800 MB after unpacking.

### Backups from another version of the app

- **Older backup, newer app:** always possible. Backups from version 1.0.0 know neither shops nor restock plans. Their records come back without a shop and with the restock status 尚未公布. Everything else is unchanged.
- **Newer backup, older app:** refused with the advice to update the app first, because the old version would silently lose the new fields. This applies to backups from version 1.1.0 on a device that still has 1.0.0.

## Look inside without the app

A full backup is an ordinary ZIP archive:

| Path | Contents |
| --- | --- |
| `manifest.json` | Version, counts, and the size and SHA-256 checksum of every file |
| `data.json` | All records. It can also be restored on its own, without photos. |
| `images/` | The photos as ordinary image files |

The backup center can also export readable CSV tables of the records and payments. They are for reading in a spreadsheet and **cannot be restored**.

Shop information is stored as `shopName`, `shopUrl` and `restockStatus`, which is `PLANNED`, `NOT_PLANNED` or `UNKNOWN`. A file with a shop link that is not an ordinary web address is refused.

Amounts in `data.json` are whole numbers in the smallest unit: `128000` means ¥1,280.00, while yen amounts are plain yen. `null` means that an amount is not known yet.
