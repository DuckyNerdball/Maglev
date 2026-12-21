---
title: "Videos and audio downloading FAQ"
description: "Answers about supported video and music sites, broken links, live streams, protected videos, signing in for private links, and audio formats in Maglev."
sidebar:
  order: 2
---

## Which video sites does Maglev support?

Maglev reads video with video support (yt-dlp), which supports more than a thousand public video and audio sites. See [Supported sites](/maglev/docs/reference/supported-sites) for the named list and the link to yt-dlp's full list.

## Why did a video site stop working?

Video sites change their pages frequently. Maglev updates video support automatically on Wi-Fi, and you can also run **Settings → Video sites → Check now / Update now**.

## What video can Maglev save?

Maglev saves public video and audio, including on-demand streams. Live streams and DRM-protected video play in the site's player, and Maglev respects that protection.

## Why does Instagram or another site ask me to sign in?

Some sites require an account to view certain posts or stories. You can sign in under **Settings → Video sites → Sites that use your account**. Private tabs never send account cookies.

## What audio formats does Maglev save?

Switch to **Audio only** when adding a video or music link. Maglev can save the original audio track or convert it to Opus, M4A, or MP3.

## How do I download a song from SoundCloud or YouTube Music?

SoundCloud, YouTube Music and JioSaavn are named music sites, so their links open on Audio: pick the sound quality and format, then tap Download. Bandcamp and Audiomack work the same way, and an album, set or playlist opens Choose videos where you tick the songs you want.

Formats are Best quality, Original, Opus, M4A and MP3, with the ones the page offers. MP3 takes a little longer because your phone encodes it at the end.

## Where do video and audio downloads go?

They go to `Download/Maglev` like every download, and with **Sort by type** on (the default) a video lands in **Videos** while a song lands in **Music**. A folder you pick for one download is used as it is, and the finished item's page shows its folder with **Open folder**.

**Settings → Storage** changes the default folder and the type folder names. If Maglev has lost access to your folder, it says so on the Storage page and saves to app storage until you pick one again.

## Why did a video download fail?

Most failures come from the site: it changed its page, wants an account, sends only stream pieces, or locks the video. Maglev's message names the reason and offers the step that can help, such as Try again, Update now or Open in browser.

- **The site changed:** open **Settings → Video sites** and tap **Check now** or **Update now**. It also updates by itself on Wi-Fi.
- **The video is live or protected:** Maglev can't save it. Protected video plays in the site's own player.
- **Maglev can't save the stream:** open the page in Maglev's browser, play the video and save it from **Find videos**.
- **The site needs an account:** see the sign-in question below.
- **No space or no folder access:** free up space, or pick the download folder again in **Settings → Storage**.
- **The link is private, removed or blocked where you are:** try another copy of the video.

[Video site error messages](/maglev/docs/errors/video-sites) explains each message.

## Why does a video ask me to sign in?

Some sites only show a video, story or post to people who are signed in. Add the site under **Settings → Video sites → Sites that use your account** and sign in through Maglev's browser; private tabs never send account cookies, and a video that is private or members-only can still refuse your account.
