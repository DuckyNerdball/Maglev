# Torrent error messages

_Fix error messages when adding or downloading a torrent or magnet link in Maglev, including invalid links, tracker failures, and stalled peers._

Messages you may see when adding a magnet link or `.torrent` file, or while a torrent runs.

Related: [Torrents and magnet links](/maglev/docs/guides/torrents) · [Speed, queue and sharing](/maglev/docs/guides/speed-and-seeding)

## Messages

### That link is not a valid torrent

The magnet link or `.torrent` file is incomplete or unreadable.

**What to do:** Copy the full magnet link or download the `.torrent` file again.

Code: INVALID_SOURCE

### Couldn't read that file

The `.torrent` file could not be opened or parsed.

**What to do:** Download the `.torrent` file again and share or open it with Maglev.

Code: FILE_UNREADABLE

### Already in your list

This torrent is already in Transfers.

**What to do:** Open it from Transfers instead of adding it again.

Code: DUPLICATE

### No peers answered with the file list

Maglev waited for someone sharing this torrent to send its file list, and no one replied.

**What to do:** Keep it running for a few minutes, check your network or VPN, or try a torrent with more peers.

Code: METADATA_TIMEOUT

### Tracker problem

A tracker did not answer or returned an error.

**What to do:** Torrents can still find peers through other trackers or DHT. Check the **Trackers** tab for details.

Code: TRACKER

### Files are missing

The downloaded files were moved, renamed or deleted outside Maglev.

**What to do:** Tap **Recheck** if you moved them back, or remove the torrent.

Code: FILES_MISSING
