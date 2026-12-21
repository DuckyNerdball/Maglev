---
title: "Torrents and magnet links FAQ"
description: "Plain answers about torrent legality, privacy, seeding, peers and trackers, speed limits, and why a torrent or magnet link may stall in Maglev."
sidebar:
  order: 4
---

## Is torrenting legal?

It depends on the content and on the law where you live. Sharing a file through BitTorrent is legal in many places when you have the right to share it, and illegal when the content is copyrighted and you do not have permission. Maglev does not host, store or share any content: it is a torrent client on your phone, and you decide what you add. If you are unsure about a file, check the rules that apply where you are.

## Who can see my IP address?

As with any torrent client, the peers you connect to, the trackers and the DHT network can see your IP address and which torrent you are downloading or sharing. If you do not want that, use a VPN: **Settings → Network → Only download over a VPN** pauses downloads while no VPN is connected. With a debrid service turned on in **Settings → Debrid services**, the service downloads the torrent for you, so peers see its address, while the service sees the torrent and your account.

## Does Maglev upload?

Yes. A running torrent exchanges pieces with peers, and a finished torrent keeps sharing (seeding) by default. Maglev shares only the torrent's files, not anything else on your phone. To stop it, turn on **Stop when done** in **Settings → Speed and sharing** or in the torrent's ⋮ menu, or set **Share until I have uploaded N× the size** or **Share for at most**. **Share on mobile data** is off by default, so sharing waits for Wi-Fi on mobile data.

## What are peers, seeders and trackers?

**Peers** are other people sharing or downloading the same torrent. A **seeder** has the complete file. A **tracker** is a server that helps peers find each other, and **DHT** or **Local peer discovery** can find peers without one. The torrent's **Peers & Trackers** tab shows who you are connected to, and you can add a tracker there. A torrent with no seeders has nobody who can send you the complete file.

## Why does a torrent never start?

A torrent needs someone sharing it. With no seeders or peers it waits, and a magnet link shows **No one has sent the file list yet** after two minutes.

- A rule can hold it: **Wi-Fi only**, **Only download over a VPN**, battery, charging or a schedule. The card has **Resume anyway**.
- It may be queued: **Active downloads** sets how many run at once.
- **Settings → Network → Advanced** has **DHT**, **UPnP** and the **Incoming port**.

[Torrent error messages](/maglev/docs/errors/torrents#metadata-timeout) covers these.

## Does Maglev limit speed?

Maglev starts with no speed limit. In **Settings → Speed and sharing** you can set **Download limit** and **Upload limit** (from 0.1 to 1000 MB/s, or **No limit**), **Connections per torrent**, **Active downloads** and **Sharing at once**. A torrent's ⋮ menu has its own **Speed limit**, and a schedule rule can pause or limit speed at set times. If speeds stay low with no limit set, the usual cause is few seeders or a weak connection. See [Speed, queue and sharing](/maglev/docs/guides/speed-and-seeding).

## Can I use a magnet link without a .torrent file?

Yes. A magnet link tells Maglev which torrent to find, and Maglev gets the file list from peers before you pick files. Paste it on **Transfers → +**, or tap or share it, then choose files once they appear. If no peer answers in time, Maglev offers to add it anyway and keep looking, or you can try the site's `.torrent` file instead. You do not need a `.torrent` file to start.
