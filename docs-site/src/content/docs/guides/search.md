---
title: "Search torrent sources"
description: "Search the sources you turned on, sort and filter results, and connect Jackett or Prowlarr."
sidebar:
  order: 12
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> Type a title in the <strong>Search</strong> tab. Maglev asks every source you turned on and merges the results.
</div>

<figure class="maglev-shot">
  <img src="/maglev/docs/screens/search-01-empty.webp" alt="The Search tab: the name field, All, Movies, TV, Anime and Music chips, and Search 6 sources at once with Add sources." width="540" height="1200" loading="lazy" />
</figure>

The **Search** tab searches the torrent sources you enabled in **Settings → Search sources**.

## Search and filter

Type a title and search. Above the results you see how many were found and a line about the sources.

- **Best match** (the default) puts results that contain every word you typed first, then the most shared.
- **Most shared** sorts by seeders.
- The size slider hides results that are too small or too big, and **Custom size** takes an exact range such as 1.5 GB to 4 GB.
- **Hide torrents no one is sharing** removes results with zero seeders.
- **Reset** restores the default sort.

Tap a result to open **Add torrent** with its file list, or use its menu to copy or share the magnet without adding it.

## Sources

- **Show adult sources** keeps 18+ sources hidden until you turn it on. Their results then appear under the **Adult** chip; **Include adult results in All** mixes them into normal results.
- **Warn about risky sources** marks results from sources known for bad uploads.
- A source that fails repeatedly rests for a few minutes and stops slowing the search.
- **Clear robot-check passes** forgets the "I'm not a robot" checks a site remembered.
- Free books from Project Gutenberg and audiobooks from LibriVox are sources too. They open as normal file downloads, not torrents.

## Jackett and Prowlarr

If you run your own indexer, add its Torznab address in **Settings → Search sources**. Its results appear beside the public ones.

## Sources update themselves

The source list is signed and updated without an app update. Check the time under **Settings → Updates → Search sources and trackers**, or tap it to check now.

## No results

- Try fewer, shorter words.
- Turn on more sources.
- Check the sources line: a site that did not answer is named there with its reason.
- Adult results need the Adult chip or the mixed setting.
