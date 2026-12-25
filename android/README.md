# Heimdal Android APK v1.0.0

Standalone Android wrapper for Heimdal that loads directly from the live GitHub Pages deployment:
`https://trippleaisysytems.github.io/HEIMDAL/`

Because the web app loads online from GitHub Pages, every UI/feature deployment to `main` automatically appears inside the installed APK without rebuilding it.

## Included Native Perks
- **3 Home-Screen Widgets**
  - **Focus Lock (4×2):** Active project, lock status, streak, task ratio, trophy points, and one-tap **Start Focus / + Capture / AI** actions.
  - **Quick Actions (4×1):** Instant launcher row for Home, Capture, AI Hub, and Tasks.
  - **Priority Tasks (4×3):** Shows your top 5 synced priority tasks; tap any row to toggle completion inside Heimdal, or `+` to capture.
- **Native Deep Links & App Links:** `heimdal://capture`, `heimdal://focus`, `heimdal://tasks`, `heimdal://ai`, `heimdal://toggle-task?id=...`, plus verified `https://trippleaisysytems.github.io/HEIMDAL/` App Links.
- **Android Share Target:** Share text or URLs from any Android app directly into Heimdal's Quick Capture modal.
- **App Icon Long-Press Shortcuts:** Quick Capture, AI Hub, Focus Lock, and Tasks.
- **Native Alarms & Notifications:** High-priority focus alarm notifications via `HeimdalAlarmReceiver` + `AlarmManager`.
- **OAuth-Safe Custom Tabs:** External links and Google OAuth flows open in Chrome Custom Tabs.
- **Offline Fallback & Pull-to-Refresh:** Built-in cosmic dark offline page (`assets/offline.html`), microphone permission support restricted to `trippleaisysytems.github.io`, file chooser, DownloadManager integration, and hardware back-button history.

## Building the APK

### Option 1: GitHub Actions (Recommended)
1. Push this repository to GitHub (`trippleaisysytems/HEIMDAL`).
2. Go to **Actions → Build Heimdal Android APK → Run workflow** (or push a tag like `v1.0.0` to also create a GitHub Release).
3. Download **`Heimdal-v1.0.0-apk`** from the workflow run artifacts (or from the Releases page on tag pushes) and install it on your Android device (Android 8.0 / API 26+).

### Option 2: Optional Release Signing (GitHub Secrets)
Without secrets, the workflow automatically builds a signed debug APK (`Heimdal-v1.0.0.apk`) ready for sideloading. For a production release-signed APK, add these repository secrets:
- `ANDROID_KEYSTORE_BASE64`: Base64-encoded `.jks` keystore file
- `ANDROID_KEYSTORE_PASSWORD`: Keystore password
- `ANDROID_KEY_ALIAS`: Signing key alias
- `ANDROID_KEY_PASSWORD`: Signing key password

Then update `public/.well-known/assetlinks.json` with your signing certificate's SHA-256 fingerprint so Android App Links verify automatically:
```bash
keytool -list -v -keystore release.keystore -alias YOUR_ALIAS | grep SHA256
```

### Option 3: Android Studio
1. Open the `android/` folder in Android Studio.
2. Sync Gradle and choose **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
