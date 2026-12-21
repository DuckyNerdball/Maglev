# Storage error messages

_Fix storage errors in Maglev about low free space, FAT32 4 GB limits on SD cards, missing folders, read-only paths, and Android permissions._

Messages about saving files, free space, SD cards, or folder permissions.

Related: [Where files go](/maglev/docs/guides/storage-and-folders)

## Messages

### Storage full

Your phone does not have enough free space left for this download.

**What to do:** Free up space from the storage notice, or remove old files, then resume.

Related: [Where files go](/maglev/docs/guides/storage-and-folders)

Code: DISK_FULL

### Can't save to this folder

Android removed Maglev's access to the selected download folder.

**What to do:** Tap **Pick folder again** and choose your folder.

Related: [Where files go](/maglev/docs/guides/storage-and-folders)

Code: PERMISSION

### Storage isn't available

The selected folder or SD card is unmounted or disconnected.

**What to do:** Reinsert the SD card or tap **Pick folder again** to switch back to `Download/Maglev`.

Related: [Where files go](/maglev/docs/guides/storage-and-folders)

Code: STORAGE_UNAVAILABLE

### File is too large for this storage

Older FAT32 SD cards cannot store a single file larger than 4 GB.

**What to do:** Save the download to internal storage (`Download/Maglev`) instead.

Related: [Where files go](/maglev/docs/guides/storage-and-folders)

Code: FILE_TOO_LARGE

### Couldn't copy file to your folder

Maglev finished the download but could not move it into your chosen folder.

**What to do:** Check free space and folder permissions, then tap **Retry**.

Code: COPY_FAILED
