# App startup error messages

_Fix error messages when Maglev shows The downloader didn't start, including missing native libraries, low storage, and Android startup failures._

Messages when Maglev cannot start its downloader.

Related: [The downloader didn't start](/maglev/docs/troubleshooting/app-wont-start)

## Messages

### The downloader didn't start

The native downloader part of the app failed to load.

**What to do:** Tap **Start the downloader**. If it keeps happening, reinstall the APK matching your phone.

Related: [App won't start](/maglev/docs/troubleshooting/app-wont-start)

Code: ENGINE_UNAVAILABLE

### The downloader isn't running

Maglev tried to add a transfer before the downloader finished starting.

**What to do:** Tap **Start the downloader** and try again.

Related: [App won't start](/maglev/docs/troubleshooting/app-wont-start)

Code: NOT_INITIALIZED
