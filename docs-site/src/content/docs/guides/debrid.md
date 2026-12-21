---
title: "Debrid services with Maglev"
description: "Connect your own TorBox, AllDebrid, Real-Debrid, or Offcloud account to turn torrents into direct downloads inside Maglev without peer sharing."
sidebar:
  order: 16
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> Connect your account in <strong>Settings → Debrid services</strong>, then pick <strong>Debrid</strong> when you add a torrent.
</div>

A **debrid** service downloads a torrent on its own servers, then gives you the files over a fast direct link. It is a paid service you sign up for yourself. Maglev works the same without one.

## Connect a service

1. Open **Settings → Debrid services**.
2. Turn on **Use debrid**.
3. Tap a service under **Services**: **TorBox**, **AllDebrid**, **Real-Debrid** or **Offcloud**.
4. Sign in on the service's website with the code or PIN Maglev shows, or paste an API key.

Every debrid service in Maglev is marked Experimental. Each needs a paid plan with that service that allows app access, and may not work for every account. TorBox Free accounts work on TorBox's website; a paid TorBox plan lets Maglev use them.

## Add a torrent with debrid

When **Use debrid** is on, Add torrent shows a choice between **Direct** and **Debrid · \<service\>**. **Direct** downloads from people sharing the torrent; **Debrid** asks the service to fetch it and then saves the files to your phone.

Under **Settings → Debrid services → Adding torrents**:

- **Default for new torrents** is the choice Add torrent starts on. You can change it for each torrent.
- **If the service doesn't have it** chooses what happens when the service has not cached the torrent yet: **Ask**, **Fetch it there** (uses one of your account's active downloads), or **Download directly**.
- **Remove from the service after download** frees your account's space once the files are on your phone.

## Privacy

The service sees each torrent you send it and your IP address. Peers see the service, not you. With Debrid, a magnet is not looked up through peers.

## Limits

- A debrid service can refuse a torrent, run out of slots, or be down. Maglev offers to download directly instead.
- Disconnecting a service stops the transfers using it. Unfinished files stay in your downloads and nothing is deleted.
- Debrid handles torrents. File and video links download the usual way.
