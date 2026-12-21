---
title: "Download stats and history"
description: "View what you downloaded in Maglev, total data saved, source breakdowns, and records, and choose how long Maglev keeps local download history."
sidebar:
  order: 28
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> Stats adds up what you downloaded on this phone: bytes, time, sources, speeds, blocked ads and records. Nothing leaves the phone.
</div>

<figure class="maglev-shot">
  <img src="/maglev/docs/screens/stats-01-overview.webp" alt="Stats on Week and Overview: 0 B downloaded, the pixel-city chart with the train on today, and the Finished, Time spent, Top place and Blocked tiles." width="540" height="1200" loading="lazy" />
</figure>

Stats is the record of your downloads on this phone: how much came in, from where, how quickly, and what the browser blocked. It is read from local tables, and nothing is sent anywhere.

## What Stats counts

Maglev keeps one row for each finished download: size, time taken, Wi-Fi and mobile bytes, retries, kind, file name, source, site name (host only), format and length. Rows are kept for a year.

It also keeps daily totals (bytes, finished, failed, time spent, and ads and trackers blocked as one overall figure) and monthly totals, where rows older than a year are folded in.

File names stay on the phone. Page addresses, page titles and search words are never kept.

## Pick a range

Choose **Week**, **Month**, **Year** or **All** at the top. A week starts on Monday. The arrows step one range back or forward, stopping at your first recorded day and at today. For a week, month or year, the big number is what you downloaded in that range, compared with the range before.

## The six sections

Six chips sit under the range: **Overview**, **Cargo**, **Saved**, **Speed**, **Blocker** and **Records**.

- **Overview** is the pixel city. Each building is one day (Week and Month), one week (Year) or one month (All); taller means more downloaded. Drag the train along the rail, or use the arrows, to read one. The four tiles below open their sections: **Finished** (with failed), **Time spent** while downloading, **Top place** (its share of finished bytes) and **Blocked** (ads and trackers).
- **Cargo** shows where finished downloads came from: **Torrents**, **Video sites**, **File links**, **Browser**, **Debrid**, **Shared to Maglev**, or **Unknown** for older ones. Switch between **Size** and **Count**. **Top stations** ranks sites the same way; a torrent has no site and is left out.
- **Saved** is what the downloads were: **Video** time from video sites, **Songs** and albums, **Photos**, and **Other files**. It also lists record holders such as **Biggest** and **Longest wait**, with no names shown, and the **Quality and format** you pick most.
- **Speed** shows your top speed, average speed by source, and Boost mode when you have used it, split into **Wi-Fi** and **Mobile** bytes. **Busiest day and hour** is a heatmap you can tap or drag, and a histogram groups downloads by speed in MB/s.
- **Blocker** counts what the browser's ad blocker stopped: **Ads**, **Trackers** and cookie notices, overall and never per site. **Data not loaded** and **Time not waited** are estimates, about 24 KB and 0.3 seconds per blocked request, and **How the estimates work** explains the sum.
- **Records** holds your streak, milestone tickets such as your first 100 GB or 1,000 downloads (locked ones show progress), the **Year in review** card, and the **Departure board** of raw numbers for the range.

## Keep stats, or forget them

The ⋮ menu opens **Stats options**:

- **Keep stats** turns counting on or off. Off, nothing new is recorded; what is kept stays until you forget it.
- **Share year card** appears when the year card is offered.
- **What Stats keeps** lists what is stored and for how long.
- **Forget history** removes every recorded download, day and month after you confirm. Your downloaded files stay, and it cannot be undone.

With stats off, the screen shows **Stats are off** and a **Turn on stats** button.

## Year in review

From 1 December to 31 January, Maglev offers a card for the year: **Share card** in **Records**, or **Share year card** in the ⋮ menu. Choose what it shows under **Show on the card**, then tap **Share image**. The picture is drawn on the phone, and it leaves only when you pick an app in Android's share sheet. It holds amounts and at most one site name, never titles, file names, page addresses or search words.

## Stats in a backup

In **Settings → Backup and restore**, turn on **Include stats** before you export. On restore, the preview has a **Stats** switch too. Stats include the names of what you downloaded and the sites they came from, so leave them out if you would not share that file.
