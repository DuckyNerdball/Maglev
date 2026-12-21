---
title: "Common Maglev problems and fixes"
description: "Quick answers for the most common issues in Maglev on Android: stalled torrents, missing files, slow speeds, failed video links, and paused downloads."
sidebar:
  order: 2
---

## Download stuck at Waiting

A rule is probably holding it. Check whether you are on mobile data with **Wi-Fi only** turned on, without a VPN when **Only download over a VPN** is on, below your battery limit, or outside your schedule. Check **Settings → Network**, **Power**, and **Scheduling**.

## Stops when the screen is off

Android or your phone maker may be putting Maglev to sleep in the background. See [Downloads stop in the background](/maglev/docs/troubleshooting/background).

## Torrent never starts or has no peers

A magnet link needs at least one connected peer to fetch its file list. Wait a few minutes, check your VPN and network settings, and confirm other torrents work. See [Torrent error messages](/maglev/docs/errors/torrents#metadata-timeout).

## Video says it needs sign-in

Some sites hide public or private posts behind an account check. Open **Settings → Video sites → Sites that use your account** to sign in through Maglev's browser. Private tabs do not use account cookies. See [Video site error messages](/maglev/docs/errors/video-sites#site-needs-login).

## Saved to the wrong folder or can't find my file

By default, Maglev saves to `Download/Maglev`. Check **Settings → Storage** for the download folder and whether **Sort by type** is on. See [Where files go](/maglev/docs/guides/storage-and-folders).

## App closes at launch on an older phone

Older Android 7 fixes landed in recent releases. Install the latest release APK for your phone architecture (`armeabi-v7a` for older 32-bit phones, `arm64-v8a` for most modern phones). See [Install Maglev](/maglev/docs/start/install).

## Share to Maglev does nothing

Try copying the link and opening **Transfers** instead; Maglev offers the copied link in a bar at the top. If a specific app shares a broken link shape, report it with **Settings → About → Report a bug**.
