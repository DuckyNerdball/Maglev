---
title: "Permissions and first launch"
description: "See what Maglev's first-launch permission screens ask for on Android, what happens if you allow or skip each one, and where to change them later."
sidebar:
  order: 2
---

When you open Maglev for the first time, a few short screens set up notifications, the download folder, background running and mobile data. You can accept each one or move on, and every choice can be changed later.

## The steps, in order

1. **Welcome.** **Get started** moves to the next step. **Skip setup** finishes setup at once and keeps the default settings.

2. **Notifications** (Android 13 and newer only). Maglev asks to notify you when a download finishes and to show its progress. **Allow** opens Android's notification prompt. **Not now** moves on without it. On Android 12 and older this step is not shown, because those versions have no notification permission to ask for.

3. **Download folder.** The screen shows where finished files go, `Download/Maglev` by default. **Use this folder** keeps it. **Choose another…** opens Android's folder picker. **Skip** keeps the current folder. On Android 10 and older, **Use this folder** also asks for storage access, because saving into a public folder needs it. If you refuse, the step shows a warning and stays open. If the folder you pick cannot be written to directly, Maglev copies each file into it when the file finishes, and the screen says so.

4. **Keep running.** Android may stop downloads to save battery. **Allow** opens Android's battery settings with a request to exempt Maglev, so downloads can keep going in the background. **Skip** leaves the setting as it is.

5. **Mobile data.** Choose **Wi-Fi only** or **Wi-Fi and mobile data**, then tap **Continue**. **Wi-Fi and mobile data** is selected at first. **Wi-Fi only** makes downloads wait until you are on Wi-Fi. **Continue** saves the choice and finishes setup.

## What the screens look like

<div class="maglev-shots">
  <figure class="maglev-shot">
    <img src="/maglev/docs/screens/permissions-01-welcome.webp" alt="First launch: Download almost any link, with Get started and Skip setup." width="540" height="1200" loading="lazy" />
  </figure>
  <figure class="maglev-shot">
    <img src="/maglev/docs/screens/permissions-02-notifications.webp" alt="The notifications step: Know when it is done, with Allow and Not now." width="540" height="1200" loading="lazy" />
  </figure>
  <figure class="maglev-shot">
    <img src="/maglev/docs/screens/permissions-03-folder.webp" alt="The download folder step: Download/Maglev, with Use this folder, Choose another… and Skip." width="540" height="1200" loading="lazy" />
  </figure>
  <figure class="maglev-shot">
    <img src="/maglev/docs/screens/permissions-04-background.webp" alt="The keep-running step: Keep running, with Allow and Skip." width="540" height="1200" loading="lazy" />
  </figure>
  <figure class="maglev-shot">
    <img src="/maglev/docs/screens/permissions-05-mobile-data.webp" alt="The mobile data step: Wi-Fi only or Wi-Fi and mobile data, with Continue." width="540" height="1200" loading="lazy" />
  </figure>
</div>

## If you tap Not now or Skip

- Notifications: Maglev cannot show download progress or finished notices, and Android does not show its download service notification. Downloads still run while the app is open, but Android is more likely to stop them in the background.
- Download folder: Maglev keeps the folder already shown on the screen.
- Keep running: nothing changes, and Android may stop downloads while the phone is idle.
- **Skip setup** on Welcome: all defaults apply, including downloads over mobile data.

## Change a choice later

- Notifications: Android Settings → Apps → Maglev → Notifications.
- Battery: Android Settings → Apps → Maglev → Battery, then allow unrestricted background use. The exact label depends on your Android version.
- Download folder: in Maglev, Settings → Storage.
- Mobile data: in Maglev, Settings → Network → Wi-Fi only.
- Storage access on Android 10 and older: Android Settings → Apps → Maglev → Permissions → Storage.
