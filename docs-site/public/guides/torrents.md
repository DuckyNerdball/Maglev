# Torrents and magnet links

_Learn what magnet links and .torrent files are, how to pick individual files before downloading in Maglev, and how to control seeding and sharing._

**Quick answer:** Tap any magnet link or .torrent file (or share it to Maglev), tick only the files you want, and tap **Download**.

## What is a torrent or magnet link?

A **torrent** downloads a file from other people who already have it (**peers**) instead of one central website. A **magnet link** is a short link that tells Maglev which torrent to find. Maglev hosts no files; whether a download is legal depends on the content and your country.

## Add a torrent

1. Tap a magnet link or `.torrent` file anywhere, or share it to **Maglev**.
2. Wait briefly for the file list to load if it is a magnet link.
3. Tick only the files you want to save.
4. Check the destination folder and tap **Download**.

You can also open **Transfers → +** to paste a magnet link or pick a `.torrent` file saved on your phone.

## Manage a torrent

Tap a finished torrent in **Transfers** to open its files right away. For an active or paused torrent, open it to see:

- **Files:** progress per file and what is selected.
- **Peers** and **Trackers:** who you are connected to and tracker status.
- **Pieces:** which parts of the file have arrived.
- **Recheck:** checks files on storage if something was moved or looks wrong.
- **Copy magnet:** copies the magnet link to your clipboard.

## Control mobile data and sharing

- Turn on **Stop when done** or cap upload speed under [Speed and sharing](/maglev/docs/settings#speed).
- Turn on **Only download over a VPN** or **Wi-Fi only** under [Network](/maglev/docs/settings#network).
- Configure ports, DHT, and encryption under [Advanced network](/maglev/docs/settings#advanced-network).

New to any of these words? Check the [Glossary](/maglev/docs/reference/glossary).

## Why is my torrent stuck?

A torrent is stuck when it has no one to download from, is held by a rule, or is waiting its turn. Maglev says which on the torrent's row or page: No one sharing, Waiting for Wi-Fi, Queued, Storage full, or Needs your choice.

- **Connecting to peers or Waiting for peers:** no data is coming yet. A torrent needs at least one person sharing it, so leave it running or try another copy.
- **No one sharing:** no peer has the files, or a magnet found no one to send its file list. Leave it running, and set how long Maglev waits under **Settings → Speed and sharing → Stop a stuck torrent after**. Some listings are no longer shared; the site's page or `.torrent` file may still work.
- **Queued:** only **Active downloads** run at once (3 by default). Wait, or raise it in **Settings → Speed and sharing**.
- **Waiting for Wi-Fi, VPN, charger, battery or your schedule:** the row names the rule. Change it in **Settings → Network**, **Power** or **Scheduling**, or tap **Resume anyway** when it is offered.
- **Storage full:** free up space, then resume.
- **Needs your choice or Files changed:** open the torrent and tap **Recheck**, or pick the folder again.
- **Checking files or Moving files:** Maglev is working; the bar shows progress.

A tracker that is down does not stop a torrent by itself: DHT and other trackers can still find peers, and the **Trackers** tab shows each one's status.

## Where are my torrent files saved?

Torrents save to the same download folder as everything else: `Download/Maglev` by default, then a type folder when **Sort by type** is on. A multi-file torrent gets its own folder named after it, and the largest file you ticked decides the type folder.

The Save to row on **Add torrent** shows the exact destination before you tap **Download**. Later, open the torrent in **Transfers** and its page shows the folder with **Open folder**. **Settings → Storage** changes the default folder, and a folder you pick for one torrent is used as it is.

## Getting unstuck

Torrents need at least one person sharing the files. If a torrent never starts or loses its files, see [Torrent error messages](/maglev/docs/errors/torrents) or [Common problems](/maglev/docs/troubleshooting/common-problems).
