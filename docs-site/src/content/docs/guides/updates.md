---
title: "Updating Maglev and video support"
description: "Update the Maglev Android app, refresh yt-dlp video support and filter or source lists, verify signed releases, and control automatic update checks."
sidebar:
  order: 25
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> <strong>Settings → Updates</strong> holds app updates, video support and the lists. Check now, or let Maglev check once a day.
</div>

<figure class="maglev-shot">
  <img src="/maglev/docs/screens/updates-01-app.webp" alt="Updates settings: app version 1.7, Check for updates (up to date), the three update modes with Download on Wi-Fi selected, and the automatic check switches." width="540" height="1200" loading="lazy" />
</figure>

Maglev updates in three separate ways. Each has its own row in **Settings → Updates**.

## The app

- **App version** shows what you run.
- **Check for updates** looks for a newer release now.
- **When an update is found** picks what happens next: **Tell me**, **Download on Wi-Fi, then ask**, or **Install automatically**.
- **Check automatically** lets Maglev check once a day, even while it is closed.
- **Check for updates another way** uses GitHub directly when the signed update information cannot be verified. Maglev still checks the file before it installs, and you confirm the install.
- **Show new features after updates** turns the short What's new window on or off.

Updates are signed and verified. If Android asks to allow installing apps from Maglev, allow it for this source: Maglev only installs what it downloaded and checked.

Only install Maglev from [github.com/Kaos599/Maglev](https://github.com/Kaos599/Maglev) or [harshdayal.dev/maglev](https://harshdayal.dev/maglev). A copy built by someone else cannot update itself, and the Updates page says so with a link to GitHub.

## Video support

Video sites change their pages all the time, so Maglev updates its video support (yt-dlp) separately:

1. Open **Settings → Video sites**.
2. **Check now** looks for a newer video support and **Update now** installs it.

Automatic updates use Wi-Fi only. **Update on mobile data** lets them use your data plan too, and a manual Update now may use mobile data because you asked.

## Lists

Ad block lists, search sources and trackers are downloaded files, so they update without an app update:

- **Update lists automatically** turns the daily check on or off.
- **Filter lists** shows when they last updated. **Update now** refreshes them.
- **Search sources and trackers** does the same for torrent search.

A list that cannot be downloaded is tried again later, and a broken list is never applied: Maglev keeps the last good one.
