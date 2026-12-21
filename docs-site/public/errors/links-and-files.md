# Link and file error messages

_Fix error messages for direct file links, cloud share links, HLS and DASH streams, expired downloads, and blocked server responses in Maglev._

Messages you may see when downloading a direct file link, cloud share link, or stream.

Related: [Files, links and batches](/maglev/docs/guides/files-and-links)

## Messages

### The server returned an error

The website answered with an error code instead of the file.

**What to do:** Try again later or open the link in Maglev's browser to check if it moved.

Code: HTTP_STATUS

### This link needs a sign-in

The server requires an account or login before letting Maglev download this file.

**What to do:** Open the page in your browser, sign in, and copy a fresh download link if the site offers one.

Code: AUTH_REQUIRED

### The site refused this link

The server blocked the download request.

**What to do:** Open the page in Maglev's browser and start the download from there.

Code: LINK_REFUSED

### This download link expired

Temporary download links stop working after a short time.

**What to do:** Tap **Update link** to paste a fresh link, or **Start over** to download from the beginning.

Code: LINK_EXPIRED

### The file changed on the server

The file at this link is different from the one Maglev started downloading.

**What to do:** Tap **Start over** to download the new copy cleanly.

Code: FILE_CHANGED

### Not a file

The link opened a web page instead of a downloadable file.

**What to do:** Open it in Maglev's browser to find the file or video on the page.

Code: NOT_A_FILE

### File check failed

The downloaded file did not match the expected checksum.

**What to do:** Try downloading the file again.

Code: CHECKSUM_MISMATCH

### Download stopped responding

No data arrived for too long and Maglev paused the transfer.

**What to do:** Check your connection and tap **Resume**.

Code: STALLED

### Link tried to reach your local network

Maglev blocked a redirect pointing to a device on your home network.

**What to do:** Check the link source before trying again.

Code: LOCAL_REDIRECT

### Link blocked

Maglev refused to open or download this address.

**What to do:** Check that the link starts with `http://` or `https://`.

Code: BLOCKED

### This share link isn't supported

Maglev cannot read this kind of cloud share link automatically.

**What to do:** Open it in Maglev's browser and download the file directly.

Code: SHARE_UNSUPPORTED

### This share link is private

The file or folder is restricted to signed-in users.

**What to do:** Make sure you have permission to view it, or open it in a browser.

Code: SHARE_PRIVATE

### Too many requests to this cloud site

The cloud host temporarily slowed down downloads from this link.

**What to do:** Wait a while and tap **Resume**.

Code: SHARE_RATE_LIMITED

### Protected stream

This video or audio stream uses DRM protection and cannot be saved.

**What to do:** Maglev does not bypass DRM protection.

Code: STREAM_PROTECTED

### Stream format isn't supported

Maglev cannot save this stream format.

**What to do:** Try another quality or open the page in Maglev's browser.

Code: STREAM_UNSUPPORTED

### Couldn't combine video and sound

Both parts downloaded, but joining them into one file failed.

**What to do:** Try a different quality or free up some storage space.

Code: MUX_FAILED

### No app can open this file

No installed app on your phone registered to handle this file type.

**What to do:** Find the file in your file manager or install an app that opens it.

Code: NO_APP
