---
title: "Android permissions Maglev uses"
description: "Every Android permission Maglev declares, the exact feature that needs it, how to turn it off later, and the sensitive permissions Maglev never asks for."
sidebar:
  order: 4
---

Maglev asks only for permissions a downloader needs. Most are normal permissions, which Android grants at install without a prompt. You see a prompt only for notifications (Android 13 and newer), storage (Android 10 and older), and the battery exemption when you tap **Allow** during first launch.

## What Maglev declares

| Permission | Why Maglev uses it |
| --- | --- |
| `INTERNET` | Downloads files and torrents, opens video pages, and checks for new versions. |
| `ACCESS_NETWORK_STATE` | Reads whether you are online and whether the connection is Wi-Fi or mobile data, so Wi-Fi only and other network rules can apply. |
| `CHANGE_NETWORK_STATE` | Lets Boost request a mobile data connection while a download also uses Wi-Fi, so both run together. |
| `ACCESS_WIFI_STATE` | Reads whether you are on Wi-Fi, for Wi-Fi only, and holds the Wi-Fi lock while downloading. It does not read the name of your network. |
| `WAKE_LOCK` | Keeps the processor and Wi-Fi awake while a download runs, so it is not cut off when the screen turns off. |
| `FOREGROUND_SERVICE` | Runs downloads in a foreground service with a notification, so Android does not stop them when you leave the app. |
| `FOREGROUND_SERVICE_DATA_SYNC` | Declares the service type for moving data in the background. |
| `FOREGROUND_SERVICE_SPECIAL_USE` | Declares the service type for peer-to-peer transfer on Android 14 and newer, which has no six-hour limit. |
| `POST_NOTIFICATIONS` | Shows download progress, finished notices and the service notification. On Android 13 and newer, Android asks before Maglev can post them. |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Opens the battery settings screen from first launch, so you can let Maglev keep running. Android shows its own confirmation. |
| `WRITE_EXTERNAL_STORAGE` | Saves finished files into Download/Maglev on Android 10 and older. It is limited to those versions, so newer Android does not ask for it. |

The engine module also declares two normal permissions: `RECEIVE_BOOT_COMPLETED`, to restart unfinished downloads after a reboot or an app update, and `POST_PROMOTED_NOTIFICATIONS`, so the download notification can appear as a Live Update on Android 16 and newer.

## Updater permissions

The in-app updater adds these permissions to the manifest. A build made for a store drops the updater and these permissions, because the store installs updates itself.

| Permission | Why the updater uses it |
| --- | --- |
| `REQUEST_INSTALL_PACKAGES` | Hands a downloaded Maglev APK to Android's installer. |
| `UPDATE_PACKAGES_WITHOUT_USER_ACTION` | Lets an update from the same installer skip the confirmation screen on Android 12 and newer. |
| `ENFORCE_UPDATE_OWNERSHIP` | Lets the updater claim ownership of the update on Android 14 and newer, so Android accepts it. |

## What Maglev does not ask for

Maglev never asks for location. It also does not ask for contacts, camera, microphone, phone, SMS or overlay permissions. The overlay (`SYSTEM_ALERT_WINDOW`), biometric (`USE_BIOMETRIC`) and fingerprint (`USE_FINGERPRINT`) permissions are explicitly blocked, so they stay out of the app even if a library asks for them. Maglev uses none of them.
