---
title: "Maglev glossary of terms"
description: "Plain-English explanations for words used across Maglev and its documentation, including magnet links, seeders, peers, HLS streams, SAF, and debrid."
sidebar:
  order: 2
---

Short, plain-English meanings for terms you may see in Maglev.

## Downloads and transfers

- **Transfer:** Any download or torrent shown on the Transfers tab.
- **Download:** A file saved from a link: a video, song, photo, document or installer.
- **Torrent:** A file shared between people directly instead of coming from one server.
- **Magnet link:** A short link starting with `magnet:` that tells Maglev which torrent to find.
- **Stream:** Video sent as small pieces, such as HLS or DASH. Maglev saves the pieces as one file.
- **Boost:** A mode that uses Wi-Fi and mobile data together for a download, with a daily mobile data limit.

## Sharing and peers

- **Peers:** Other people currently sharing or downloading the same torrent.
- **Seeder:** A peer with the complete file. A torrent with no seeders may wait forever.
- **Seeding (sharing):** Uploading pieces of a finished torrent so others can download it. **Stop when done** turns it off.
- **Tracker:** A server that helps peers find each other for a torrent.
- **DHT:** A way for torrents to find peers without a tracker server.

## Video

- **Video support (yt-dlp):** The built-in reader that turns public video and audio page links into downloadable files. Maglev updates it automatically on Wi-Fi.
- **DRM (protected video):** Digital locks that streaming services use to protect video. Maglev respects them.

## Files and storage

- **FAT32:** An older SD card format that cannot save any single file larger than 4 GB.
- **SAF folder:** A folder you picked with Android's picker. Maglev may copy each finished file into it.

## Services and browser

- **Debrid:** An optional paid cloud service that downloads a torrent for you and gives Maglev a direct download link.
- **Filter list:** A list of rules the Maglev browser uses to block ads, trackers and pop-ups.
- **Watch:** A saved search that Maglev checks again on a schedule.
- **Feed:** An RSS or Atom address that Maglev follows to add new items by rule.
- **Jackett / Prowlarr:** Your own indexer, which Maglev can search alongside its public sources.
