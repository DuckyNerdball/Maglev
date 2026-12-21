---
title: "Managing transfers and queues"
description: "Understand what every Maglev Transfers card shows, and how to filter, sort, pause, resume, retry, reorder, queue, and remove downloads on Android."
sidebar:
  order: 18
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> The <strong>Transfers</strong> tab lists every download and torrent. Filter, sort, swipe, select, pause all, or queue what should start later.
</div>

<figure class="maglev-shot">
  <img src="/maglev/docs/screens/transfers-01-empty.webp" alt="The Transfers tab after setup: an empty list with Add a link, Open a .torrent file, and the Search and Browser shortcuts." width="540" height="1200" loading="lazy" />
</figure>

The **Transfers** tab lists everything you have added: torrents, link downloads and debrid jobs, in one list. Tap a card to open its page.

## What a card shows

Each card shows the name, a progress bar and one status line.

The left of the status line says what is happening, with the percent while it matters. The right shows one value: the speed while data is flowing, else how much has arrived (**320 MB of 2.1 GB**), else the size, else a dash.

The card's button is the one action that fits now: **Pause**, **Resume**, **Open**, **Retry**, **Keep trying**, **Choose folder**, or **Change in Settings**. A **Play** button appears when the file can be played while it downloads.

## What the status words mean

- **Downloading**: data is arriving. When Maglev knows how long is left, the line says **12 min left** instead.
- **Connecting to peers**: nothing has arrived yet. When peers connect, it says **Connected to N peers, waiting for data**.
- **Waiting for peers**: some data arrived, but nothing is arriving now.
- **Done · Seeding**: every file is here and it is sharing them with others. The right side shows the upload speed. It shares until you pause it or a sharing limit stops it.
- **Paused**: you paused it, or a rule holds it. The line names the reason: **Waiting for Wi-Fi**, **Storage full**, **Queued · 3 at a time**, **Paused by your schedule**, **Sharing waits for Wi-Fi**. The card's button opens the setting that changes it when one exists.
- **Done**, or **Done in 2 min 41 s**: the download is finished.
- An error line, such as **Can't reach anyone right now.**, means something went wrong. The button offers the next step, often **Retry**.

A card can also say **Checking** while stored files are checked, **Getting info** while a magnet link is read, and **Moving files** while finished files move to your folder.

## Filter, sort and search

The chips are **All**, **Downloading**, **Seeding**, **Paused**, **Done** and **Errors**, each with a count. A finished torrent whose files were removed outside Maglev waits under **Paused**, never **Done**, until you fix it.

The sort button opens **Sort by**: **Name**, **Progress**, **Download speed**, **Upload speed**, **ETA**, **Size**, **Date added**, **Recent activity** or **Ratio**, in **Ascending** or **Descending** order. The default is **Recent activity**, newest first. The search button filters the list by name.

## Pause, resume and remove

- Swipe right on a card to pause or resume it. The panel offers only what the button offers.
- Swipe left on a torrent or link download to remove it from the list. The files stay on your phone, and the notice offers **Undo** for 5 seconds (longer if Android's accessibility timeout asks for longer). A debrid job opens a Remove sheet instead.
- Long-press a card to select it, then tap more cards. The header shows the count, select all and a close button. The bar at the bottom has **Pause**, **Resume** and **Delete**.

**Delete** asks what to do with the files. **Keep files** removes the transfers from the list and offers Undo. **Delete files** asks again, shows the size, and then deletes them from your device for good. When nothing was downloaded, it only offers **Remove**. A debrid job also leaves the service, so it has no Undo.

Turn swipes off in **Settings → Appearance → Swipe to pause or remove**. Screen readers still get the card's actions, including Remove.

## Clear finished and the menu

On the **Done** filter, a **Clear finished** button appears beside the count of finished transfers. The **More** menu has **Clear finished…** too. Finished transfers leave the list, anything still seeding stops, and the files stay on your device.

The same menu holds:

- **Open download folder**: shows your downloads in the Files app.
- **Pause all** and **Resume all**: the same controls as the notification. **Resume all** leaves the **Not started** rows alone; their group has **Start all**.
- **Show hidden messages (N)**: swipe a message on the bar above the list to hide it, and this puts the hidden ones back.

## The queue

**Add to queue** adds a download without starting it. It waits paused and marked as not started, and a notice with **View** takes you to Transfers.

Not started rows sit at the top under **Not started · N**. **Start all** starts them one by one in the order shown and reports what happened: **Started 3.**, **2 wait for free space.**, **Couldn't start 1.**

The queue is separate from **Active downloads** in **Settings → Speed and sharing**, the number of transfers that run at once. Extra ones show **Queued · 3 at a time** and start by themselves when a place frees. A row under **Not started** waits for you, not for a place.
