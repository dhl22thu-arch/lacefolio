# Install on an iPhone

You need iOS 16.4 or newer. No App Store, developer account or cable is involved.

## Install before you enter anything

The home screen app and Safari can keep **separate ledgers**. Records entered in Safari may be missing in the installed app.

1. Open <https://dhl22thu-arch.github.io/lacefolio/> in **Safari** while online.
2. Tap the share button. Some versions hide it behind **更多 (More)**.
3. Choose **添加到主屏幕 (Add to Home Screen)**.
4. If **作为网页 App 打开 (Open as Web App)** appears, leave it on. Tap **添加 (Add)**.
5. From now on, always open the app from its icon.
6. While still online, open 设置 (the slider button) and find 这台设备. Wait until 离线使用 shows 已就绪.
7. Tap 请求长期保留 in the same place. This asks the system to keep the data. It may decline, and the screen shows the answer.

If you already entered records in Safari, make a full backup there and [restore it](backup-and-recovery.md#restore) in the installed app.

## What can delete the data

| Event | Result |
| --- | --- |
| Deleting the icon from the home screen | The ledger is deleted |
| Clearing website data in the iPhone settings | The ledger is deleted |
| Very low storage | The system may delete the ledger |
| Updating the app inside the app | Nothing is lost |
| A new phone, or a new address for the app | Starts empty; restore a backup |

In Safari itself, WebKit deletes a site's stored data after seven days of browser use without a visit. Apps opened from the home screen are [exempt from that rule](https://webkit.org/blog/11338/cname-cloaking-and-bounce-tracking-defense/), which is one more reason to install first. The system can still remove data when storage runs low, unless it granted the request in step 7. WebKit [takes the installation into account](https://webkit.org/blog/14403/updates-to-storage-policy/) when it decides about such a request, so make it in the installed app.

Even then, treat the phone as the working copy and the backup in your mailbox as the safe one.

## Updates

When a new version has been published, the home page shows 新版本已准备好. Tap 更新 when it suits you. Closing the app completely and opening it again also switches to the new version. If a form has unsaved input, the app asks first and keeps the input as a draft.

If something looks wrong after an update, close the app completely in the app switcher and open it again. Do not delete the icon, because that deletes the ledger.
