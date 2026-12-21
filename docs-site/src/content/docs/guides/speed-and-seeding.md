---
title: "Speed, queue and sharing"
description: "Set download and upload speed limits, connections per torrent, active transfer counts, and automatic rules for when torrents stop sharing in Maglev."
sidebar:
  order: 15
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> <strong>Settings → Speed and sharing</strong> sets speed limits, how many transfers run at once, and when a torrent stops sharing.
</div>

Torrent and link speed is limited by your connection, the people sharing the file, and Maglev's own settings. Settings for this live under **Settings → Speed and sharing** and **Settings → Network**.

## Speed

- **Download limit** and **Upload limit** cap how fast Maglev may go. Pick a number or **Unlimited**.
- **Connections per torrent** is how many peers one torrent may connect to. More can help on a busy torrent and costs more battery.

A speed limit applies to everything. For one link download, you can also set a limit in its own sheet.

## Queue

- **Active downloads** is how many torrents run at once. Extra ones wait in the queue.
- **Sharing at once** is how many finished torrents may share at the same time.
- **Give up on a stuck torrent after** frees the place of a torrent that finds no one. It shows "No one is sharing this yet" with **Keep trying**.
- **Stop when done** stops a finished torrent instead of sharing it.
- **Share until I have uploaded N× the size** and **Share for at most** stop sharing at a ratio or a time you choose.

A torrent's own ⋮ menu can override these for that torrent.

## Seeding and mobile data

Seeding is uploading the parts you already have to other people. It uses your upload, and on mobile data it uses your data plan. **Share on mobile data** in **Settings → Network** decides whether it may. **Wi-Fi only** and **Only download over a VPN** hold transfers too; their cards say which rule is holding them and offer **Resume anyway**.

## Peers, trackers and ports

- **Peers** are other people with the file. **Seeders** have all of it.
- **Trackers** help peers find each other. **DHT** and **Local peer discovery** find them without a tracker.
- **Incoming port**, **UPnP**, encryption and the IP blocklist live under **Settings → Network → Advanced**. Changing them asks you to restart the downloader.

## Making it faster

1. Few seeders: open the torrent and check its peers and trackers.
2. A pause rule: look for a card that says why it is held.
3. A speed limit, or too many active downloads.
4. Wi-Fi or VPN conditions, or a weak connection.
5. The source itself is slow. Try another result.
