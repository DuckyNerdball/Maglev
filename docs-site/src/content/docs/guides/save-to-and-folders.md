---
title: "Save to and saved folders"
description: "Choose a save folder for one download in Maglev, pin and reuse saved folders, and change the default download location on your Android phone."
sidebar:
  order: 8
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> <strong>Save to</strong> on any add screen picks where this download goes. Saved folders keep the ones you use most.
</div>

Every add screen, and the browser's download card, shows a **Save to** card. This page covers the choices on it, the folders Maglev remembers, and how they meet **Sort by type**.

## The Save to card

The line under the title is the exact destination for this download, for example `Download/Maglev/Videos`.

Below it are chips: **Default**, the type folder Maglev read from the file (such as **Videos**), your three most recent saved folders, and **More**. **Default** sends the file straight into your download folder, a type chip sends it to that type folder, and a saved folder chip sends it to that folder.

Tap **More** to see every choice in one sheet: **Default folder**, all **Type folders**, and your own folders under **Your folders**. The bottom of the sheet has two ways to add one:

- **New folder** makes a folder inside your download folder. Type a name and tap **Use folder**. If a folder with that name already exists, Maglev uses it.
- **Choose from phone** opens Android's folder picker.

A pick applies to this download only. The card then reads **Only for this download**, and your default folder stays as it is.

## Saved folders

When you pick or name a folder and Maglev can write to it, the folder joins your saved list. Maglev keeps the 20 most recent, newest first, so a new one pushes the oldest off. The download folder and the type folders never join the list, because they already have their own chip. A folder you used moves to the front after a download is added.

To review or clean the list, open **Settings → Storage → Saved folders**. Each row shows the folder's short name and its path. Tap the trash icon to remove one. A notice with **Undo** appears for a few seconds, and **Undo** puts the folder back in its old place unless you added it again in the meantime. **Clear all** empties the list after a confirmation.

Removing a folder takes it off the list only. Your files stay where they are.

## Sort by type and a folder you pick

With **Sort by type** on and nothing picked, Maglev sorts the download into its type folder. When you pick a folder of your own, Maglev uses it as it is: the file goes straight into that folder.

If you pick your download folder, the card selects **Default**. If you pick one of the type folders, the card selects that type rather than saving a duplicate.

## Type folders

The type folders are **Videos**, **Music**, **Documents**, **Archives**, **Apps**, **Images** and **Other**. Sorting is on for a new install; an install carrying settings from an older version keeps it off until you turn it on. You can rename any type folder under **Settings → Storage → Type folders**. Each name must be unique, ignoring case.

## Folders from Android's picker

When you pick a folder through Android's picker, Android grants access through the Storage Access Framework (SAF). Maglev writes directly into folders it can reach with a plain path. For the others, it downloads into its own storage first and copies the file into your folder when the download finishes. The caption under **Download folder** in **Settings → Storage** tells you which case applies: **Files are saved straight to this folder** or **Files are copied there when they finish**.

If a saved folder was moved or deleted, or its access was removed, the card says **Maglev can't save to** its name and offers **Pick again**. Start and Add to queue wait until you pick a folder that works.

## Change the default folder

Open **Settings → Storage**, then tap **Change folder** and choose one in Android's picker. Tap **Use default folder** to return to `Download/Maglev`.
