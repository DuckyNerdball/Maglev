---
title: "Backup and restore settings"
description: "Export your Maglev settings, bookmarks, saved folders, feeds, and source lists to one backup file, and choose what to restore on a new Android phone."
sidebar:
  order: 26
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> <strong>Settings → Backup and restore → Export backup</strong> saves your setup to one file. Restore lets you pick what to bring back.
</div>

A backup is one file with your Maglev setup, so a new phone does not start from zero.

## Make a backup

1. Open **Settings → Backup and restore**.
2. Tap **Export backup**.
3. Pick where to save the file.

**Include stats** adds your download history to the file. Stats include the names of what you downloaded and the sites they came from, so leave it off if you would not want to share that file.

The screen remembers when you last made one ("Last backup 2 d ago") and says "No backup yet" until you do.

## Restore a backup

1. Tap **Restore from backup** and pick the file.
2. Maglev shows what the file holds and how much of each part.
3. Under **What to restore**, turn off anything you do not want: **Settings**, **Search sources**, **Feeds, rules and watched titles**, **Schedule**, **Assistant**, **Torrents**, **Downloads**, and **Stats** if the file has them.
4. Tap **Restore**.

Restoring settings replaces the settings on this phone, so Maglev asks **Replace your settings?** first. Bookmarks are added to yours instead of replaced. Torrents and downloads are added paused, and because the files themselves are not in the backup, Maglev checks the saved folder first.

## What stays on your phone

A backup holds your setup, not your secrets. Passwords, API keys and tokens stay on the phone. Downloaded files, browsing history, chat history and the crash log stay there too.

That also means a restored debrid, assistant or OpenSubtitles connection needs its key again.

## Move to a new phone

1. On the old phone, export a backup.
2. Copy the file to the new phone.
3. Install Maglev there and go through the first-launch steps.
4. Restore the backup and pick what you want.
5. Re-enter any API keys, and set your download folder again if it is a different device.
