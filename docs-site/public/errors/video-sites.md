# Video site error messages

_Fix errors when Maglev reads or downloads from video sites, including unsupported links, sign-in prompts, rate limits, and blocked videos._

Find the message Maglev showed while checking or downloading a video link.

Related: [Videos and audio](/maglev/docs/guides/video-and-audio) · [Sign in for account-only videos](/maglev/docs/guides/sign-in)

## Messages

### No video Maglev can read here. Open it in Maglev's browser to find the video.

Maglev's video reader did not recognize a supported video on this link.

**What to do:** Open the link in Maglev's **Browser** tab, play the video, and check **Find videos**.

Code: SITE_NOT_SUPPORTED

### This site only shows this video to people who are signed in.

The site hides this video behind an account check.

**What to do:** Sign in under **Settings → Video sites → Sites that use your account**, then try again. Private tabs do not send account cookies.

Code: SITE_NEEDS_LOGIN

### Couldn't read this video. Try again.

Maglev could not finish reading the video details from this site.

**What to do:** Tap **Try again**. If it still fails, run **Settings → Video sites → Update now**.

Code: SITE_FAILED

### There's no video in this post. Open it in Maglev's browser to see it.

This link points to a post without a downloadable video (for example text or images only).

**What to do:** Open the page in Maglev's **Browser** tab to see what is on the page.

Code: SITE_NO_VIDEO

### The site offers it in a way Maglev can't save yet. Open it in Maglev's browser to look for another copy.

The site only offered video formats Maglev cannot save right now.

**What to do:** Update video support under **Settings → Video sites**, or open the page in Maglev's **Browser** tab.

Code: SITE_NO_FORMAT

### Video sites aren't available in this build.

Video site support is missing or disabled in this build of Maglev.

**What to do:** Install an official release APK from [Install Maglev](/maglev/docs/start/install).

Code: VIDEO_SITES_UNAVAILABLE

### Video support still runs the version that came with the app, and sites refuse it. Maglev gets the new one by itself on Wi-Fi, or tap Update now.

The bundled video reader is older than what the site currently requires.

**What to do:** Connect to Wi-Fi and let Maglev update automatically, or tap **Update now** in **Settings → Video sites**.

Code: VIDEO_SITES_OUTDATED

### This site sends the video in small pieces. Open it in Maglev's browser, play it, then tap the video in Find videos.

This site delivers the video in small stream pieces instead of one direct file.

**What to do:** Open the page in Maglev's **Browser** tab, press play, then tap the video inside **Find videos**.

Code: SITE_STREAM_ONLY

### The site locks this video, so Maglev can't save it.

The video uses DRM protection so it cannot be saved.

**What to do:** Maglev does not bypass DRM protection.

Code: SITE_PROTECTED

### It may be private, removed or blocked where you are.

The video may be private, deleted, or blocked in your region.

**What to do:** Open the link in a browser to verify it is still public and available.

Code: SITE_UNAVAILABLE

### Try again once it's out.

This video or premiere has not started yet.

**What to do:** Wait until it is published, then try again.

Code: SITE_UPCOMING

### Maglev can save it once the stream has ended.

This is an active live stream.

**What to do:** Wait until the stream ends and try again.

Code: STREAM_LIVE

### It's empty, or every video in it is private or removed.

The playlist has no public videos Maglev can read.

**What to do:** Check in a browser that the playlist is public and contains videos.

Code: PLAYLIST_EMPTY

### The site didn't answer in time. Try again.

The website took too long to respond.

**What to do:** Check your internet connection and tap **Try again**.

Code: READ_TIMEOUT

### Maglev doesn't read video from addresses on your own network.

Maglev does not fetch video pages from addresses on your home network.

**What to do:** Use a public internet link, or open local addresses directly if needed.

Code: LAN_ADDRESS

### Snapchat isn't working right now. Maglev updates its video reader on its own, so try again later.

Snapchat changed its site and the reader cannot read it right now.

**What to do:** Wait for Maglev's automatic video-support update, then try again later.

Code: SITE_SNAPCHAT_DOWN

### Snapchat stories and profiles can't be saved.

Snapchat stories and profiles are not supported.

**What to do:** Try a direct Spotlight video link instead.

Code: SITE_SNAPCHAT_STORY

### Your account can't watch this video. It may be for members only or private.

Your signed-in account does not have permission to view this video.

**What to do:** Confirm in a browser that your account can watch it.

Code: SITE_SIGN_IN_REFUSED

### YouTube blocked this video even with your account. Signing in again won't help. Try again later.

The site blocked the request even with your account signed in.

**What to do:** Try another network or turn off your VPN, then retry.

Code: SITE_BLOCKED_WITH_SIGN_IN

### YouTube is limiting your account or connection for up to an hour. Try again later.

The site temporarily slowed down requests from your account or network.

**What to do:** Wait a while before trying again, or turn off your VPN.

Code: SITE_RATE_LIMITED

### Turn off private browsing to use your account. On this phone, turning it off also signs you out of every site in Maglev's browser.

Private browsing tabs never send or save account cookies.

**What to do:** Use a normal tab or **Settings → Video sites → Sites that use your account**.

Code: SIGN_IN_PRIVATE

### Maglev's browser can't share its sign-in on this phone.

Maglev could not complete sign-in for this site in its built-in browser.

**What to do:** Import a cookies file in **Settings → Video sites → Sites that use your account** only if you trust the source.

Code: SIGN_IN_BROWSER_UNSUPPORTED

### This site only shows this video to people who are signed in.

No saved sign-in session was found for this site.

**What to do:** Sign in under **Settings → Video sites → Sites that use your account**.

Code: SIGN_IN_MISSING

### Maglev can't open the cookies file you imported any more.

The selected cookies file could not be read.

**What to do:** Pick a valid cookies `.txt` file and try again.

Code: SIGN_IN_FILE_UNREADABLE

### Maglev couldn't use your account just now. Try again.

Account sign-in support is not available right now.

**What to do:** Restart Maglev or check for an app update.

Code: SIGN_IN_UNAVAILABLE

### Connect to the internet, then try again.

Maglev could not reach the site over your current connection.

**What to do:** Check your Wi-Fi, mobile data, or VPN and tap **Try again**.

Code: NETWORK

### YouTube needs a part of Maglev that doesn't run on this phone. Reinstalling Maglev may fix it.

The helper needed to read this site's page stopped unexpectedly.

**What to do:** Try again, and update video support under **Settings → Video sites**.

Code: SITE_JS_ENGINE_FAILED

### This site isn't letting Maglev read this page right now. Open it in Maglev's browser instead.

Code: SITE_BLOCKS_READER
