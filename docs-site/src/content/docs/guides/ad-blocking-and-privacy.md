---
title: "Ad blocking and browser privacy"
description: "Manage ad-blocking filter lists, pop-up and redirect rules, cookies, and site data inside Maglev's built-in Android browser for cleaner browsing."
sidebar:
  order: 22
---

Maglev's browser blocks ads, trackers and pop-ups with Brave's blocking engine (adblock-rust) and full uBlock Origin compatible lists.

## Filter lists

Ad blocking is on by default. Open **Settings → Browser → Filter lists** to see what is on:

- **Built in** lists such as EasyList, EasyPrivacy, uBlock Origin filters, badware protection, unbreak fixes, Maglev fixes and HaGeZi's tracker and telemetry list.
- Groups for **Malware**, **Multipurpose**, **Annoyances** and **Regions**. A list you turn on downloads to your phone then.
- **Add list address** for a list you found yourself, and **Update now** to refresh everything.

Lists update daily in **Settings → Updates**, and a broken list is never applied.

## Turn blocking off for one site

In **Settings → Browser → Ads and pop-ups → Allowed sites**, add a site that should show its ads. Every other site keeps blocking. The browser menu also has a reload without blocking.

## Pop-ups and redirects

- **Ask me**: a card asks before a site opens a pop-up.
- **Always block**: nothing opens without a tap.
- **Always allow**: every pop-up opens.
- **Sites with their own setting** holds exceptions per site, including **Block automatic redirects** and **Add destination** for redirects you want to allow.
- **Blocked pop-ups** lists what was stopped.

## Privacy and site data

In **Settings → Browser → Privacy and site data**:

- **Private browsing** turns private mode on.
- **Save history**, **Suggest from history** and **Clear history when Maglev closes** control what is kept.
- **Keep pop-up and ad choices from private tabs** decides whether the choices you make in a private tab survive it.
- **Clear browsing data** clears cookies, cache and history at once.

Private browsing never sends your signed-in account cookies, so video downloads that need an account are refused there. Use a normal tab or **Sites that use your account**.

## Blocking can break a page

If a page misbehaves with blocking on, allow that one site, reload without blocking, or turn off the list that caused it in Filter lists. Report a page that is broken by a default list so Maglev fixes can be added.
