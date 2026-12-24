# Checklist for a real iPhone

**Status: only started.** On 24 December 2026 the owner confirmed that version 1.0.0 installs and opens on a real iPhone. Every box below is still open. The automated tests simulate an iPhone-sized screen in Chrome and WebKit on a computer. They cannot show how Mail, Files, the iOS keyboard or the home screen behave. Use invented records for this test, and go through it before trusting the app with real ones.

| Date | iPhone model | iOS version | App version (设置 › 关于) |
| --- | --- | --- | --- |
| | | | |

## Installation and offline start

- [ ] Add the app to the home screen as described in the [installation guide](iphone-installation.md). The icon shows a dress on rose, with the name 蕾丝手账.
- [ ] Opened from the icon, the app fills the screen without Safari's bars. Nothing sits under the status bar or the home indicator.
- [ ] 设置 › 这台设备 › 离线使用 shows 已就绪. The home page does not offer 新版本已准备好 on the first start.
- [ ] 请求长期保留 gives an answer. Note it: ____________
- [ ] Turn on airplane mode, close the app in the app switcher and open it again. It starts and shows all records.
- [ ] Still offline, record a payment, close and reopen the app. The payment is there exactly once.

## Entering data

- [ ] The keyboard for amounts has digits and a decimal point. Tapping a field does not zoom the page.
- [ ] While the keyboard is open, the field and the save button stay reachable in the form and in the payment sheet.
- [ ] Date fields open the iOS date picker and show Chinese dates.
- [ ] Recording the balance from the home page takes two taps when the suggested amount and date are right.
- [ ] Swiping back from the left edge returns to the previous page, and the list keeps its position.
- [ ] Type something in a form, close the app completely and reopen the form. The input is offered as a draft.

## Shop information

- [ ] Copy a sharing message in the Taobao app and paste it into 店家链接. Only the address stays in the field.
- [ ] 前往淘宝店铺 in the installed app opens the shop, in the Taobao app or in a browser view. Note which: ____________
- [ ] Returning from there shows the same page of 蕾丝手账 as before.
- [ ] The copy button next to the link puts the address on the clipboard.
- [ ] 再贩计划 in the wishlist opens the iOS menu without zooming the page.

## Photos

- [ ] A photo from the library (HEIC) is accepted and shown upright.
- [ ] A new photo from the camera, taken in portrait and in landscape, is shown upright.
- [ ] Ten photos in a row do not make the app reload or slow down noticeably.

## Email backup

- [ ] Light backup: 分享到邮件 opens the share menu, Mail shows the `.json` attachment, and the mail arrives.
- [ ] Full backup: the same with the `.zip` file.
- [ ] Cancel the share menu once. The status shows 已取消 and the changes still count as not backed up.
- [ ] 保存到文件 works, or 存储到文件 in the share menu does. The file appears in the Files app.
- [ ] The number of unprotected changes only drops after 我已确认收到或保存.
- [ ] Note the largest attachment your mailbox accepted: ____________

## Restore

- [ ] Save the received attachment to Files and choose it in 从备份恢复. The preview shows the right date, counts and amounts.
- [ ] Delete the app from the home screen, install it again and restore the full backup. All amounts and photos are back.
- [ ] Restore the same file a second time. Payments and totals do not change.
- [ ] Restore the light backup on an empty installation. The app says that photos are missing and shows placeholders.

## Appearance and accessibility

- [ ] Light and dark mode both look right, also when the phone switches while the app is open.
- [ ] While scrolling, the bottom bar and the header blur what is behind them, and their labels stay easy to read. WebKit on Windows does not blur, so this is untested.
- [ ] With a larger system text size, no amount is cut off.
- [ ] Sheets slide up from the lower edge while the whole page behind them dims evenly. The title bar stays in its place.
- [ ] With only one wish in the list, open it and go back. Start a second one, type a name, then choose 取消 and 放弃更改. The app never restarts by itself.
- [ ] VoiceOver reads the amounts, states and buttons in Chinese. Focus stays inside an open sheet and returns to the button that opened it.
- [ ] With 减弱动态效果 (Reduce Motion) on, sheets and pages change without sliding.

## Update

- [ ] [Publish a build](deployment.md#5-publish-a-new-version) with a higher version number, then close the app in the app switcher and open it again. 新版本已准备好 appears.
- [ ] Tap 更新 with unsaved input in a form. The app asks first and the input survives.
- [ ] After the update, the version in 设置 is the new one and all records are still there.

## Calendar

- [ ] Export one deadline as `.ics` and import it. The event appears on the right day and its title reveals neither name nor amount.
