# Where downloaded files go

_Find saved files in Download/Maglev, pick a custom folder or SD card on Android, understand copy-on-complete, and avoid the FAT32 4 GB file size limit._

**Quick answer:** By default, Maglev saves everything inside Download/Maglev on your phone so file managers and gallery apps can see it right away.

## Where did my download go?

Finished downloads are in `Download/Maglev` unless you changed the folder or picked one for that download. With **Sort by type** on they are one level deeper, in **Videos**, **Music**, **Documents**, **Archives**, **Apps**, **Images** or **Other**. Open the item in **Transfers** and tap **Open folder** to see it.

If it is not there:

- **Still downloading:** it is in **Transfers**, not in the folder yet. A finished torrent can show **Moving files** while it moves into place.
- **You picked a folder:** a folder chosen for one download is used as it is, with no type folders.
- **Folder access was lost:** Maglev saves to app storage and the Storage page says so. Pick the folder again.
- **The file was deleted outside Maglev:** the item says **File deleted outside Maglev** and offers **Download again**.

**Settings → Storage** shows the current Download folder and the type folder names.

  ![Storage settings: Download/Maglev, Change folder, Sort by type on, and the type folders Videos, Music, Documents, Archives, Apps, Images and Other.](/maglev/docs/screens/storage-and-folders-01.webp)

## Default folder

Downloads go to `Download/Maglev` in internal storage. On a new install, **Sort by type** is on too, so finished files also go into a folder for their kind: **Videos**, **Music**, **Documents**, **Archives**, **Apps**, **Images** or **Other**. Turn it off, or rename its folders, in **Settings → Storage**.

## Pick another folder

1. Open **Settings → Storage**.
2. Tap **Change folder**.
3. Choose a folder using Android's folder picker and grant access.

A folder you pick for one download is used as it is, without type folders.

## Free up space

Maglev checks free space and pauses downloads before your phone fills up. When that happens, the storage notice offers **Free up space**. The same screen opens from a torrent's page. It shows what is free now, how much Maglev keeps free for your phone, and your finished downloads largest first, so you can remove the ones you no longer need. Removing a download deletes its files, and the screen confirms the total size first.

## Why can't I save to my SD card?

An SD card formatted as **FAT32** cannot hold a single file larger than **4 GB**. Maglev doesn't refuse a bigger download when it starts, so you find out late. Most cards get each file as a copy when its download finishes: that copy fails, Maglev keeps the finished file on your phone and shows **Couldn't save to your folder**, and it tries the copy again when you pick the folder again or Maglev restarts. When Maglev writes to the card directly, the download stops at 4 GB with **File is too large for this storage** instead. Save big files to internal storage (`Download/Maglev`) or use a card formatted exFAT. Also check that Android still gives Maglev access to the folder you picked on the card.

- **The file is over 4 GB:** the limit is per file, not per card. Use internal storage or a card formatted exFAT.
- **The card was removed or access was taken away:** Maglev pauses the download and offers **Pick folder again**.
- **The folder is read-only or cannot be written to directly:** pick another folder in **Settings → Storage → Change folder**.
- **The card is full:** free space from the storage notice, or remove finished downloads.

Maglev writes only to folders Android lets it use. Pick the card's folder with Android's picker and grant access; Maglev then writes there directly when it can, and otherwise copies each file when its download finishes.

## Getting unstuck

Look up [Storage error messages](/maglev/docs/errors/storage) for codes like `DISK_FULL`, `PERMISSION`, `STORAGE_UNAVAILABLE`, and `FILE_TOO_LARGE`.
