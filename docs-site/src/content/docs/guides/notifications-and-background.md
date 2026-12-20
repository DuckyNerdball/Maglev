---
title: "Notifications and running in the background"
description: "Keep downloads going with the screen off, choose how notifications look, and use the notification and Quick Settings controls."
sidebar:
  order: 20
---

Maglev runs downloads in a foreground service with an ongoing notification. Android requires that notification for work to continue when you leave the app or turn the screen off.

<figure class="maglev-shot">
  <img src="/maglev/docs/screens/notifications-and-background-01.webp" alt="Notifications settings: a preview of the summary notice with Pause all and Stop Maglev, the One summary and One per download choice, Own notification for big downloads, Finished-download alerts and Live progress in status bar." width="540" height="1200" loading="lazy" />
</figure>
## Choose how notifications look

Open **Settings → Notifications**:

- **How downloads look in notifications**: **One summary** puts everything in one notification with one progress bar. **One per download** gives each download its own bar, with Pause and Cancel, for up to five.
- **Own notification for big downloads**: downloads over 1 GB get their own notification when you use One summary.
- **Finished-download alerts**: opens Android's notification settings for the finished sound and banner.
- **Live progress in status bar** (Android 16 and later): opens Android's Live Updates settings.

The preview on the screen shows each choice as it will look.

## Controls in the notification

The ongoing notification has up to three actions:

- **Pause all** holds every running transfer.
- **Resume all** starts the transfers Pause all stopped. A download you paused yourself stays paused.
- **Stop Boost mode** appears while Boost is running.
- **Stop Maglev** shuts down background work until you open the app again.

The Quick Settings tile does the same from one tap: pause all while something runs, resume all while it is paused, or open Maglev when nothing is running.

## Keep downloads running

If downloads stop when the screen is off:

1. Allow notifications for Maglev. Without them, Android can stop background work sooner.
2. Open Android **Settings → Apps → Maglev → Battery** and set it to **Unrestricted**.
3. If your phone maker adds its own app killer, look it up on [dontkillmyapp.com](https://dontkillmyapp.com).
4. Check that a pause rule is not holding the transfer (Wi-Fi only, VPN only, battery, schedule).

Swiping Maglev away from Recents does not stop active downloads. **Stop Maglev** does. See [Downloads stop in the background](/maglev/docs/troubleshooting/background) for the full checklist.

## After a restart

**Resume after restart** in **Settings → Adding and finishing** decides whether Maglev picks downloads up again after your phone restarts. **Close when done** lets Maglev shut down by itself when everything finishes.
