---
title: "Using Maglev's built-in browser"
description: "Use Maglev's built-in Android browser to open pages, detect videos, audio, and downloadable files, and manage tabs, bookmarks, and browsing history."
sidebar:
  order: 21
---

<div class="maglev-tldr">
  <strong>Quick answer:</strong> Open the page in the <strong>Browser</strong> tab, play the video, then pick it in <strong>Find videos</strong>. Ads are blocked by default.
</div>

<figure class="maglev-shot">
  <img src="/maglev/docs/screens/browser-01-start.webp" alt="The Browser tab on a new install: the address bar, one tab, and the start page with No bookmarks yet." width="540" height="1200" loading="lazy" />
</figure>

Maglev's **Browser** tab is a browser built around downloading: it blocks ads and trackers by default and watches pages for videos, streams and files you can save.

## Open and move around

Type an address or search words in the bar, or tap it to pick a bookmarked or recent page. It tries HTTPS first and falls back to HTTP only when the site does not answer.

- Swipe the address bar left or right to switch tabs, or down to see them all.
- Pull down on a page to reload it.
- Tabs can be grouped, and a group collapses into one row.
- **Find in page**, **Desktop site** and text size live in the page menu and browser settings.
- **Dark pages** darkens sites that only have a light look.
- Set your own search engine, such as SearXNG or Kagi, in **Settings → Browser → General**.

## Save videos and files from a page

Play a video on a page, then open **Find videos** and tap the video to pick a quality or download it. A site that sends the video in small stream pieces is combined into one playable file when it finishes. DRM-protected streams cannot be saved.

Long-press a video or a link for a direct menu too. Files a page offers land in the found-files tray, where you can add them one at a time or in a batch. Downloads keep the page's cookies and referrer, so sites that check where a file came from still work.

## Tabs, bookmarks and history

- **Bookmarks**: add from the page menu, then search, rename or remove them. Import and export work with other browsers' HTML files.
- **History**: search it, clear it, or turn saving off. **Clear history when Maglev closes** is in **Settings → Browser → Privacy and site data**.
- **Private browsing**: keeps no history and does not reopen your tabs. When you turn it off, Maglev signs you out of every site in its browser, so keep it on while you are signed in somewhere you care about. Cookies and cached pages from sites you visited in private mode are cleared; site storage and third-party cookies can stay.
- **Start page**: bookmarks, the sites you visit most, and recent pages.

## Privacy

Maglev's browser sends the Global Privacy Control signal, which asks sites not to sell or share your data. It also strips tracking from links, hides "open in app" banners, and blocks known crypto-mining scripts.

For ads, pop-ups and per-site choices, see [Ad blocking and browser privacy](/maglev/docs/guides/ad-blocking-and-privacy).

## Phones without a WebView

If Android System WebView is turned off or missing, Maglev hides the browser and says so. Downloads, torrents and video links keep working.
