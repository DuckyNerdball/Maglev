# Maglev settings reference

_Complete index of all 39 Settings screens and 245 options in Maglev for Android, with plain-English explanations and defaults._

Use the search box at the top of the **Settings** tab in Maglev to jump directly to any option and highlight it. This page lists all 245 options across 39 screens.

## About

| Option | Section | Notes |
|---|---|---|
| Help and guides | General | Opens the Maglev user guide in your browser. |
| Report a bug | General | Opens GitHub's bug form with the app version and phone details filled in. Include the debug log or crash report when you can. |
| Export debug log | General | Makes a debug log and opens the share sheet, after a warning that it can include file names and website addresses. Use it when you report a bug, and share it only with someone you trust. |
| Built by Kaos | General | Credits the developer, Kaos, and opens the Maglev source code on GitHub. |
| Reddit community | General | Opens r/MaglevDownloader, the Maglev community on Reddit. |
| Support Maglev | General | Opens the ways to support Maglev: GitHub Sponsors, Ko-fi and UPI. Use it if you want to help keep Maglev free and ad-free. |
| Clear crash log | General | Deletes the saved crash log from this phone. It only shows when a crash log exists. |
| Website | General | Opens the Maglev website in your browser. It only appears when the build includes a website address. |
| Privacy policy | General | Opens the privacy policy in your browser. It only appears when the build includes a privacy policy address. |
| Open-source license | General | Shows GPL-3.0 and opens the licenses page. |
| Source code on GitHub | General | Opens the Maglev source code on GitHub. |
| Copy crash report | General | Copies the crash report so you can paste it into a bug report. It only shows when a crash log exists. |
| Clear slow start notes | General | Removes the recorded slow start notes. |
| Copy slow start report | General | Copies the slow start report to the clipboard, ready to paste into a bug report. |

## Adding and finishing

| Option | Section | Notes |
|---|---|---|
| Close when done | When downloads finish | Closes Maglev after the last download finishes. Default: Off. |
| Resume after restart | When downloads finish | Continues downloads after the phone restarts or Maglev updates. Default: On. |
| Start shared links right away | Adding downloads | Starts shared magnets, torrent files and file links at once with all their files, with no card. Default: Off. A torrent file from a file manager still asks which files, and web pages still show the card. |
| Ask about copied links | Adding downloads | Asks whether to download a link on your clipboard when you open Maglev. Default: On. Android shows a notice when Maglev reads the clipboard. |
| Parts per download | Link downloads | Sets how many connections a link download uses. Default: 8. More parts can be faster; some servers refuse many at once and Maglev then uses one. |
| Video stream parts at once | Link downloads | Sets how many pieces of a video stream are fetched at once. Default: 6. More can be faster on a fast connection and uses more memory. |
| Retry failed downloads | Link downloads | Sets the wait before a failed link download tries again by itself, from 1 to 1440 minutes, or Off. Default: 5 min. Only downloads that failed on a bad connection or a busy server try again. |
| Retry with no limit | Link downloads | Keeps retrying a failed download at the same wait instead of stopping after three tries. Default: Off. Only shown when Retry failed downloads is not Off. |

## Advanced network

| Option | Section | Notes |
|---|---|---|
| Incoming port | Connection | The port Maglev listens on for incoming peer connections, from 1024 to 65535. Default: 6881. |
| UPnP | Connection | Asks your router to open the incoming port automatically. Default: On. |
| DHT | Connection | Finds peers without a tracker through the distributed hash table. Default: On. |
| Local peer discovery | Connection | Finds peers for the same torrent on your local network. Default: On. |
| SOCKS5 proxy | Proxy | Sends peer and web traffic through a SOCKS5 proxy. Default: Off. |
| Host | Proxy | The address of the SOCKS5 proxy. Default: 127.0.0.1. |
| Port | Proxy | The port the SOCKS5 proxy listens on. Default: 1080. |
| Username | Proxy | The user name for a proxy that needs a login. Default: None. |
| Password | Proxy | The password for a proxy that needs a login. Default: None. |
| Encrypt peer connections | Encryption | Chooses whether peer connections are encrypted when possible, always, or never. Default: When possible. |
| Block bad addresses | IP blocklist | Blocks peers whose addresses are on the blocklist file you choose. Default: Off. |

## Appearance

| Option | Section | Notes |
|---|---|---|
| Mode | General | Sets the look of the app: OLED, Dim, Light or System. Default: OLED. Pick System to follow your phone's dark or light setting. |
| Accent | General | Picks the highlight color used for buttons, active states and progress. Default: Lime. |
| Font | General | Picks the font style for the interface: Clean, Retro or Mono. Default: Clean. It applies as soon as you pick it. |
| Download page look | General | Chooses how much each download shows on the download page: Compact or Detailed. Default: Compact. Detailed adds amounts, connections and timing. |
| Transfer name lines | General | Sets how many lines a long transfer name can use on its card, or Full name to show all of it. Default: 2. |
| File name lines | General | Sets how many lines a long file or folder name can use in a torrent's file list, or Full name to show all of it. Default: 2. |
| Speed totals | General | Shows total download and upload speed above your transfers, with Pause all. Default: Off. |
| Tabs | General | Chooses which tabs appear in the bar and their order; Transfers and Settings always show. Default: Feeds is hidden. The Assistant tab only appears while the Assistant is on in Settings. |
| Reorder tabs | General | Opens a sheet where you move tabs up or down to change their order. |
| App icon | General | Picks the launcher icon Maglev uses on your home screen. Default: Teal. Android only; the change appears after you leave Maglev. |
| Swipe to pause or remove | General | Lets you swipe a download right to pause or resume it, or left to remove it from the list. Default: On. Removing a download from the list keeps its files. |
| Vibration | General | Turns short buzzes on taps, on downloads that start and on downloads that finish on or off. Default: On. Notification vibration is set in Android settings instead. |
| Show file type icons in Transfers | General | Shows an icon for the kind of file on each download in Transfers. Default: On. |

## Assistant

| Option | Section | Notes |
|---|---|---|
| Assistant | General | Adds the Assistant tab; when off, the tab is hidden and nothing is sent anywhere. Default: Off. |
| Tokens used | General | The tokens the Assistant has sent and received on this phone, with input and output on the second line. It appears only after the first use. |
| Show the usage notice again | General | Brings back the usage notice the next time you open the Assistant tab. It shows only after you have accepted the notice once. |
| Address | Provider | The address of the computer running your own OpenAI-compatible server, such as Ollama. It appears for the Custom provider, where http is allowed on a private address. |
| Use another provider or paste a key | Provider | Opens the provider form to choose a provider, paste its API key, pick a model and test it. The key is kept in secure storage. |

## Auto-download

| Option | Section | Notes |
|---|---|---|
| Download new items automatically | General | Checks your feeds in the background and adds matching torrents. Default: Off. |
| Check every | General | How often the background check runs while auto-download is on. Default: 30 min. |
| Add rule | Rules | Opens the rule editor to choose which new feed items are downloaded and from which feeds. |
| Check now | Status | Runs a feed check right away instead of waiting for the next one; the status above shows what it found. |
| Open Feeds | Rules | Opens the Feeds tab, where you follow feeds; it replaces Add rule until you follow one. |
| Skip episodes I already have | Rules | Adds each episode once, even when other qualities of it appear; off adds every matching item. Default: On. |
| Start paused | Rules | Added torrents wait until you resume them. Default: Off. |
| Rule is on | Rules | Whether this rule runs; off keeps it in the list but it adds nothing. Default: On. |

## Backup and restore

| Option | Section | Notes |
|---|---|---|
| Export backup | General | Saves your settings, bookmarks, lists, torrents and downloads to one backup file, without passwords, API keys or tokens. Do it before changing phones or after setting things up the way you like. |
| Restore from backup | General | Opens a backup file and shows what it holds so you can pick what to restore. |
| Settings | What to restore | Restores your settings, browser preferences, bookmarks and your update and list choices. It replaces the settings on this phone after you confirm. |
| Search sources | What to restore | Restores your search sources and which ones are on. |
| Feeds, rules and watched titles | What to restore | Restores your feeds, their auto-download rules and the titles you watch. |
| Schedule | What to restore | Restores your scheduled downloads and their rules. |
| Assistant | What to restore | Restores your assistant preferences. |
| Torrents | What to restore | Adds the backup's torrents again, paused. Files are not in the backup, so Maglev checks the saved folder first. |
| Downloads | What to restore | Adds the backup's downloads again, paused. Files are not in the backup, so Maglev checks the saved folder first. |
| Include stats | General | Adds your download stats to the backup, including the names of what you downloaded and the sites they came from. Default: Off. |
| Stats | What to restore | Restores the stats saved in the backup file. It only shows when the file has stats. |

## Browser

| Option | Section | Notes |
|---|---|---|
| Bookmarks | Your pages | Opens your saved pages, where you can search, rename or remove them. |
| Import bookmarks | Your pages | Adds bookmarks from an HTML file or a Safari ZIP. |
| Export bookmarks | Your pages | Saves your bookmarks as an HTML file that other browsers can import. |
| History | Your pages | Opens the pages you visited, grouped by day. |
| General | Browsing | Opens the browser's general settings: search engine, text size, pages, links and tabs. |
| Start page | Browsing | Opens the start page settings for often visited sites and bookmarks. |
| Privacy and site data | Privacy and safety | Opens private browsing, history, cookie and clear-data settings. |
| Ads and pop-ups | Privacy and safety | Opens ad blocking, filter lists, allowed sites and pop-up settings. |
| Found files and security | More | Opens the found-files and security switches. |

## Browser · Ads and pop-ups

| Option | Section | Notes |
|---|---|---|
| Ad blocking | Ads | Blocks ads and trackers on the pages you open. Default: On. Turn it off only when a site won't work with blocking on. |
| Allowed sites | Ads | Sites where blocking is off, so their ads and trackers load. Remove a site here to block on it again. |
| Ask me | Pop-ups and redirects | Asks with a card before a pop-up opens; this is the default. |
| Always block | Pop-ups and redirects | Blocks pop-ups and redirects without asking. |
| Always allow | Pop-ups and redirects | Lets pop-ups open in a new tab without asking. |
| Sites with their own setting | Pop-ups and redirects | Every site where you set pop-up or redirect rules just for that site. |
| Filter lists | Ads | Opens the lists that decide what is blocked, with a switch for each. Open it to turn a list on or off, or to update them. |
| Blocked pop-ups | Pop-ups and redirects | Lists the pop-ups blocked for each site, where you can unblock them or allow them instead. |

## Browser · Allowed sites

| Option | Section | Notes |
|---|---|---|
| Search sites | General | Filters the allowed sites as you type part of an address. |
| Blocking on this site | General | The sites where Blocking on this site is off, so their ads load. Turn it off for a site from the page's ⋮ menu, and remove it here to block on it again. |

## Browser · Blocked pop-ups

| Option | Section | Notes |
|---|---|---|
| Search sites | General | Filters the blocked pop-ups list by site or by the address of a blocked link. |

## Browser · Filter lists

| Option | Section | Notes |
|---|---|---|
| EasyList | Built in | Blocks ads on most websites. Default: On. |
| uBlock Origin filters | Built in | Blocks more ads and pop-ups that EasyList misses. Default: On. |
| EasyPrivacy | Built in | Blocks trackers that follow you from site to site. Default: On. |
| uBlock Origin privacy | Built in | Blocks more trackers, including tracking added to links. Default: On. |
| uBlock Origin badware | Built in | Blocks sites known for scams and malware. Default: On. |
| uBlock Origin unbreak | Built in | Lets through what sites need so pages keep working. Default: On. |
| uBlock Origin quick fixes | Built in | Applies same-day fixes for sites that the other lists break. Default: On. |
| Adblock Warning Removal List | Built in | Turns off the “turn off your ad blocker” walls some sites show. Default: On. |
| Maglev fixes | Built in | Catches sign-in pop-ups and open-in-app banners that other lists miss. Default: On. |
| HaGeZi Pro: trackers and telemetry | Built in | Blocks tracking, telemetry and ad servers that DNS blockers catch. Default: On. |
| StevenBlack hosts | Built in | Adds a large hosts list of ad and malware addresses. Default: Off. Turn it on if you want extra coverage beyond the built-in lists. |
| Malware | Malware | The Malware group of uBlock Origin lists, for sites that spread scams, phishing and malicious downloads. |
| Multipurpose | Multipurpose | The Multipurpose group of general hosts lists that block ad and tracking servers. |
| Annoyances | Annoyances | The Annoyances group of lists that hide cookie notices, social widgets and pop-up overlays. |
| Regions | Regions | Shows the lists for languages and countries, and how many of them are on. |
| Add list address | Built in | Adds your own hosts or filter list from an https address. Use it for a list that a site or a friend gives you as a link. |
| Update now | General | Downloads the newest version of every list that is on. Tap it when a list looks out of date or blocking misses something. |

## Browser · Found files and security

| Option | Section | Notes |
|---|---|---|
| Hide small files in Find videos | Found files | Hides video and audio under 1 MB and images under 50 KB in the list of found files. Default: On. |
| Name found files after the page | Found files | Names a found file after the page when the site gives it a meaningless name. Default: On. |
| Show Files button | Found files | Shows a Files button over web pages. Hold and drag it to move it; Files is always in the page's ⋮ menu too. Default: On. |
| Use https when possible | Security | Tries the secure https address of a page before the plain http one. Default: On. |

## Browser · General

| Option | Section | Notes |
|---|---|---|
| DuckDuckGo | Search engine | The default engine: searches with DuckDuckGo when you type words instead of an address. |
| Add search engine | Search engine | Adds your own search engine, up to eight, with %s where the search words go. Use it for an engine such as SearXNG or Kagi that isn't in the list. |
| Google | Search engine | Searches with Google when you type words instead of an address. |
| Bing | Search engine | Searches with Bing when you type words instead of an address. |
| Brave | Search engine | Searches with Brave when you type words instead of an address. |
| Open links from other apps | Links from other apps | Makes Maglev your default browser for links that other apps open. Default: On. Turn it off to let Android use another browser or ask you each time. |
| Desktop site by default | Pages | Asks sites for their desktop version by default. Default: Off. |
| Text size | Text size | Sets the text size for pages, from 50% to 200%. Default: 100%. Raise it when text is hard to read on small pages. |
| Open links in this group | Tabs | Puts a link that a tab opens into that tab's group. Default: Off. Turn it on if you keep your tabs in groups. |
| Dark pages | Pages | Darkens pages that only have a light look while Maglev is dark. Default: On. |

## Browser · Privacy and site data

| Option | Section | Notes |
|---|---|---|
| Clear browsing data | Cookies and site data | Clears history, cookies, site data and cached pages, each with its own checkbox. Use it when you want to sign out of sites or free space. |
| Private browsing | History | Keeps no history or open tabs and clears cookies and cached pages when you leave the browser. Default: Off. Turn it on for browsing you don't want saved. |
| Keep pop-up and ad choices from private tabs | History | Keeps the pop-up and ad choices you make in private tabs after private browsing ends. Default: Off. Turn it on if you want those choices to stick. |
| Save history | History | Keeps the pages you open on this phone. Default: On. |
| Suggest from history | History | Shows matching pages under the address bar as you type. Default: On. |
| Clear history when Maglev closes | History | Clears history when Maglev closes and again when it next starts. Default: Off. |
| Clear history | History | Removes saved history for a range you choose, from the last hour to all time. |
| Block cookies from other sites | Cookies and site data | Refuses cookies set by sites other than the one in the address bar. Default: On. |
| Ask sites not to sell or share my data | Cookies and site data | Sends the Global Privacy Control signal that asks sites not to sell or share your data. Default: On. |

## Browser · Sites with their own setting

| Option | Section | Notes |
|---|---|---|
| Block automatic redirects | General | Stops this site from moving you to another site by itself. Default: Off. Turn it on for a site that keeps redirecting you somewhere. |
| Add destination | General | Adds an address that this site may redirect you to, even on its own. |
| Pop-ups | General | Chooses this site's pop-ups: browser default, always allow or always block. Default: Use browser default. |
| Add site | General | Opens a site's own settings after you type its address. Use it when one site needs its own pop-up or redirect rules. |
| Search sites | General | Filters the site list as you type part of an address. |

## Browser · Start page

| Option | Section | Notes |
|---|---|---|
| Show often visited sites | On a blank tab | Shows the sites you open most, from your history, on a blank tab. Default: On. |
| Show bookmarks | On a blank tab | Shows your bookmarks as tiles on a blank tab. Default: On. |

## Debrid services

| Option | Section | Notes |
|---|---|---|
| Debrid services | General | Connects a paid debrid service that downloads torrents on its servers and sends you the files over a direct link. Maglev works the same without one. |
| Use debrid | General | Shows a Direct or Debrid choice when you add a torrent. Default: Off. |
| TorBox | Services | Opens TorBox's sheet to sign in with a code or paste an API key, and to disconnect. A Free plan cannot be used from apps, so it needs a paid plan. |
| AllDebrid | Services | Opens AllDebrid's sheet to sign in with a PIN or paste an API key, and to disconnect. It is experimental and needs a paid plan. |
| Real-Debrid | Services | Opens Real-Debrid's sheet to sign in with a code or paste an API token, and to disconnect. It is experimental and needs a paid plan. |
| Offcloud | Services | Opens Offcloud's sheet to paste an API key and to disconnect. It is experimental and needs a paid plan. |
| Default for new torrents | Adding torrents | Sets what Add torrent starts on, Direct or a connected service. Default: Direct. |
| If the service doesn't have it | Adding torrents | Chooses what happens when the service doesn't have a torrent cached: ask, fetch it there, or download directly. Default: Ask. |
| Remove from the service after download | Adding torrents | Removes the torrent from your debrid account once the files are on your phone, which frees space. Default: On. |

## Languages

| Option | Section | Notes |
|---|---|---|
| Your languages | Your languages | The languages Maglev tries, first to last, with arrows to reorder and a close button to remove each. Default: Empty, following your phone. |
| All languages | All languages | Search every language and tap one to add it to your list. |

## Licenses

| Option | Section | Notes |
|---|---|---|
| Read the license | General | Opens the full GNU General Public License v3.0 text, the license Maglev uses, on GitHub. |
| Built with | General | The open-source projects Maglev is built with, each with its license; tap one to open its page. |

## Network

| Option | Section | Notes |
|---|---|---|
| Wi-Fi only | General | Pauses downloads while you are on mobile data. Default: Off. |
| Share on mobile data | General | Lets finished torrents keep uploading on mobile data; with it off, sharing waits for Wi-Fi. Default: Off. |
| Only download over a VPN | General | Pauses downloads while no VPN is connected. Default: Off. |
| Advanced | General | Opens the advanced network settings for port, peer finding, proxy, encryption and the IP blocklist. |

## Notifications

| Option | Section | Notes |
|---|---|---|
| Finished-download alerts | General | Opens Android's settings for finished-download alerts, where you choose their sound and banners. |
| Live progress in status bar | General | Shows download progress at the top of your screen on Android 16 and later. The row opens Android's live update settings for Maglev. |
| How downloads look in notifications | General | Chooses whether downloads share one summary notification or get one each, up to five. Default: One summary. |
| Own notification for big downloads | General | Gives downloads over 1 GB their own notification while the summary is used. Default: Off. Only shown when downloads use one summary. |

## OpenSubtitles

| Option | Section | Notes |
|---|---|---|
| Use OpenSubtitles | General | Searches OpenSubtitles by file fingerprint and title. Default: Off until you add an API key. |
| Use for automatic subtitles | Today's allowance | Lets automatic subtitle searches for new videos use your OpenSubtitles downloads, up to your daily limit. Default: Off. |

## Power

| Option | Section | Notes |
|---|---|---|
| Charging only | General | Downloads only while the phone is plugged in. Default: Off. |
| Pause below | General | Pauses downloads when the battery drops below this level. Default: 20%. Set it to Off to let downloads run at any battery level. |

## Release notes

| Option | Section | Notes |
|---|---|---|
| Release notes | General | The release notes for the version you have installed, one card per heading. Open it after an update to see what changed. |

## Scheduling

| Option | Section | Notes |
|---|---|---|
| Use a schedule | General | Turns the schedule on, so your rules pause or slow downloads at set times. Default: Off. The line below shows the active rule or when the next change happens. |
| Only download at night | General | Adds a rule that pauses downloads from 07:00 to 01:00, so they only run between 01:00 and 07:00. The button disappears once that rule exists. |
| Add rule | Rules | Opens a new rule, where you pick the days, times and whether it pauses downloads or limits their speed. The sheet opens on Pause from 09:00 to 17:00 on every day; change any of it before saving. |

## Search sources

| Option | Section | Notes |
|---|---|---|
| Show adult sources | What sources to show | Lists adult sources under Off so you can turn them on; turning it off switches them all off and drops the Adult category. Default: Off. |
| Include adult results in All | What sources to show | With adult sources on, also mixes their results into All; off keeps them under the Adult chip only. Default: Off. |
| Warn about risky sources | What sources to show | Marks results from sources known for fake or harmful uploads. Default: On. |
| Clear robot-check passes | What sources to show | Forgets the robot-check passes saved for each site, so you are asked again. It appears only after you pass one. |
| Wait for slow sources | How search behaves | How long Maglev waits for a slow source before giving up on it for that search. Default: 8 s. |
| Results per source | How search behaves | The most results taken from each source in one search. Default: 50. |
| Trusted uploaders only | How search behaves | Hides Pirate Bay uploads from ordinary members. Default: On. |
| Hide dead torrents | How search behaves | Leaves out results no one is sharing. Default: On. |
| Show sources for | Show sources for | Filters the On and Off lists to the sources for one kind of content, such as Movies or TV. Default: All. |
| Result name lines | Results | How many lines a long result name can use in Search; Full name shows all of it. Default: 2 lines. |
| Connect Jackett or Prowlarr | Your own indexer | Adds a Jackett or Prowlarr server you already run as a Torznab source, so you can search the trackers it supports, private ones included. |

## Settings

| Option | Section | Notes |
|---|---|---|
| Stop Maglev | General | Stops every download and closes Maglev after you confirm. Downloads stay stopped until you open Maglev again. |

## Sites that use your account

| Option | Section | Notes |
|---|---|---|
| Add a site | General | Adds a site whose sign-in Maglev can use for downloads; enter an address like youtube.com. |
| Use a cookies file | General | Expands the cookies-file import: export cookies.txt on a computer, send it to your phone and import it here for sites that will not sign in in Maglev's browser. The file is kept encrypted on this phone and never backed up. |

## Speed and sharing

| Option | Section | Notes |
|---|---|---|
| Boost mode | Boost | Uses Wi-Fi and mobile data together to speed up downloads. Default: Off. It uses more battery and mobile data, and stops at your limit, while roaming or while a VPN is on. |
| Mobile data limit | Boost mode | Sets how much mobile data Boost mode may use before it stops. Default: 1 GB. Pick between 50 MB and 1 TB, or turn the limit off for No limit. |
| Count data used | Boost mode | Chooses whether the mobile data limit counts per day or per month. Default: Per day. Only shown when a limit is set. |
| Month starts on | Boost mode | Sets the day of the month your plan renews, so the monthly count resets on that day. Default: 1. Only shown when the limit counts per month. |
| Only while charging | Boost mode | Pauses Boost mode while the phone is not charging. Default: Off. |
| Download limit | Speed | Caps the download speed, or leaves it at No limit. Default: No limit. |
| Upload limit | Speed | Caps the upload speed used for sharing, or leaves it at No limit. Default: No limit. |
| Connections per torrent | Speed | Sets how many peer connections one torrent may use. Default: 60. Enter a whole number from 10 to 500. |
| Active downloads | Queue | Sets how many torrents download at once; extra torrents wait in the queue. Default: 3. Enter a number from 1 to 100. |
| Stop a stuck torrent after | Queue | Stops a torrent that finds no one after this long and frees its place in the queue. Default: 10 min. Pick Never to wait with no time limit. |
| Sharing at once | Queue | Sets how many finished torrents share at once. Default: 3. Enter a number from 1 to 100. |
| Stop when done | Queue | Stops a finished torrent instead of sharing it. Default: Off. The two limits below still apply to torrents set to keep sharing in their own options. |
| Share until I have uploaded this many times the size | Queue | Stops sharing after you upload this many times the torrent's size. Default: ×1.5. Unlimited turns the ratio limit off, and 1 means one full copy. |
| Share for at most | Queue | Stops sharing a torrent after this long. Default: 6 hours. Unlimited turns the time limit off. |

## Stats

| Option | Section | Notes |
|---|---|---|
| Stats | App | Opens Stats: what you downloaded by week, month, year or all time, across Overview, Cargo, Saved, Speed, Blocker and Records. |
| Forget Stats history | App | Removes every recorded download, day and month from Stats; your downloaded files stay. It can't be undone. |
| Year in review | App | The Year in review card, offered from 1 December to 31 January, where you pick what it shows and share it. It needs at least one finished download that year. |
| Share year card | App | Shares the year card as an image through Android's share sheet, after you pick what it shows. |
| Keep stats | App | Keeps counting new downloads in Stats on this phone; off stops new counting, and what is kept stays until you forget it. Default: On. |

## Storage

| Option | Section | Notes |
|---|---|---|
| Download folder | General | Shows where finished downloads are saved. Default: Download/Maglev. |
| Change folder | General | Opens Android's folder picker to choose another download folder. New downloads go there; files already saved stay where they are. |
| Use default folder | General | Switches back to the default download folder. It only shows when you have picked a custom folder. |
| Sort by type | General | Puts new downloads into a folder for their type, such as Videos or Music. Default: On. |
| Type folders | Type folders | Lets you rename the folder each type saves into: Videos, Music, Documents, Archives, Apps, Images and Other. The rows are disabled while Sort by type is off. |
| Saved folders | General | The folders you picked for one download, kept ready on the Save to card. Removing one leaves its files where they are. To re-pick one or clear the list. |
| Hide from gallery | General | Keeps Maglev's downloads out of the phone's Photos and video apps. Default: Off. |

## Storage · Saved folders

| Option | Section | Notes |
|---|---|---|
| Clear all | General | Empties the saved folder list after you confirm. Your files stay where they are. |

## Subtitle sources

| Option | Section | Notes |
|---|---|---|
| Subtitle sources | General | Each subtitle source with its switch, the languages it finds, and a note when Maglev turned it off. |

## Subtitles

| Option | Section | Notes |
|---|---|---|
| Subtitles | General | Shows Find subtitles on videos; off dims every option below and stops lookups. Default: On. |
| Get subtitles for new videos | General | Gets subtitles for new videos in your languages while Maglev is open; turning it on asks first, because video names go to your sources. Default: Off. |
| Languages | Looking for | The languages Maglev looks for, in order, on the Languages screen. Default: Empty, following your phone. |
| Hearing impaired | Looking for | Chooses what to do with subtitles that describe sounds: show them next to the others, prefer them, or avoid them. Default: Show both. |
| Subtitle sources | Where from | Opens the list of subtitle sources, where each one can be turned on or off. |
| OpenSubtitles | Where from | Opens OpenSubtitles, where you add an API key and can sign in to raise your daily download limit. |
| Subtitle privacy | General | A note that a subtitle lookup sends the video's file name and a fingerprint of the file to the sources you use, and nothing is sent before you tap Find subtitles. |

## Tips

| Option | Section | Notes |
|---|---|---|
| Tips | App | Opens the Tips deck: short how-to cards by topic, one at a time, and it remembers where you stopped. |

## Updates

| Option | Section | Notes |
|---|---|---|
| App version | App | Shows the version of Maglev on this phone, with an Update available badge when a newer one is known. |
| Check for updates | App | Checks GitHub for a newer version now and shows the result under the row. Use it when you don't want to wait for the daily check. |
| When an update is found | App | Chooses what happens when a new version is found: tell you, download it on Wi-Fi and ask, or install it automatically. Default: Download on Wi-Fi, then ask. |
| Check for updates another way | App | Checks GitHub's release list directly when the normal signed check fails. Use it only if the usual check fails; Maglev asks first and remembers nothing it finds. |
| Check automatically | App | Asks GitHub for the latest version once a day. Default: On. |
| Update lists automatically | Lists | Updates the filter lists, search sources and trackers once a day. Default: On. |
| Filter lists | Lists | Shows when the ad and tracker filter list last updated, with a Check now button. Check now if ads get through or a page looks broken. |
| Search sources and trackers | Lists | Shows when the search sources and tracker list last updated, with a Check now button. Check now if searches miss sources or a torrent finds no peers. |
| Show new features after updates | App | Shows a short card about a new feature after an update. Default: On. |

## Video sites

| Option | Section | Notes |
|---|---|---|
| Update automatically | Video support | Updates the video site reader in the background once a day on Wi-Fi. Default: On. Some sites stop working when the reader is old. |
| Update on mobile data | Video support | Lets the daily reader update use mobile data as well as Wi-Fi. Default: Off. Leave it off to keep updates on Wi-Fi. |
| Video reader | Video support | Shows the reader's version and last check, with Check now to update it. The line under it says why the last check did not update. |
| When you share a link | General | Chooses what sharing a video link does: show the card or download right away. Default: Show the card. With Ask each time for video quality, video links still open the card. |
| Save as | General | Chooses whether video links save as Video or Audio. Default: Video. Links from music sites always start on Audio. |
| Audio quality | General | Sets the highest audio bitrate Maglev takes; Best and Smallest sit at the ends. Default: Best. |
| Audio format | General | Sets how audio saves are written: Best quality, Original, Opus, M4A or MP3. Default: Best quality. |
| MP3 bitrate | General | Sets the bitrate for MP3 saves, or Variable to adapt to the sound. Default: Variable. Only shown when the audio format is MP3. |
| Lyrics | General | Saves song lyrics next to the audio file and inside it when they can be found. Default: On. When the site has none, the song's name, artist, album and length go to LRCLIB, never for private videos. |
| Video quality | General | Sets the tallest video height Maglev takes, or Ask each time. Default: 1080p. Maglev takes this height or the closest one below it; HDR versions are never picked for you. |
| Sound language | General | Chooses the sound track for videos with more than one: Original or your phone's language. Default: Original. If there is no track in your language, you get the original. |
| Save extras in the video | General | Puts the title, channel, date, cover, chapters and chosen subtitles inside saved videos. Default: On. Subtitles are still saved as their own file too. |
| Playlists get their own folder | General | Saves a playlist or album in a folder named after it. Default: On. |
| Number files in playlist order | General | Starts each file with its place in the playlist, like 01 - Title. Default: On. |
| Sites that use your account | General | Opens the sites you have signed in to, so Maglev can use your account for videos that need it. |
| Video sites | General | The defaults for links from video and music sites, from sharing and quality to playlists and the reader. |

## Watches

| Option | Section | Notes |
|---|---|---|
| Download from risky sources | General | Lets a watch's notification offer Download for a new copy that only risky sources list. Off opens Search instead, where the copy carries its warning, and the switch stays disabled unless Warn about risky sources is on. |
| Use mobile data | General | Lets this watch check over mobile data; off means Wi-Fi only. Default: Off. |
| Check every | General | How often this watch is checked for new copies of the title. Default: 6 hours. |
| Watches | General | Your watches, each with its filters, last check and last new copy, plus Pause and Delete. Search for a title and tap Watch to add one. |
