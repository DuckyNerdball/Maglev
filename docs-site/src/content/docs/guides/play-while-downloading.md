---
title: "Play while downloading"
description: "Stream and watch or listen to a video inside an active torrent before the download finishes, using Maglev's built-in player or an external Android app."
sidebar:
  order: 11
---

A torrent's video or audio can play before the whole file arrives.

1. Open the torrent from **Transfers**.
2. Tap **Play**.

Maglev picks the largest video among the files you included, or the largest audio file if the torrent has no video. A finished file opens in your player. A file that is still downloading streams, as long as the file type can stream and the pieces needed so far are there.

## What Play does in each case

- **Paused by you**: Maglev resumes the torrent so it can play, and says **Resumed so it can play**.
- **Held by a rule** (Wi-Fi only, VPN only, battery, schedule): **Resume the download first.** The play button does not override a rule. Use **Resume anyway** on the card if you want to.
- **Phone storage full**: Maglev says **Phone storage is full. Free up space to keep downloading.** Play waits until you free space.
- **No playable file included**: Maglev says **There's nothing to play in this torrent yet.** Include a video or audio file in the torrent's file list.

On a finished torrent, tapping it in Transfers opens its files right away, so you can play or open any of them.

Play streams from the pieces on your phone and from peers, so it can pause if the connection drops. It does not re-encode anything.
