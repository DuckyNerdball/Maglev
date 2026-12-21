---
title: "Feeds and auto-download"
description: "Subscribe to RSS feeds in Maglev on Android, filter items with title rules, and automatically queue matching episodes or releases as they appear."
sidebar:
  order: 14
---

**Feeds** follows RSS or Atom addresses, such as a show's release feed, and adds what matches your rules. It keeps working after you close the app.

## Set up a feed

1. Turn on the **Feeds** tab in **Settings → Appearance → Tabs** if it is hidden.
2. Open **Settings → Auto-download** and add a feed address.
3. Add a rule: a rule matches words such as a show name or a resolution.
4. Choose **Check every** interval and whether Maglev downloads new items automatically.
5. Tap **Check now** to run one check immediately.

The **Feeds** tab lists each feed with its status, and **Open Feeds** takes you there from Settings.

## Rules decide what is added

A rule has match words. An item that matches every rule is added like any other torrent; an item that matches none is listed but not added. Use one rule for the show name and another for a quality if you want only 1080p.

**Skip episodes I already have** stops the same episode number from being added twice. A show named only by a year, such as `1923`, keeps its name.

## What is included in a backup

Feed addresses, their rules and the list of items already seen are saved in **Feeds, rules and watched titles** when you export a backup. See [Backup and restore](/maglev/docs/guides/backup-and-restore).

## If a feed stops

- Open the Feeds tab and read its status line.
- Check that the address opens in a browser.
- Tap **Check now** once.
- Some feeds need a different address (the RSS link, not the website).
