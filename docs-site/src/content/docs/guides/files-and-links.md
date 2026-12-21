---
title: "Files, links and batches"
description: "Download direct HTTP files, refresh expired links, save cloud share links, and queue multiple downloads with pause, resume, and retry in Maglev."
sidebar:
  order: 5
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> Paste a direct file link, or a public Google Drive, OneDrive, SharePoint or MediaFire share link, and Maglev downloads it in parts with pause, resume and retry.
</div>

Maglev handles ordinary file links alongside video pages and torrents. When you paste or tap a direct download link, Maglev downloads it in multiple parts when the server supports resuming, and pauses or retries automatically if your connection drops.

## Parts

**Parts** is how many pieces Maglev downloads at the same time for one link. It shows on the add screen for a file link, and it starts at your default from **Settings → Adding and finishing → Parts per download**. Tap **Change** to pick another number for this download only; your default stays as it is.

Some downloads show one part and the row says why: **size unknown**, **small file**, or **this server can't be split safely**. Maglev picks one part there on purpose, because splitting could give you a broken file.

## Expired or broken links

Temporary download links (common on file hosts and cloud drives) expire after a short time. When a download pauses with an expired link message, open the transfer detail screen:

- Tap **Update link** to paste a fresh link and keep the progress you already downloaded.
- Tap **Start over** if the file on the server changed and needs a clean download.

## Cloud share links

Maglev recognizes public share links from **Google Drive**, **OneDrive**, **SharePoint**, and **MediaFire**. They download directly. For a private file, a link that needs a login, or a share that is rate-limited, open the link in your browser and download from there.

## Adding many links at once

Transfers → + reads a pasted list or a `.txt` file, lets you tick what you want on a Review screen, and adds it in one go. The full walkthrough is in [Add many links at once](/maglev/docs/guides/multiple-links).

For more direct-link errors, see [Links and files error messages](/maglev/docs/errors/links-and-files).
