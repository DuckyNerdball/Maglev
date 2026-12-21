---
title: "The downloader didn't start"
description: "Fix the error The downloader didn't start in Maglev on Android, with step-by-step checks for low storage, bad updates, permissions, and official APKs."
sidebar:
  order: 4
---

Maglev shows **The downloader didn't start** when its built-in downloader cannot load or start. Maglev never shows fake download progress when this happens.

## What to try

1. Tap **Start the downloader** (or **Retry**) on the screen.
2. If the error mentions storage or permissions, tap **Pick folder again** and choose `Download/Maglev` or another writable folder.
3. Restart your phone and open Maglev again.
4. Reinstall the latest APK that matches your phone from [GitHub Releases](https://github.com/Kaos599/Maglev/releases/latest) (`arm64-v8a` for most phones, `armeabi-v7a` for older 32-bit phones, or `universal`).

If it still fails, tap **Copy details** if shown and follow [Report a bug](/maglev/docs/troubleshooting/report-a-bug).
