---
title: "Files already on your phone"
description: "What Maglev checks when files for a torrent, link or video are already in the download folder, and what each choice does."
sidebar:
  order: 17
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> When files with the same names are already in the folder, Maglev shows them first and asks before it changes anything.
</div>

When you add a torrent, link or video and the folder already holds files with the same names, Maglev looks before it writes. The first counts come from names and sizes; contents are read only when a file is checked.

## The "files already here" sheet

For a torrent, the sheet says **5 files already here** with a line such as **4.2 GB of 21.4 GB**. It offers three choices:

- **Continue** checks the files that are there and keeps every part that matches.
- **New folder** adds the torrent somewhere else and leaves the old files alone.
- **Not now** closes the sheet. The torrent waits, marked **Needs your choice**, and **Choose folder** opens the sheet again. A link or video waits with **Already here · choose** on its card.

Maglev reaches another app's files through Android's folder picker: files from an earlier install belong to another app, and Android 11 and later requires you to allow the folder. **Continue** opens that picker (if a folder you allowed already covers it, the picker does not open). Maglev reads each file through that permission, copies it, checks the copy and swaps it in. Files an earlier install made stay as they are, so Maglev asks for a different folder.

## Checking files

The page shows **Checking files** with a bar such as **2.6 GB of 4.2 GB checked**. Each file that was there gets a row: **Ready**, **Different**, **Checking**, or **Waiting**. One row counts the files that are **Not here**. **Cancel** drops the copy in flight, leaves its original as it was, and keeps the files already taken over.

If a copy does not fit, Maglev shows **Can't use these files** with the reason, such as **Not enough space · 3.1 GB more**, and offers **New folder** or **Not now**.

## Files are different

When files were there but match nothing, the sheet lists them and says **2 files are different**. You choose:

- **Skip them** keeps the files exactly as they are and marks them **Skip**. Everything else downloads.
- **Replace** deletes them from your phone and downloads them again.
- **New folder** adds the torrent in another folder instead.

Files that differ are never written over or deleted without your answer. If another app makes a file again at a name Maglev just took over, Maglev saves its copy beside it and the sheet says **Maglev's copy is saved as ...**.

A link or video works the same: **Already downloaded** or **Same name already here**, with **Keep file** or **Download again**; **Part already here**, with **Continue** or **Start over**. **Download again** saves a copy under a new name.

## File priority: First, Normal, Skip

On a torrent's Files tab, select files, or tap one that is not finished, and choose **First**, **Normal** or **Skip**.

- **First** is fetched before the other files: an earlier turn, not more speed.
- **Normal** downloads in torrent order with the rest.
- **Skip** leaves the file on your phone and stops downloading it. **Remove** deletes it.

Changes apply at once. A finished file cannot be skipped: Maglev says so and points to **Remove**. At least one file must stay included.

## Remove files

**Remove** in the selection bar, or **Remove file** in a file's sheet, asks first: **Remove 2 files?** with **Deletes 1.4 GB from your phone and stops downloading them. Other files keep going.** This deletes data and cannot be undone. The torrent stays in Transfers with those files skipped.

Removing the whole download is separate: a finished download offers **Remove (keep file)** or **Remove and delete file**, then asks again with **Delete the file?**; a torrent offers **Remove from list** or **Delete with files**.

## Recheck

When a finished torrent's files changed on disk, Maglev holds it and shows **Files were changed after downloading. Recheck before sharing them?** with **Recheck** and **Stop sharing**. **Recheck** checks every piece again: pieces that no longer match download again, and the hold ends. It is also the way out when files were deleted outside Maglev: missing files download again. You also find it under **More options** → **Fix problems…** → **Recheck files**. It is off while a check runs, while files move, and when the SD card is gone.
