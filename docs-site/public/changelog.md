# Maglev changelog and release notes

_Release notes for every version of Maglev on Android, grouped into Stable, Beta, and Early builds, with changes, fixes, and download details._

What changed in each Maglev release, newest first.

## Stable

1.7 1.6 1.5 1.4 1.3 1.2 1.1.3 1.1.2 1.1.1 1.1 1.0

### 1.7release notes

#### 1.7 · What's new

- **Add to queue:** add links, torrents and videos now, then start them all at once later from Transfers.
- **Saved folders:** keep the folders you use most and pick one whenever you add a download.
- **Parts:** choose how many parts a download splits into, and see whether that's your default or just for this download.
- **Copied link:** copy a link anywhere, open Transfers, and download it in one tap.
- **Finished files:** tap a finished torrent to open its files; a file with a meaningless name is named after its page; you choose how many lines torrent names take up.
- **Files button:** in the browser, a Files button you can move or hide shows the videos and files on a page.
- **Stats:** see how much mobile data Boost used.
- **Speed limit per download:** set a download's own limit with the same slider as Settings.

#### 1.7 · What's changed

- **Faster, smoother, easier to use:** Maglev is quicker to search, sort and load Stats, stays smooth and uses less battery while things download, and works better with large text, TalkBack and a keyboard.
- **Stop Maglev:** the download notification has a Stop Maglev button, and downloads you stopped stay stopped.
- **Videos that play:** Maglev picks a video format your phone can play, and says when a taller size won't.
- **More sites work:** some video sites that refused Maglev before now download, Bandcamp among them.
- **Easier to read:** selected chips, green labels and icons are clearer in every theme.
- **Tabs and tickets:** reorder tabs and change tickets without dragging.
- **Shorter settings, and a guide:** Settings say the same in fewer, plainer words, and About → Help and guides opens the new user guide.
- **Network:** the rule to download only on Wi-Fi networks you name is gone, because newer Android versions hide the network's name. Wi-Fi only still works.

#### 1.7 · What's fixed

- **Downloads:** a download keeps its name and progress when your connection drops or changes, and picks up where it stopped even on servers that don't say whether the file changed, and a file copied to an SD card that can't hold it stays safe on your phone instead of being cut off.
- **Debrid links:** a TorBox download link keeps working after you restart Maglev, and is stored safely on your phone.
- **Videos:** a video you add again picks up where it stopped and shows the right size.
- **Browser:** Go back really leaves a page that failed, private tabs block more ads, download cards stay above the keyboard, and videos from devices on your home network download.
- **Instagram:** Try again with my account works, and story, highlight and share links open.
- **Older phones:** updates, ad blocking and video sites work on Android 7, and Android 10 saves to the right folder.
- **Safety:** links from feeds, pages and torrents can't reach the devices on your home network, and a broken ad-block list or video can't crash the app.
- **Also:** automatic updates install once a torrent stops sharing, searching for a torrent opens Add torrent, a link already in Transfers opens instead of adding twice, and clearing Stats history no longer counts old downloads twice.

*- @confusedjpeg found and fixed Instagram sign-in in the browser: Try again with my account now really uses your account, and story, highlight and share links open (#880, #881).
- @shamilhabeebnelli made sure web pages can't make Maglev reach devices on your home network, however the address is written (#742).
- @ImperialXeno reported the download dialog hiding behind the keyboard (#841), asked for files to be named after the page they came from (#888), and suggested opening Add torrent from Search and shorter long file names (#839).
- @Sunnu126 asked for a way out of the "already in Transfers" notice, which now has an Open button (#739).
- @Modder-Linux asked for Add to queue, so links can wait and start together later (#821).*

### 1.6release notes

#### 1.6 · What's new
- **More sites:** YouTube Music, SoundCloud and many more sites; music sites open on Audio.
- **Share links:** download Google Drive, OneDrive and MediaFire links.
- **Music:** songs saved as audio get tags and cover art, and lyrics when they can be found.
- **Videos:** from video sites, subtitles, cover and chapters can go inside the saved video.
- **Playlists:** a playlist or album from any video site gets its own folder with numbered files.
- **Torrents:** browse files by folder on Add torrent and the Files tab, and Stop when done stops sharing a finished torrent.
- **Stats:** share your year as a card from the ⋮ menu on Stats.
- **Also:** browser tab groups, bookmark import and export, pull to refresh moves the train with your finger, an Install button for APKs, and a switch to turn vibration off.

#### 1.6 · What's changed
- **Transfers:** one message bar replaces the stacked banners; the menu has Pause all, Select, Clear finished and Open downloads.
- **Torrent page:** one action block with each action once, and plainer info rows.
- **Notifications:** choose One summary or One per download from one sheet, with a preview of each.
- **Settings:** Boost moved to Speed, and limits, parts and stream chunks use sliders.
- **Stats:** its privacy settings moved into the ⋮ menu on Stats.
- **History:** one section per day, collapsible, with full dates.
- **Wi-Fi only:** off on new installs.
- **Also:** About is grouped into Help, Community and Legal, YouTube shows the title and channel at once, each Check now button checks only its own list, and seeding with the app closed wakes the phone less often.

#### 1.6 · What's fixed
- Older phones: the 32-bit app no longer closes at launch on Android 7 to 10, and bottom buttons on Android 8.1 sit above the navigation bar.
- Storage: free space is checked again, so downloads that fit are no longer refused, and files saved to a folder on an SD card open and share.
- YouTube: videos that showed "Couldn't read this video" download again, and a 1080p download stopped by a restart offers Update for a fresh link.
- Links: an expired link offers Start over without losing the saved part, no network now says "No internet connection", and Open on the Saved notification works for a custom folder.
- Browser: pages open on phones whose system browser is missing or broken, Try again works after an error, typed file addresses download, and new tabs sit to the right when you swipe.
- Instagram, TikTok and VK: signing in through the browser counts, TikTok downloads work, and VK videos are read or say why they can't be.
- yt-dlp: a failed update shows why, and Check now tries again.
- Also: the Files tab switches smoothly, a fast double tap on Start adds one download, a duplicate add no longer leaves a stuck error, changing Connections per torrent asks for a restart, and Auto-download reads magnet links in more feeds.

*- @gietabhi10 fixed downloads from direct file links in the browser: Maglev no longer sends the file's own address as the page it came from, which some sites refused (#744).
- @shamilhabeebnelli gave Maglev one rule for an address on your own network, so the link reader, the assistant and Stats all treat forms like 127.1 the same way (#743).
- @Avithegod2010 made plain "Added" confirmations clear themselves after about 10 seconds, with a new batch replacing the last one instead of piling up (#666), and made the browser tabs check give the same result on a Windows checkout (#665).*

### 1.5release notes

#### 1.5 · What's new
- **Boost mode:** link, video and torrent downloads use Wi-Fi and mobile data together, with a daily limit on the data it uses.
- **Photos and music:** save pictures from Instagram, X, Bluesky, Pinterest, Tumblr and Flickr, and JioSaavn songs, albums and playlists as audio.
- **Faster adding:** share a link and it starts downloading at once, paste many links and review them before adding, and Maglev now shows up under Open with for web links.
- **Better browser downloads:** videos play with ad blocking on, anime sites' players are found, a tapped .torrent opens Add torrent, files with no extension get one, and video streams save as MP4.
- **Torrents:** peer connections can be encrypted, torrents from search results no longer wait forever, and a torrent can continue from files already in the folder, even ones another app downloaded.
- **Stats:** a rebuilt Stats screen, split into sections instead of one long scroll.
- **Calmer notifications:** one summary for all your downloads and one notice when they finish, or choose a notification for each download.
- **Also:** Stop Maglev in Settings and Transfers, blocking a site's automatic redirects, clearer messages for missing sites and Snapchat, and Firefox browsers now list Maglev for any file type.

#### 1.5 · What's fixed
- Torrents: a torrent paused because there's no VPN keeps the pieces it already downloaded, you can remove every downloaded file of a torrent and keep it to pick more later, and notices on the torrent page stay on screen wherever you scrolled.
- Downloads: the default Download/Maglev folder no longer falls back to app storage when another Maglev build has left a file in it; if your chosen folder is gone, the download shows an error with a way to Storage settings and the file is kept; removing a video also removes its saved subtitles; cancelling a paused download clears it from the summary notification.
- Photos: photo posts are no longer called "video" in file names, errors and sign-in messages.
- Browser: anime sites' players are found again on older system browsers, Dark pages follows Maglev's look, plain text and JSON pages stay readable, and Site settings stays open while you change switches.
- Transfers: the "Added N of N" card clears itself, the time left isn't cut off, and TalkBack returns to the More button after its menu closes.
- Search and Feeds: Reset restores the sort too, magnets no longer count network addresses as peers, and the Feeds chips aren't cut in half.
- Settings: long descriptions wrap in full, the Boost limit saves when the keyboard closes, settings search finds Boost mode, and Updates shows when sources were last checked.
- Also: Stats counts albums, tracks and songs correctly with one clock style, audio-only saves drop the video height from their names, clearer backup notices, compact Free up space buttons, and a complete open-source licences list.

*- @jawz26 added Always allow for blocked redirects, so a site can keep sending you to the places you choose while its other redirects stay blocked (#584).
- @Avithegod2010 made TalkBack go back to the ⋮ More button after its sheet closes on Transfers (#661).*

### 1.4release notes

#### 1.4 · What's new
- A new ad blocker in Maglev's browser, built on Brave's blocking engine (adblock-rust). It uses eight full lists: EasyList, EasyPrivacy, uBlock Origin's own lists including its quick fixes, and HaGeZi's tracker and telemetry list. Settings → Browser → Filter lists shows them and when each was updated.
- Settings → Browser → Filter lists now offers every list uBlock Origin offers, in groups: ads, privacy, malware, annoyances, multipurpose and regions. A list you turn on is downloaded to your phone then, and the list of lists renews daily. A few useful lists are on from the start (malicious sites, Peter Lowe's list, AdGuard mobile ads, cookie notices, pop-up overlays, "open in app" banners and link tracking), and the lists for your language or country turn on by themselves, once for each language or country. One that can't be downloaded yet waits and is tried again; Update now tries it too.
- The blocker also hides the empty boxes ads leave behind, and runs uBlock Origin's small page fixes, which undo many "turn off your ad blocker" walls. Turn it off for one site from the browser's ⋮ menu.
- The blocker now catches more: tracking and telemetry addresses that DNS blockers cover, blocked frames and beacons, and chat-style connections that pages open outside normal requests.
- A page that is itself an ad or tracker is blocked, with a short page that says so.
- Debrid services: download torrents through your own TorBox account. TorBox fetches the torrent, then Maglev saves the files to your phone. Turn it on in Settings → Debrid services, then pick Direct or Debrid when you add a torrent. A cloud on a transfer means it came through TorBox.
- If TorBox already has a torrent, Add torrent says "Ready on TorBox" and you can choose which files to save. If it doesn't, you can have TorBox fetch it or download it directly.
- AllDebrid, Real-Debrid and Offcloud work as debrid services too.
- All debrid services are experimental and need a paid plan with that service. TorBox Free accounts can't be used from apps, so Maglev doesn't offer TorBox for them and downloads directly instead. Your account stays connected, and a paid TorBox plan lets Maglev use it. Tell us how it goes on GitHub.
- Playlists show a picture next to each video in Choose videos.
- Add your own search engine for Maglev's browser, such as SearXNG or Kagi, in Settings → Browser → General.
- Settings → Tips has 18 new tips, for video links, sound formats, playlists, file filters, sign-in and more.
- Maglev's browser now hides pop-up overlays and "open in app" banners, removes tracking from links, and asks sites not to sell or share your data.
- Tap the browser's address bar to open a link you copied in one tap, or to search for text you copied.
- Video streams that used to save as .ts now save as MP4 files that play and share anywhere. Nothing is re-encoded, so the quality stays the same. A stream that can't go into an MP4 still saves as .ts, as before.

#### 1.4 · What's changed
- Maglev now has a Browser tab. If you already use Maglev it appears between Feeds and Settings; new installs get Browser in place of Feeds. Turn tabs on or off in Settings → Appearance → Tabs.
- Add torrent shows one selection card that says whether the files fit, instead of a separate space bar.
- The Settings row for Video sites shows the sound format when downloads save as audio.
- Sheets show a scroll bar only when there is more to scroll.
- Video, browser and playlist downloads now use several parts at once, like other link downloads, and the default is 8 parts (up to 32), so they finish faster. Settings → Adding and finishing → Video stream chunks at once sets how many chunks of a video are fetched together (3, 6, 9 or 12). More can be faster on a fast connection and uses more memory.
- Maglev no longer switches a torrent's folder or starts it over without asking. If files were left by an earlier install, or deleted while Maglev was closed, the torrent waits as "Needs your choice". Pick a folder, Use same folder (only when files were deleted) or Cancel. Maglev also notices deleted files within a minute while it's open.
- Torrents reach more peers. uTP and IPv6 are on, dead addresses are dropped faster, and each torrent can hold 60 connections by default. The card says "Connecting to peers · 0 of N reachable", or "Connected to N peers, waiting for data".

#### 1.4 · What's fixed
- Videos on news sites that load an ad player, such as BBC News, play with ad blocking on instead of spinning forever.
- Tracking parameters such as utm_source and fbclid are removed from an address you type or open from another app, not only from links you tap, and the address bar and history show the clean address.
- A site typed without https:// whose secure address has a certificate for another name opens over http instead of showing "Couldn't open this page securely". An address typed with https:// still refuses a bad certificate.
- Cookie notices, Google sign-in pop-ups and "open in app" banners get in the way less: AdGuard's cookie notice list and a new Maglev fixes list are on by default (Settings → Browser → Filter lists).
- While you type in Filter files on Add torrent, Start download stays above the keyboard.
- Skip on finished files now says that finished files can't be skipped, and skips the rest.
- When an update doesn't pass Maglev's checks, Settings → Updates says why.
- Making an MP3 no longer looks stuck at 90% while the file is finished.
- Some file links that move to another server failed to download; they work now.
- A shared Instagram post with no video offers to open it in Maglev's browser.
- The link-tracking list now turns on by itself: its first download was being refused.
- "Couldn't open this page securely" shows only when the page you opened has a bad certificate, not when something inside a page does, and it shows right away.
- A hidden ad frame comes back if the page later points it at something allowed.
- Update now no longer contacts the list catalog when Wi-Fi only or VPN only forbids it.
- After Stop adding on a playlist, Try again appears for every video that wasn't added.

### 1.3release notes

#### 1.3 · What's new
- Share a video link to Maglev and a card opens at once, over the app you were in. Tap Download and it downloads in the background at your usual quality, or tap More options to choose.
- More options opens Download options: pick Video or Audio, the quality, the sound language and sound quality, the file name and where it saves. You can also save the site's subtitles, each language as its own file next to the video.
- Videos with dubbed sound: pick any sound language the video has. Settings → Video sites → Sound language starts each video in its original language or in your phone's language, and the card says which sound you'll get.
- Playlists: a playlist link opens Choose videos, where you tick the videos you want. Maglev adds them one at a time in the background, and you can Stop adding at any time. A notification and a line in Transfers say how each video went. A video shared from a playlist offers Open full playlist.
- Audio downloads list every sound file the site has, by bitrate and with its size, such as "160 kbps · Best · 4.1 MB". Pick the format: Best quality (the default) takes the best sound and saves Opus as a tagged .opus file, AAC as .m4a, and MP3, FLAC or WAV as they are. Original keeps the site's file unchanged. Opus, M4A and MP3 save in that format. MP3 can be Variable or 96 to 320 kbps, with title, artist and cover. The download shows "Making MP3" with a percentage.
- Audio only now works on sites that give one file with picture and sound together, such as X, Instagram and TikTok. Maglev keeps the sound as an .m4a file, or makes an MP3 if you pick that.
- On sites that keep picture and sound apart, such as YouTube, you can pick any sound file the site offers. On YouTube the default is now its Opus sound (up to about 160 kbps) instead of AAC at 128 kbps.
- 1440p and 2160p, when the site has them.
- Maglev can look for a video on almost any site, not only the ones it knows. While it looks you see "Looking for a video on this page…" with Cancel, and it stops after about 20 seconds. A page with no video offers to open it in Maglev's browser.
- Filter files: Add torrent and a torrent's Files tab have a Filter files box when the torrent has more than one file. All and None act on the files that match, and "No files match" shows when nothing does. On the Files tab, Select these ticks every match, so First, Normal, Skip or Remove act on all of them at once.
- Seven more sites that Maglev knows: Facebook, Twitch clips, Streamable, Tumblr, LinkedIn, Rumble and Bilibili.
- Sites that only stream, such as SoundCloud, can be downloaded too. Their sound saves as .m4a, or as MP3 if you pick that.
- Settings → Video sites sets what a video link saves by default under Save as: Video or Audio, the video quality (up to 2160p, or Ask each time) and the sound language. Audio quality (Best, up to 160, 128, 96 or 64 kbps, or Smallest), Audio format and MP3 bitrate are the defaults for the Quick card, Download options and playlists, and you can still change them for each video in Download options.
- Videos that need your account now say so, and you can sign in to the site in Maglev's browser and try again. Settings → Video sites → Sites that use your account lists the sites Maglev uses your account on, lets you add a site, and lets you stop at any time, with or without signing out.
- For a site that won't let you sign in in Maglev's browser, you can import a cookies.txt file from a computer. Maglev keeps it encrypted on the phone.
- Change link: a file that is paused or downloading can take a new link. Open the download and tap Change beside Link, then paste a link or use Find it on the page. If the new link is the same file, the download keeps its progress. If it isn't, you choose Keep the old link or Start over with this link.
- A download that has been slow or stuck for 30 seconds offers "Slow? Try another link.", which opens the same Change link sheet.
- Sort by type: Settings → Storage → Sort by type puts new downloads into a folder for their type, such as Videos or Music. Files you already have stay where they are, and a folder you pick for one download is used as it is. It starts on for new installs. If you are updating, your downloads keep going where they go now until you turn it on.
- Settings → Browser → Privacy and site data → Keep pop-up and ad choices from private tabs: when it is off, the pop-up and ad choices you make for a site in a private tab go back to how they were when you leave private browsing. It is greyed out while Private browsing is off.

#### 1.3 · What's changed
- Search results with few seeders say so plainly: "0 seeders" or "Low seeders: 1", and the preview explains that a torrent downloads from its seeders, the people sharing it.
- Video sizes the site gives exactly are shown plainly, such as "1080p · 82 MB". Sizes Maglev can only estimate are marked with "~", such as "~82 MB".
- Progress bars keep moving while Maglev reads a page, checks a link or finishes a download, so they no longer look stuck. "Making MP3" shows its real percentage.
- When a video download's link expires, Maglev reads the page again and carries on with the same quality and name. This now also works for videos from any site and for streamed downloads, not only for the sites Maglev knows.
- Video quality moved from Settings → Browser to Settings → Video sites, and it is now the default for video links too.
- A download's ⋮ menu matches a torrent's: Folder, Share, Copy link and Delete across the top, then Change link…, Speed limit and Find subtitles.
- Files and streams saved from Maglev's browser are named after the page's title, instead of names like "master.m3u8" or a string of random letters.
- About: the Support Maglev links are updated.
- Maglev's browser sign-ins are no longer included in Android's app backups. Backups made before 1.3 may still hold them, so if you are signed in to sites in Maglev's browser, delete the old backup from your Google account's backup settings.

#### 1.3 · What's fixed
- Open a .torrent file on the Transfers screen, and opening a .torrent with Maglev from another app, go straight to Add torrent instead of saying the file isn't a link.
- Copying a finished download into a folder you picked no longer leaves a half-written file, or a second copy with "(1)" in its name, when Android closes Maglev during the copy.
- Wi-Fi only, VPN only and your other download rules take effect on every download at once, even while a torrent's files are being moved.

*- @confusedjpeg added the file filter on Add torrent, so a torrent with many files is quicker to pick from (#458).*

### 1.2release notes

#### 1.2 · What's changed
- Safer app updates. Each release now carries signed update information, and Maglev offers an update only when that signature checks out. The file it downloads must match it exactly before it installs.
- If GitHub's API is rate limited, Maglev checks github.com instead, so you still hear about updates.
- A release we stop offering because it is broken is never offered again, even if Maglev had already found or downloaded it. A downloaded copy is deleted, and an old download is never installed.
- If your phone's Android is too old for the newest version, Maglev says so and offers the newest version that runs on it, instead of nothing.
- Before an update downloads, Maglev checks there is enough free space for it.
- An update download that stops half way, for example when Wi-Fi drops, continues where it stopped, and starts again only if the file on GitHub changed.
- Clearer update messages: why an update can't install on this phone, when Android blocked it, and when the update information couldn't be verified.
- If the update information can't be verified, Settings → Updates has "Check GitHub without the update signature". Maglev still checks the file before it installs, and you confirm the install.
- Subtitles: the sheet for a single video is simpler. The pencil opens an edit mode with its own Search, and the list and the Download bar step aside while you type. The year you typed, such as "(2026)", stays in the name.
- Subtitles: each release is one row that lists every source that has it. If a download from one source fails, Maglev tries the next one.
- Subtitles: a row whose release name matches your video is tagged "Probably fits".
- Subtitles: while the search runs you see one status line and placeholder rows, and an empty search says "No results" instead of leaving a Download bar that does nothing.
- About: one "Support Maglev" row lists the ways to support the app. The website and debug log rows are tidier.

#### 1.2 · What's fixed
- YouTube videos with dubbed audio now keep the original audio track, for video and for Audio only, instead of sometimes picking a dub.
- Subtitles: rows for another language no longer show up because of a language tag at the end of their name, and Subtitle Cat's original English files are found.
- Subtitles: Back closes the "Other" list first, before it closes the sheet.

### 1.1.3release notes

#### 1.1.3 · What's new
- Subtitles: the sheet has a name field, so you can change what Maglev searches for. While the search runs, a greyed Download bar shows how many sources have been asked ("Asked n of N sources") and then says "Pick a subtitle".

#### 1.1.3 · What's changed
- Subtitle search is faster. One source's reply used to hold up the whole app, and now every source answers in about 1.5 seconds.

#### 1.1.3 · What's fixed
- Pause all now holds downloads that a VPN rule or a schedule paused, and a finished torrent waiting to seed stays paused instead of starting again.
- A background check no longer undoes a Pause you just tapped.
- Tapping Pause and Resume quickly ends on the last tap you made.
- Some sites tie a stream link to your browser's identity (its User-Agent) and refused the download. Maglev now fetches the stream with the same User-Agent the page used, so these download.
- Subtitle sheet: Download stays above the keyboard while you rename, and the pencil no longer jumps when the name field opens.

*- @confusedjpeg fixed Pause all so it holds torrents a VPN rule or schedule paused (#290), stopped a background tick from undoing a Pause (#291), and made CI run the models first (#292).*

### 1.1.2release notes

#### 1.1.2 · What's new
- Search → Sort and filter has Custom size: type any smallest and largest size in KB, MB, GB or TB, such as 1.5 GB to 4 GB or over 700 MB. A chip above the results shows the range, and tapping its × removes it. The slider still works as before.
- Settings → Watches has "Download from risky sources", off by default. When a new copy of a watched title is only on a risky source, such as The Pirate Bay, the notification says so and offers Open instead of Download. Turn the switch on to get Download back, with the same warning Search shows on the Add screen.
- Maglev checks for app updates once a day even while it's closed. In Tell me mode you get a notice; in the download modes the update downloads on Wi-Fi only and waits for you to tap Install. It never installs on its own.
- Subtitles: while the automatic search is still running, a transfer's row offers Pick now. Results show as each source answers, and you can pick one straight away instead of waiting up to two minutes for every source.

#### 1.1.2 · What's changed
- Maglev now updates its own video support (yt-dlp): it checks the file's checksum, tests the new version before using it, and goes back to the previous one if the new one doesn't run. Automatic updates use Wi-Fi only; Update now and Check now may use mobile data because you asked.
- The ad block list and other lists update once a day while Maglev is closed, on Wi-Fi. If the ad block list can't be downloaded from GitHub, Maglev tries once more through jsDelivr, a public copy of the same file.
- A copy of Maglev built by someone else (a fork, a test build or an F-Droid build installed by hand) can't update itself, and now says so on the Updates page with a link to GitHub, instead of downloading the update every day and failing.

#### 1.1.2 · What's fixed
- Downloads sent to Maglev from Soul Browser open the share card again, ready to download. Since 1.1 the card closed before you could see it, and before that it said "No link in what you shared".
- A video playing in a player embedded from another site, common on anime and streaming sites, now downloads from Maglev's browser with the referrer and cookies that player used. Some of these sites refused the download before with "The site refused this link". Streams whose parts are disguised as images are saved without the disguise, so they play.
- When a video read fails because Maglev still runs the video support it came with, it says so and offers Update now, instead of only "Couldn't read this video".
- The time lists were last updated no longer shows "57 y ago" after a backup restore.
- Subtitle results that arrive while you're picking one are kept, so the list no longer stops short with "searching" forever.

### 1.1.1release notes

#### 1.1.1 · What's new
- Search has a new Best match order, now the default. Results that contain every word you typed come first, then the most shared. Change it in the sort sheet.
- Settings → Search sources has "Include adult results in All", shown while Show adult sources is on. It is off by default, so adult sources and results appear only under the Adult chip.

#### 1.1.1 · What's changed
- Torrents-CSV is now off by default because it returned unrelated results. Turn it back on in Settings → Search sources.
- If your search order was "Most shared", it moves to Best match once. Pick "Most shared" again and it stays.
- When something doesn't fit, Maglev says how much to free: "Free up 3 MB to download this." It adds "Your other downloads are using the rest." when unfinished downloads hold part of the space. Before, the share card could say "Needs 123 MB, 242 MB free" and still refuse.
- Every screen now judges space the same way. Add torrent, Add a link, search and the assistant keep the same space free for your phone as the share card, so a download they let in no longer pauses at once as Storage full.
- At 144p and 240p, YouTube downloads use the small sound track, so the file is much smaller. 360p and up keep the normal track, and two-track videos prefer stereo sound over 5.1.

#### 1.1.1 · What's fixed
- Adult results no longer show up in a normal search such as "dune" when Show adult sources is off, even when a source did not label them as adult. Films labelled movies or TV, such as "xXx (2002)", are never hidden.
- A finished download whose file you deleted in a file manager no longer shows Open. Its page says "File deleted outside Maglev", and the list row says so too after Maglev next checks your files. It offers Download again, which starts from the beginning under the same name, and Remove from list. If you restore the file, the row says Done again.
- A torrent whose files are missing no longer shows Open, Share and Open folder on its page. The banner's choices remain.
- Videos that come as separate picture and sound files finish joining much faster, and the Finishing step no longer ends with "Done in 1 s".
- Sharing a link whose server is busy or doesn't answer no longer says "This is a web page, not a file". The card says the server is busy, or "Couldn't check this link", and offers Try again.
- A magnet added without the Add screen no longer reads "0 found" before anything was counted, and "Trackers replied 0 of N" no longer appears when Maglev can't tell. Peer and seeder counts show only numbers Maglev measured.
- When a video site asks Maglev to wait before trying again, Maglev waits as long as the site asked.
- A download that took under a second shows "under 1 s" instead of a made-up time.
- Tips name the real screens and buttons, and the About screen no longer lists web pages as a download type. Subtitle source links point to their current sites.

### 1.1release notes

#### 1.1 · What's new
- Long transfer names can be read in full. A transfer's page shows its whole name under the top buttons: up to 3 lines, then Show more. Select one transfer and its full name shows above Pause, Resume and Delete.
- Settings → Appearance → Transfer name lines: choose 1, 2 or 3 lines on each card in Transfers, or Full name.
- Share a link to a file Maglev doesn't recognise by its name, such as a .bin or .csv file, and Maglev asks the server first. If it's a file, you get the download with its name and size instead of the web page card.

#### 1.1 · What's changed
- Maglev can now offer fix releases such as 1.1.1 in its updater, not only new versions such as 1.2.
- "Done in" on a finished video download now includes the time spent joining the video and sound.

#### 1.1 · What's fixed
- Opening Maglev from its icon no longer brings back the Add screen of a link you shared earlier and already added or closed.
- The What's New card no longer opens over a link you just shared.
- The start screen shows the Maglev train on Android 12 and later instead of a blank screen.
- "This waits for Wi-Fi." on Add a link and Add torrent now appears and disappears as Wi-Fi drops and comes back while the screen is open.
- Choosing Custom for a speed limit opens the field with the keyboard up.
- At large text sizes, menu labels, filter counts and torrent stats are no longer cut off.

### 1.0release notes

#### 1.0 · What's new
- Maglev 1.0: the first stable release.
- Maglev now downloads almost any link. Share or paste a YouTube, X, Instagram or other video link, pick a quality, and Maglev saves the video. Video links are experimental: some sites may fail. If one does, tell us with Report a bug in Settings › About. Files, magnet links and torrents work as before.
- In the browser, long-press a video on YouTube, X or Instagram and choose Download this video.
- Maglev keeps its video-site support up to date by itself, once a day on Wi-Fi. See Settings → Updates → Video sites.
- Tips, in Settings → Tips: 47 short tips by topic. Swipe between them or pick a topic.
- Swipe the browser's address bar left or right to switch tabs.
- Tapping the address opens a full-screen editor with this page, your bookmarks and recent pages. Back leaves it.
- Site settings, from the padlock in the address bar or the page menu: ads, pop-ups and clearing this site's data in one place.
- Pop-ups: a card asks before a site opens one. Block remembers the site, and each site can be set to Ask, Allow or Block. Blocked pop-ups lists what was stopped.
- Block cookies from other sites in Settings → Browser → Privacy and site data, and Try https first in Settings → Browser → Advanced.

#### 1.0 · What's changed
- The page menu is shorter: Back, Bookmark, Reload, Share and Forward on top, then Find in page, Desktop site, Site settings, Bookmarks, History and Browser settings. Text size is in Settings → Browser → General.
- Browser settings are grouped into Browsing, Privacy and safety, Downloads, Your pages and More.
- Pull to reload follows your finger smoothly and uses Maglev's colours.
- The Transfers and Search tab icons have new animations.

#### 1.0 · What's fixed
- Maglev now shows up in Firefox's list of download managers.
- Links shared from more browsers are found, and when one can't be read, Maglev offers to copy the details for a bug report.
- A shared link opens the page instead of being searched for.
- Find videos on this page opens the page first, and selected text on dark pages is readable.
- Downloads from servers that send the whole file in a partial reply now finish.
- A link or video download without a name no longer shows "Torrent" in its notification.

## Beta

0.33 0.32 0.31 0.30 0.27 0.26 0.25 0.24 0.23 0.22 0.21 0.20

### 0.33release notes

#### 0.33 · What's fixed
- Search results no longer disappear after a search where some sources didn't respond. The sources line under the result count stays one line tall, and the results show below it.

### 0.32release notes

#### 0.32 · What's new
- Bookmarks in the browser. Choose Add bookmark from the page menu, and a bookmark icon in the address bar shows the page is saved. Bookmarks are on a new tab's start page, at the top of address-bar suggestions, and in Bookmarks (page menu or Settings → Browser), where you can search, rename, remove and move one to the top. Backups include them, and restoring adds them to the ones already on your phone.
- A new tab opens on a start page with your bookmarks, the sites you visit most and recent pages.
- Long-press a video on a page to download it or its stream.
- Pull down on a page to reload it.
- Clear this site's data, in the page menu, signs you out of one site and leaves the others alone.
- Private browsing, in Settings → Browser. Maglev keeps no history and doesn't reopen your tabs. When you leave the browser, it clears the cookies and cached pages of the sites you visited. Site storage and third-party cookies can stay.
- Dark pages, in Settings → Browser, darkens sites that only have a light look while your phone is in dark mode.
- Select a link in any app and choose Download with Maglev from the text menu. You may find it under ⋮.
- Tapping a copied web link opens the same one-tap download sheet as sharing it.
- When Transfers is empty, it shows how to send a link from another app with Share.
- Export debug log, in Settings → About, saves a log you can attach to a bug report. Links, cookies, passwords and tracker keys are removed first.

#### 0.32 · What's changed
- Change folder on the add screens now changes the folder for that download only. Your default folder stays the same.
- Torrent network options such as the port, DHT and the blocklist are under Settings → Network → Advanced. Changes apply as soon as you restart the downloader from the banner.
- The blocklist row says whether the list is on, off or can't be read.
- Downloads from the browser send the page's cookies, Referer and Origin on every redirect and stream request, so more sites accept them.
- Speeds show 3 digits, so the numbers on a card stay put.
- In Search, the result count comes first, with one short line about the sources under it.
- Starting the app is faster, and the screen no longer flashes grey first.
- The app is smaller.

#### 0.32 · What's fixed
- Opening the same page twice from History now opens it again.
- A site that refuses a link now says "The site refused this link" instead of asking you to sign in.
- Link downloads continue after you switch between Wi-Fi and mobile data.
- When a server limits how many parts it accepts, the download keeps its progress and goes on with fewer parts.
- A link download with no network says No internet connection instead of Waiting for the server.
- Not enough space on the add screens shows how much you need and how much is held for other downloads.
- Feeds: Skip episodes I already have no longer skips the same episode number of another show. A show named only by a year, like 1923, keeps its name.
- A shared web page opens in the Browser tab instead of opening a second copy of the app's tabs.
- If restarting the downloader fails after a network change, Maglev tries again.
- Swipe actions on Transfers rows no longer show at the edges while you aren't swiping.

### 0.31release notes

#### 0.31 · What's new
- Subtitles for a whole season. See all lists one row per episode, like S02E01 · Title, with its size and what happened. Tap an episode to pick its subtitle. When episodes have a clear best match, Use the best match for 23 saves them all in one tap. A match is only saved when the title, season, episode and language agree; the rest stay for you to pick.
- When a subtitle search or a torrent search finds nothing, it shows the sources you haven't turned on, with a button to turn them on.

#### 0.31 · What's changed
- A finished torrent whose files changed on disk says Done · Files changed instead of stopping at 99%. Resume isn't offered for it; Recheck is the way out.
- If Maglev can't resume a download, the message says why and offers Open.
- Resume all skips downloads that need a Recheck first.
- Amounts on narrow cards are shortened so the line fits.
- A download that is still starting explains what it's waiting for.

#### 0.31 · What's fixed
- On Android 13 to 15, Back closed the app from any screen. It goes back one screen again.
- Files were changed kept coming back after Recheck. Android's media scanner and players change a file's date without changing the file; Maglev now only counts a change in size, and a Recheck that passes clears the warning for good.
- On the Stats page, picking an earlier day jumped back to today after a second while something was downloading.
- The Pixel Train city highlights the building of the day you picked, not always today's.

### 0.30release notes

#### 0.30 · What's new
- Subtitles. Find and save subtitles for your videos, from 21 free sources, with no account. It works while a video is still downloading: Maglev matches by name, then checks for an exact fit once the file finishes. Tap the pencil to change the name it searches for. The subtitle is saved next to the video so players pick it up. If one is already there, you choose Replace or Keep both. Pick languages and sources in Settings > Finding things > Subtitles.
- Get subtitles as you add. After you add a film or an episode from Search, the Added message offers Get subtitles. Add several quickly and they share one message. Get subtitles for 3 opens a list where you tick the ones you want, and each row shows the quality and size so two releases of the same film are easy to tell apart. The Add screens have a Subtitles switch for that add.
- Get subtitles for new videos, in Settings > Subtitles. With it on, every video you add gets subtitles in your languages while Maglev is open, from Search, links, feeds or a shared magnet. A close match is never saved without you: the card shows a ? until you pick one.
- Each download's page has a Subtitles row that says what happened in words (saved, close match, none found yet) with the one button that fits: Pick one, Edit name, Change or Cancel.
- Link downloads have their own page, like torrents: progress, speed, where the file came from and where it's saved. If a link stops working, the page says why. Paste a new link to the same file and tap Update link to carry on from where it stopped.
- Choose how much a download's page shows, in Settings > Appearance > Download page. Compact shows the speed and time left. Detailed adds amounts, connections and timing. Previews show both before you pick.
- Transfers says why a download is held (Wi-Fi only, battery, schedule, storage full and more), with a button for that setting.
- Swipe a row in Transfers right to pause or resume it, or left to remove it from the list. Files are kept. Turn it off in Settings > Appearance.
- Each card in Transfers can show an icon for its file type. A torrent gets the icon of its biggest file. Turn it off in Settings > Appearance.
- Search has a size range slider, to hide results that are too small or too big.
- In the browser, swipe the address bar left or right to switch tabs, or down to see them all. Turn it off in Settings > Browser.
- Backups can include your stats. Tick Include stats when you export.
- Every setting can be found with Settings search.
- After an update, a short window shows the main new feature. Turn it off in Settings > Updates.

#### 0.30 · What's changed
- A card no longer says Downloading when nothing is arriving. Before any data comes in it says Connecting to peers, with how many it has found. When data stops for 5 seconds it says Waiting for peers. Links say Connecting to the server and Waiting for the server.
- While data arrives, a card shows how much is done next to the speed, for example 320 MB of 2.1 GB · 2.1 MB/s.
- When a download isn't moving, its page explains why: peers found and connected, trackers that replied, how long it has tried or when data last came in, and an Ask trackers again button.
- The Added message after a one-tap add sits above the tab bar, so the results you're tapping don't jump. The add button turns into a spinner while it adds, then a ✓.
- Every card in Transfers has one status line, so all cards are the same height.
- The Downloads group in Settings is now called Transfers, like the tab. Its first page is Adding and finishing.
- The browser blocks more tricks. A download a page starts by itself goes to the Files tray with a notice. Pages can't fill your Back history to keep you on them. Known crypto-mining scripts are blocked. Pages open over HTTPS when the site supports it, and fall back to HTTP if the site doesn't answer.
- Undo after removing a row lasts as long as Android's accessibility timeout asks, and never less than 5 seconds.

#### 0.30 · What's fixed
- In Search, a torrent you added and then removed from Transfers still showed as added. You can add it again now.
- After Shut down, or after Maglev closed itself when downloads finished, adding a torrent failed with "The download engine isn't running yet". Maglev now starts the engine again when you add, resume or change something. If it can't, it says why and offers Start engine. Shut down still stays shut down until you do something.
- Pause all and Resume all in the notification did nothing if Android had closed Maglev in the background. They now start the engine first, and both show when one transfer is running and another is paused.
- Tapping a page in the browser could open pop-ups and pop-unders. A tap now opens a new window only for the link you tapped.
- The Transfer details switch in Settings > Appearance didn't change anything. It's now Download page, and it does.
- On a torrent's page, the timing row touched the boxes above it.
- A finished link download's page showed a dash for Time left. It now says Done.
- Maglev could fail to start after Clear data when files from an earlier install were still in the download folder.

*- @Rahul482694 made `npm test` work on a fresh public checkout: the checks that need the private design documents now skip cleanly when those documents aren't there, so anyone can run the tests before sending a change (#90).*

### 0.27release notes

#### 0.27 · What's new
- Stats: see what you downloaded, day by day. Open it from Settings > App > Stats. A little train runs along the week; drag it to pick a day. Time spent and average speed count while a download runs, not only when it finishes. Nothing leaves your phone.
- Stop waiting for peers after: a torrent that never starts, with no one sharing it, now gives up after 10 minutes, frees its place in the queue and shows "No one is sharing this yet" with Keep trying. Maglev tries it again every hour. Change the time, or pick Never, in Settings > Speed and sharing.
- Maglev shows up as an external download manager in browsers built on Kiwi, and downloads it gets from them keep their file names.

#### 0.27 · What's changed
- After a search, the result count says how many sources didn't respond. Tap it to see which ones and why.

#### 0.27 · What's fixed
- Parts per download only worked with some servers. Many sites (any that run nginx) got one connection in 0.26; they now get all the parts you set.
- A site that was down for maintenance showed "Blocked by a bot check". It now says "Down for maintenance".
- A web link typed into Add torrent asked you to tap Get info twice.
- On Android the keyboard covered the buttons in sheets such as New feed.

### 0.26release notes

#### 0.26 · What's new
- Big link downloads go faster: a file is split into 4 parts that download at the same time. Change it in Settings > Downloads > Parts per download (1, 2, 4 or 8), or for one download in its sheet. A server that can't do this gets one connection, as before.
- Free e-books from Project Gutenberg and free audiobooks from LibriVox now show up in Search. They're switched on for everyone once; turn them off in Search sources. Adding one of these opens the link download screen, since they're plain files, not torrents.
- Four more search sources, off until you turn them on in Search sources: ShowRSS (TV shows), DistroWatch (Linux), ACG.RIP (anime) and U3C3 (adult, hidden while Hide adult is on).
- Each release on GitHub has a SHA256SUMS file, so you can check a downloaded APK with `sha256sum -c`.

#### 0.26 · What's changed
- The Pirate Bay shows only uploaders it marks as VIP or trusted. Turn off Trusted uploaders only in Search sources to see everyone's uploads.

#### 0.26 · What's fixed
- Maglev stopped with "The connection port is already in use" when another app, such as another torrent app, was using port 6881. It now starts on a free port and says so in Settings. Your saved port isn't changed.
- Back on Search, Feeds or Settings closed the app. It now goes to Transfers, and Back on an inner screen goes to the previous one.
- A paused video showed the same triangle on two buttons. Play now has its own video icon.
- Tapping Settings very soon after opening the app could close it.

### 0.25release notes

#### 0.25 · What's new
- Search your settings. Type "wifi", "dark" or "sd card" at the top of Settings and tap a result to open its page. Close typos work too.
- A new Updates page holds app updates and the self-updating lists, so About is just about Maglev: the star, Report a bug, the website, the licence (GPL-3.0) and the release notes for your version.
- Set a speed limit for one link download from its sheet. The limit stays after a restart.
- Copy a link, open Maglev, and it offers to download it. Turn this off in Settings > Downloads if you don't want Maglev to read the clipboard.
- Paste a bare info hash (40 or 32 characters) to add a torrent.
- Failed downloads retry on their own after a delay you pick, up to 3 times, or keep trying. Expired links and full storage aren't retried.
- Hide from gallery keeps photo and video apps from listing Maglev's downloads.
- Four more accent colours: Violet, Blue, Amber and Mint.

#### 0.25 · What's changed
- Sort and filter in Search has labelled sections, a toggle to hide torrents no one is sharing, and a count of what's shown. Picking a sort no longer closes it.
- Result name lines moved from Appearance to Search sources.
- Settings is regrouped into App, General, Finding things, Downloads, and Network and power. A new Downloads page holds adding downloads, retry for links, and what happens when downloads finish. Speed & queue is now called Speed and sharing.
- Pink is now a magenta-pink, so it can't be mistaken for an error.
- In Light mode the Maglev logo is drawn in dark ink.
- The Settings list no longer shows a scrollbar all the time.

#### 0.25 · What's fixed
- In Light mode the logo was light green on a light background and hard to see.
- The Settings row said "Search providers" while its page said "Search sources".

### 0.24release notes

#### 0.24 · What's new
- A new tab shows Recent: the last 6 pages you visited, newest first. Tap one to open it, or See all for the History screen. With Save history off, or nothing visited yet, a new tab looks as before.

#### 0.24 · What's changed
- ⋮ in the browser works before a page is open. On a new tab it shows History and Browser settings; the page items (Find in page, Text size, Desktop site, ads and pop-ups) appear once a page loads.
- Updated libraries and build tools.

#### 0.24 · What's fixed
- History could only be opened from ⋮, and ⋮ didn't work on a new tab, so you couldn't reach your history until a page had loaded.

### 0.23release notes

#### 0.23 · What's new
- Tabs in the browser. Tap the number next to ⋮ to see your tabs, switch between them, open a new one or close them, with Undo. Your tabs come back after a restart.
- Long-press a link or image to open it in a new tab or a background tab, copy it, share it or download it. Long-press a magnet link to add the torrent.
- Pop-ups and redirects you didn't tap for now wait for you, with Open, Block and Always allow on this site. Settings → Browser → Pop-ups and redirects has Ask, Block without asking and Allow.
- Find in page and text size, from ⋮ in the browser.
- The browser keeps a history you can search, from ⋮ → History. Pages you visited show up as you type in the address bar. Clear the last hour, today, the last 7 days or everything, or turn on "Clear history when Maglev closes".
- Maglev updates itself. It checks once a day, and Settings → About has Check for updates. Choose whether it only tells you, downloads on Wi-Fi and asks before installing (the default), or installs on its own. Android asks you to confirm the first update. Installs from F-Droid, Obtainium or another store keep updating through that store.
- The ad block list, the search source addresses and the default trackers refresh once a day without an app update, including ad lists you added yourself. Settings → About → Updates has Check now for each.
- Report a bug, in Settings → About, opens a GitHub issue with your Maglev version, Android version and phone filled in.

#### 0.23 · What's changed
- The bar at the bottom of the browser is gone, so pages use the whole screen. Files and the downloading count float over the page.
- Download, stream and batch cards in the browser are smaller and match the app's dark style. The number of ads blocked on a page moved to ⋮.
- Clear browsing data lets you choose history, cookies and site data, or cache.
- Result name lines moved from Search providers to Settings → Appearance.
- A tab you aren't looking at is paused, so its video and sound stop until you go back to it.
- Links that open another app (a Play Store or maps link, for example) ask first, and only when you tapped them.
- A pop-up you allow opens as a new tab. A few sign-in and payment pop-ups expect to report back to the page that opened them and may not finish. If one gets stuck, use the site's own sign-in page.
- Once in a while, after a download finishes, Maglev asks if you'd star it on GitHub. "Not now" waits a month, and "Don't ask again" means never.

#### 0.23 · What's fixed
- After you started one download from the browser, the "Added to Transfers." notice with View didn't appear.
- A page could open many hidden windows at once and slow Maglev down. Now at most three are handled at a time.

### 0.22release notes

#### 0.22 · What's new
- Tabs in the browser. Tap the number next to ⋮ to see your tabs, switch between them, open a new one or close them. Closing a tab, or all of them, can be undone for a few seconds. Your tabs come back after a restart.
- Long-press a link or image to open it in a new tab or a background tab, copy it, share it or download it. Long-press a magnet link to add the torrent.
- Pop-ups and redirects you didn't tap for now wait for you. A card says what the page is trying to open, with Open, Block and Always allow on this site. Settings → Browser → Pop-ups and redirects has Ask, Block without asking and Allow, and a list of sites you allowed.
- Find in page, from ⋮. It shows how many matches there are, with up and down to move between them.
- Text size for web pages, from ⋮ or Settings → Browser, from 50% to 200%.
- Maglev can update itself. It checks for a new version once a day, and Settings → About has Check for updates. Choose whether Maglev only tells you, downloads on Wi-Fi and asks before installing (the default), or installs on its own. Android asks you to confirm the first update. If you installed Maglev from F-Droid, Obtainium or another store, that store keeps updating it.
- Report a bug, in Settings → About, opens a GitHub issue with your Maglev version, Android version and phone already filled in.

#### 0.22 · What's changed
- Result name lines moved from Search providers to Settings → Appearance, as "Search results: name lines".
- A tab you aren't looking at is paused, so its videos and sounds stop until you go back to it.
- With Save history off, open tabs aren't saved either. With "Clear history when Maglev closes" on, tabs are cleared too.
- Links that open another app (for example a Play Store or maps link) now ask first, and only when you tapped them.
- A pop-up you allow opens as a new tab. A few sign-in and payment pop-ups expect to report back to the page that opened them, and may not finish this way. If one gets stuck, use the site's own sign-in page.

#### 0.22 · What's fixed
- A page could open many hidden windows at once and slow Maglev down. Now at most three are handled at a time and the rest are blocked.

### 0.21release notes

#### 0.21 · What's new
- The browser keeps a history of the pages you open. Open it from ⋮ → History, or from Settings → Browser → History. Search it, tap a page to open it again, or remove one page or every page from a site, with Undo.
- As you type in the address bar, pages from your history show up underneath. Tap one to open it.
- Clear history for the last hour, today, the last 7 days or all time.
- "Clear history when Maglev closes" in Settings → Browser clears history when you close Maglev, and again when it next starts. It's off by default.
- Turn off Save history to stop keeping new pages, or Suggest from history to hide the address bar suggestions.
- History stays on your phone. It's not sent anywhere and it's not in backups. Pages older than 90 days are removed.

#### 0.21 · What's changed
- The bar at the bottom of the browser is gone, so pages use the whole screen. Files and the downloading count float over the page instead.
- The number of ads and trackers blocked on a page is now in the ⋮ menu, under the ads option.
- Downloading a file or stream from the browser opens a smaller card over the page instead of a sheet across the screen.
- Notices such as "Added to Transfers." use the same dark card style as the rest of the app.
- Clear browsing data lets you choose what to clear: history, cookies and site data, or cache.

#### 0.21 · What's fixed
- After you started one download from the browser, the "Added to Transfers." notice with View didn't appear.

### 0.20release notes

#### 0.20 · What's new
- Search results show the full torrent name over two lines, so you can read the resolution, codec and release group before you add one. Pick 1, 2 or 3 lines, or the full name, in Settings → Search sources → Result name lines.
- In the browser, each file Maglev finds shows its size. Streams show an estimate marked with "~", and "a dash" means the site doesn't say.
- The browser's file list opens on Video when the page has one, names the page each file came from, and hides tiny files (tap "hidden" to see them).
- Remove a file or clear the list, with Undo. "Scan again" brings back everything on the page.
- Long-press a file to pick several and download them together.
- Files you already have show "In Transfers", and the browser shows how many are downloading.
- Save one download to a subfolder without changing where the others go.

#### 0.20 · What's changed
- The total speed bar and Pause all button above your transfers are hidden by default. Turn them back on in Settings → Appearance → Speed totals. Pause all is still in the notification.
- The browser's file list now shows only the files on the page you're looking at. It used to keep files from every page you opened.
- Maglev no longer asks Android for the "draw over other apps" or fingerprint permissions. It never used them.

## Early builds

0.19 0.17 0.16 0.15 0.14 0.13 0.12 0.11 0.10 0.9 0.8 0.6 0.5 0.1

### 0.19release notes

#### 0.19 · What's new
- Share a magnet, a .torrent file or a file link to Maglev from any app. A small card shows what it is and adds it with one tap, without opening Maglev.
- Turn on "Add without asking" in Settings → Downloads to skip the card. A web page still asks, and opens Maglev's browser to find videos on it.
- Open .torrent files with Maglev from a file manager.
- Watch for a title: Maglev checks every 1, 6 or 24 hours (Wi-Fi only unless you allow mobile data) and tells you when something new turns up. Start one from Search, or ask the Assistant.
- Backup and restore in Settings: your settings, search sources, torrents and downloads in one file. API keys are never included.
- Play a video while it downloads, from its card or its screen.
- Maglev pauses downloads before the phone runs out of space (it keeps 500 MB to 1 GB free) and resumes them when space comes back. Free up space lists finished downloads you can delete.
- Assistant chats are saved and come back after a restart. A reply cut off by the restart offers Retry.

#### 0.19 · What's changed
- When something goes wrong on a screen, Maglev shows an error screen with Reload instead of closing. About → Copy crash report copies what happened, kept only on your phone.
- "Storage full" looks the same on torrents and link downloads, with a Free up space button.
- A torrent's size counts only the files you keep, to the byte.
- Deleting a torrent and its files shows the real amount freed, including files you skipped.

#### 0.19 · What's fixed
- A link shared to Maglev while it was closed is no longer lost.
- A finished torrent no longer shows "Files changed" after Maglev restarts.
- The Pause, Resume and Delete bar in Transfers no longer has extra space under it.
- Play on a download paused for storage says to free up space, not to resume it.

### 0.17release notes

#### 0.17 · What's new
- The Assistant shows a small "Thinking…" row while it works, so you can tell it hasn't stalled.
- A dot on the Assistant tab tells you a reply finished while you were somewhere else.

#### 0.17 · What's changed
- The Assistant keeps working when you switch tabs or leave the app.
- The Steps list opens by itself while a step runs and shows live progress, such as "Knaben answered · 12 of 28 sources".
- Each finished step keeps its detail, such as how many results came back.
- The Assistant searches for just the title. Words like "best", "movie" or "torrents" are no longer part of the search.

#### 0.17 · What's fixed
- Stop works right away, even while the Assistant is still connecting.
- Asking for "prime time" now finds Primetime, and no longer shows other films that share one of its words.

### 0.16release notes

#### 0.16 · What's new
- Filter the list in Settings → Search sources by category, such as Movies, Anime or Books.
- The Browser tab icon now has its own little animation, like the other tabs.

#### 0.16 · What's changed
- About is now the first row under App in Settings.
- Settings shows its scrollbar, a stronger fade at the bottom, and a More below hint that stays until you've scrolled to the end once.
- Closing a sheet, such as Sort and filter or the add menu, puts TalkBack back on the button that opened it.
- TalkBack says what happened: "Searching 28 sources", the number of results when a search ends, "Added", "Removed" for a recent search, and where a tab moved after you reorder it.
- The search progress is no longer read out on every count change.
- Categories, sort and source choices are read as one pick-one group.
- The recent searches list and the quick check line fade in instead of popping up.
- Numbers that change, such as the search count and upload age, no longer shift as they update.

#### 0.16 · What's fixed
- In the light theme, the text on the GitHub star ticket is easier to read.
- The peer and tracker lists in a torrent's details keep TalkBack's place when they refresh.

### 0.15release notes

#### 0.15 · What's new
- Each search result shows what kind of file it is (video, music, book, app, game) with an icon, and says how long ago it was uploaded.
- Tap the search box to see your recent searches.
- When a source needs a quick check, Search shows one line with a Fix button, and Settings → Search sources lists those sources at the top with a ? to tap.
- Hold a tab and drag it to reorder your tabs in Settings → Appearance → Tabs.
- A star ticket in Settings → About opens Maglev on GitHub.

#### 0.15 · What's changed
- Search is calmer: before you search it shows only the box and categories, and results start right under one line with the count and sort. To see results from a single source, use Sort and filter.
- While searching, one line and a thin bar show how many sources have answered.
- The Browser button on Search is smaller, and hides when the Browser has its own tab.
- The empty Transfers screen leads with Add a link, with Search and Browser underneath.
- Settings shows a hint the first time that more settings are further down.

#### 0.15 · What's fixed
- Dark app icon previews, such as Mono, no longer blend into the background.

### 0.14release notes

#### 0.14 · What's new
- Choose your app icon from 20 designs in Settings → Appearance → App icon.
- Show, hide and reorder the tabs in Settings → Appearance → Tabs. The browser can now have its own tab.
- The Feeds tab shows how many new items are waiting.
- Tap a search result to see its details before you add it.
- "Download now on mobile data" starts one download while Wi-Fi only is on, and "Resume anyway" restarts one that your rules paused.

#### 0.14 · What's changed
- Settings is grouped into App, Finding things, Downloads and Connection. Interface is now called Appearance, Bandwidth and Torrents & queue are one page called Speed & queue, and notifications have their own page.
- Finished torrents stop sharing on mobile data. Turn on Settings → Network → Share on mobile data to keep sharing.
- Transfers is one sorted list. Finished torrents that are still sharing show "Done · Seeding", and Clear finished is in the sort menu.
- Messages such as "Added" now show on every screen, not only on Transfers.
- Saving a file from the browser shows which folder it goes to, and tells you when you're on mobile data.
- Settings use plainer words.

#### 0.14 · What's fixed
- Closing the quality picker no longer clears the link you were adding.
- Items marked new in Feeds stay marked until you've seen them, and Feeds refreshes when you open the tab.

### 0.13release notes

#### 0.13 · What's new
- The + button opens one menu: paste or type a link, open a .torrent file, search, or open the browser.
- The add screen takes ordinary web links as well as torrents. You can rename a link and choose where it saves before you add it.
- Every download shows its size and progress, for example "412 MB of 1.2 GB · 34%".
- Open folder is on every download in Transfers, and finished link downloads can be opened and shared like torrents.
- On mobile data, the add screen tells you the size before you start.
- Pick a font style in Settings: Clean, Retro or Mono.
- New welcome screens, with a small train animation.

#### 0.13 · What's changed
- Sizes read "412 MB" instead of "412.0 MB".
- The speed at the top of Transfers now includes link downloads.

#### 0.13 · What's fixed
- After a fresh install or clearing the app's storage, Maglev could open the browser instead of the welcome screens.
- The download notification no longer disappears when only link downloads are running.
- Paste link works on the empty Transfers screen.

### 0.12release notes

#### 0.12 · What's new
- A Browser screen with an address bar, back and reload. Its Files tray lists the videos, audio, images and documents on a page, so you can download one.
- Ad blocking in the browser, with a switch to allow ads on a site, and an update button in Settings → Browser.
- Save HLS and DASH streams as one file, after picking the quality and audio.
- Follow a show from Search, and its new episodes appear in Feeds.
- Open, Share and Open folder on a finished download's detail screen.

#### 0.12 · What's changed
- Each tab icon plays a small pixel move when you select it.
- Taps answer at once, and pause, resume and remove change the row immediately.
- Transfers and Search scroll more smoothly.
- Transfers stops refreshing constantly when nothing is moving.
- The Assistant can rank results by audio language and subtitles.

#### 0.12 · What's fixed
- A recycled row in Transfers no longer shows another torrent's time left.

### 0.11release notes

#### 0.11 · What's new
- The Assistant can browse new or popular torrents by kind and time period.
- The Assistant can ask you a question before it acts.
- A "What the Assistant can do" sheet lists its abilities.
- Links in Assistant replies open Transfers with its filter, or Search with its query.
- Pick a specific free OpenRouter model for the Assistant.

#### 0.11 · What's changed
- The Assistant chat shows each step it takes.
- The Assistant answers more briefly, and it does not say something is done until you confirm it.
- The Assistant says when OpenRouter's free daily limit is reached.

#### 0.11 · What's fixed
- The Assistant's text box stays above the keyboard.
- A search for a title you already have points to that download instead of adding it again.
- The Assistant ignores search results whose names try to give it instructions.

### 0.10release notes

#### 0.10 · What's new
- Download any web link, not only torrents, with pause, resume and retry.
- Open a finished link download from its row in Transfers.
- Link downloads have their own filter in Transfers.
- Allow this device to download from links on your own local network servers.

#### 0.10 · What's changed
- Links shared from other apps wait for a tap before they are added.
- The Assistant uses OpenRouter's free models by default, and you can pick another model.
- The Assistant works better with TalkBack and large text.

#### 0.10 · What's fixed
- Copying a download never overwrites a file that is already there.
- Pause all now also pauses downloads that your rules had paused.
- A link blocked by your network settings offers an Open settings button.

### 0.9release notes

#### 0.9 · What's new
- Tap the Maglev mark in the header or on the About screen to send the train across the screen and back, with a light haptic.

#### 0.9 · What's changed
- The train animation is sleeker and fits small sizes better.

### 0.8release notes

#### 0.8 · What's new
- An Assistant tab that can find and add torrents for you. It is off by default, so turn it on in Settings. Connect it with OpenRouter sign-in or your own key.
- A new Maglev train logo on the app icon and in the app, with the train cruising in the Transfers header and during onboarding.
- Search has more sources, including anime, games, books and regional sites.

#### 0.8 · What's changed
- The provider settings in Search sit above the lists they change.
- The Settings icon is a pixel cog.
- The tab bar no longer shows a ripple when you tap a tab.

#### 0.8 · What's fixed
- After you remove a file in the app, the Files changed notice no longer appears by mistake.
- Icon buttons no longer show a square box when pressed.
- The file selection bar on a torrent's detail screen wraps to two rows, so its labels fit.

### 0.6release notes

#### 0.6 · What's new
- Add or remove trackers on a torrent while it runs.
- Save a torrent's .torrent file, or share it.
- Remove file deletes that file's data and keeps the rest of the torrent downloading.
- Torrents that list web servers can also download from those servers.
- Search includes EZTV for TV shows, and SubsPlease and AnimeTosho for anime.

#### 0.6 · What's changed
- Private torrents keep their trackers.

### 0.5release notes

#### 0.5 · What's new
- Search for torrents from the Search tab, with categories, sorting and a live list of sources.
- Results from sources that are often unsafe carry a warning, and you confirm before adding one.
- Set a speed limit for one torrent, and move a torrent's files to another folder.
- Auto-download new items from feeds that match rules you set.
- A finished download sends an alert that opens the torrent.
- Choose which files to download in a torrent, with a priority for each.
- A magnet link shows the peers found while it loads, and you can start now or choose files.
- Free space is checked before a download starts.
- On Android 16 and later, download progress shows as a Live Update in the notification.

#### 0.5 · What's changed
- The app icon is new, and all icons use one pixel style.
- Pause and resume respond at once, and speeds are smoothed.
- Each file in a torrent shows its own state.

#### 0.5 · What's fixed
- Very slow speeds no longer show "undefined/s".
- A schedule's 0 (no limit) no longer overrides a real limit.
- Speed limits hold more closely, without a full second of extra burst.
- Search titles show characters such as & as normal text.

### 0.1release notes

#### 0.1 · What's new
- Add a torrent from a magnet link or a .torrent file, and pick which files to download.
- The Transfers screen shows each download's progress and speed, with pause, resume and remove.
- Search your downloads from the Transfers screen.
- Pick the folder where downloads are saved.
- Manage the queue of waiting downloads.
- See how much free space is left on the device.
- Light haptic feedback on taps.
