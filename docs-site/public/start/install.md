# Install Maglev on Android

_Install Maglev on Android 7.0 or later in under a minute, pick the right APK for your phone architecture, verify the signing key, and stay updated._

**Quick answer:** Download Maglev-v1.7-universal.apk (works on any Android 7.0+ phone), open it, and tap **Install**. Free, open source, and no account needed.

## Install in 4 steps

1. Open the [Maglev download page](https://harshdayal.dev/maglev#install) or the [latest release on GitHub](https://github.com/Kaos599/Maglev/releases/latest).
2. Download the recommended APK for your phone (most phones use `arm64-v8a`; if you are unsure, pick `universal`).
3. Open the downloaded file and tap **Install**. If Android asks, allow your browser or file manager to install apps from that source.
4. Open **Maglev** and follow the first-launch screens to allow notifications and pick your download folder.

## Only trust official sources

Only install Maglev from [github.com/Kaos599/Maglev](https://github.com/Kaos599/Maglev) or [harshdayal.dev/maglev](https://harshdayal.dev/maglev).

Maglev is an Android app for phones, tablets, Chromebooks and emulators, on Android 7.0 and later. The Android app is the only official Maglev.

## Updates

Open **Settings → Updates → Check for updates** inside Maglev to install new releases. Video support (yt-dlp) updates separately on Wi-Fi under **Settings → Video sites**.

## Advanced options

  ### Which APK file should I pick? (smaller downloads)

Each release on GitHub includes four files. Current version: **1.7**.

        File
        Pick this for

      - `Maglev-v1.7-arm64-v8a.apk`: Most phones from the last six years
- `Maglev-v1.7-armeabi-v7a.apk`: Older 32-bit phones
- `Maglev-v1.7-x86_64.apk`: Chromebooks and emulators
- `Maglev-v1.7-universal.apk`: Any device, if you are not sure

  ### Auto-update with Obtainium

If you use Obtainium, add this repository URL to track releases automatically:

  ```
https://github.com/Kaos599/Maglev
```

  ### Check the file is genuine (SHA-256 fingerprint)

Every official Maglev APK is signed with the same certificate. Its SHA-256 fingerprint is:

  ```
c8e15bd47fb39fb2248d8b501a677e61be564d52ba535e31a1608564e35df3c4
```

You can also compare the file hash against SHA256SUMS on the GitHub release page, or run apksigner verify --print-certs &lt;file.apk&gt;.
