---
title: "Downloads stop in the background"
description: "Keep Maglev downloading reliably when the screen turns off or you switch apps on Android, including battery settings and vendor background killers."
sidebar:
  order: 3
---

Maglev runs an Android foreground service with an ongoing notification so transfers continue when you leave the app or lock your phone. If downloads still pause or stop, work through these checks.

### Battery optimization

Android may pause background apps to save power. Open Android **Settings → Apps → Maglev → Battery** and set it to **Unrestricted**. You can also reopen the battery prompt from onboarding when shown.

### Ongoing notification

Android requires a visible notification while a transfer runs in the background. If notifications are blocked, the system shuts Maglev down sooner. Check Android **Settings → Apps → Maglev → Notifications** and make sure they are allowed.

### Stop Maglev vs swiping away

Swiping Maglev away from Recents does **not** stop active downloads. Tapping **Stop Maglev** on the notification shuts down background work until you open the app again.

### Phone-maker app killers

Some Android makers add extra background limits beyond standard Android settings. If downloads still die after a few minutes, look up your phone brand on [dontkillmyapp.com](https://dontkillmyapp.com) and follow its steps for Maglev.
