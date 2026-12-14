# Folders in torrent file lists

Status: design. Planned for after 1.6. The approved mockup is folder view v7 (kept by the maintainer). One shared implementation serves three screens: Add torrent (and the debrid "already has it" list on that screen), the torrent page's Files tab, and the debrid Choose files page. It is UI and pure functions, so it has no state model.

## When the view appears

- A torrent whose paths all sit under one top folder starts one level in: that single root folder is skipped.
- After that, folders show only when some path still holds a "/". A torrent with none keeps today's flat list, with today's row text.
- A magnet with no file list yet shows no list at all, as today.

## The folder row

- Folder icon, the folder's name, a line, and a chevron. Tapping the row goes into the folder.
- The line is the folder's total size and file count: "42.0 GB · 18 files".
- Partly ticked: "37.8 of 42.0 GB · 17 of 18 files".
- Nothing ticked: "Skipped · 27.4 GB · 3 files", in the same dashed card a skipped file uses.
- The box on the row ticks or unticks every file inside it, in every folder below it. It has three states: ticked, unticked and a dash (partly ticked). The dash box reads as "mixed" to a screen reader.
- A folder is ticked only by the files in it. Padding files leave gaps in file numbers, so every rule below works on file numbers (the engine's index) and never on a row's position.

## Moving around

- Inside a folder the first row is "..", with "Back to all files" (or "Back to <parent>" two levels down). It goes up one level.
- Android back goes up one level first, and leaves the screen only from the top.
- File rows show just the file name. In search and filter results they keep the folder path, as today.
- Moving between folders keeps what is ticked.

## The bar

One card replaces the All and None buttons, the "Filter files" box and the extension chips.

- Select-all box. It acts on what is visible: the current folder and everything below it, or the matches while searching or filtering. Tap: ticks all of it, or unticks all when all is ticked.
- A title such as "146 GB of 177 GB selected" and a second line. Add torrent: the space line ("Fits. Leaves 66.5 GB free."). Torrent page: "66 of 70 files · 4 skipped" under "76.2 GB of 146 GB done". Debrid: the file count.
- A search button (the field opens inside the bar) and a sort button.
- The space tools stay where they show today, under the bar: the room-left bar when the pick does not fit, "Biggest first", "Check again", and the staging lines.
- While searching or showing one kind the bar adds "N matches · Videos only" and Clear. Search matches the whole path and looks through every folder.
- On the torrent page, inside a folder the bar is named after the folder: "Season 2" and "31.7 of 52.0 GB done · 24 files".
- Only torrents with two or more files get the search and sort buttons.

## Sort and show

The sort button opens a sheet laid out like the Transfers sort sheet: Ascending or Descending, then Name, Size, Type, then a "Show" row of chips with counts for the kinds that are present: Videos, Audio, Subtitles, Images, Other (plus All). Counts follow the current search.

- Default: Name, ascending. Names sort the way people count: "Episode 2" before "Episode 10".
- Folders sort too (Size uses the folder's total size) and always sit above files.
- A Show chip on its own filters inside the folders. Folders with none of that kind drop out, a folder row shows only that kind's totals ("37.8 GB · 9 of 10 videos"), and you can still go into folders. The bar's box and counts act on just those files.
- A search lists matches flat, from every folder, with their folder path (with a Show chip on, only that kind). Clear returns to the folders.
- The sort button carries a small dot while the sort is not the default or a Show chip is on.

## Per screen

Add torrent. Boxes on every row. Long press on a file opens its priority sheet, as today. A debrid service's own list shows on the same screen with no priorities. Starting sends the ticked file numbers; the debrid send maps them to path strings.

Torrent page, Files tab. Tap a file: its priority sheet, as today. Tap a folder: go in. A folder card shows its combined progress bar and percent, counting only files that are not skipped (a skipped file can hold bytes written by a piece shared with a neighbour; those never count as done). Long press starts selection mode (First, Normal, Skip, Remove). In selection mode a file or folder box ticks into the selection and tapping a folder row still goes in. Select all acts on the current folder. This is the way to set a folder's priority. The selection survives moving between folders and is cut down only when a search or Show chip hides a ticked file.

Debrid Choose files. The same rows as Add torrent without priorities. The bar replaces All and None. Picks are kept by position in the service's list and mapped to path keys when sent.

## Accessibility

- Every touch target is at least 44 px. Rows keep their whole card as the target.
- A folder row reads "Season 1, folder, 18 files, all ticked", "17 of 18 files ticked" or "none ticked". On the torrent page it adds the percent.
- The select-all box reads "Select all files in Season 1" or "Select all matching files".
- Row entry animation follows reduce motion, as for file rows.
- Colours come from the theme and the only icons are Pixelarticons.
