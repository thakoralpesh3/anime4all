# Anime4All Smartphone APK Rebuild Design

Date: 2026-12-16
Target Repo: `thakoralpesh3/anime4all` (`/home/alpesh/anime4all`)
App ID / Version: `com.anime4all.app`, `versionCode: 3`, `versionName: "1.2.0"`

## 1. Intent & Why

Rebuild the `Anime4All` smartphone Android APK (`Anime4All-smartphone.apk`) from scratch using Capacitor so it faithfully preserves the real Anime4All website GUI, branding, logo, and full feature set while fixing two blocking defects in the current `v1.1.0` release:

1. **Installation failure (`"Something went wrong, app not installed"`):** The current `Anime4All-smartphone.apk` is an `assembleDebug` (`debuggable=true`) build signed only with APK Signature Scheme v2 (`v1=false`, `v3=false`) using an ephemeral CI debug certificate (`853c80a0...`) and `targetSdkVersion = 36`. Real smartphones and OEM installers reject it due to missing v1 JAR signing, debuggable/ephemeral certificate blocks, or key mismatch against prior `com.anime4all.app` installs.
2. **UI & feature mismatch with the website:** The current `android_app/www/` uses a generic JioHotstar `template-www` shell with only 4 rails, 2 tabs, and 3 servers instead of the actual Anime4All website UI and features. Additionally, `mobile-agent-testers` (`crawl.py`) previously recorded `0` screens and `0` taps (`"The app did not open on a screen of its own"`) because the WebView exposed only a single opaque `NAF="true"` node.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Exact Anime4All Website GUI & Feature Parity:** Recreate `anime4all_raw.html` (`#030303` background, `#0b0b0f` panels, `#8b5cf6`/`#7c3aed` violet brand accents, Anime4All `logo.png` + SVG emblem, animated preloader bar, Home hero + Continue Watching + Hot & Trending + Airing Episodes + Completed Masterpieces + Highest Rated + Airing Calendar, Search with live suggestions & Advanced Filters for genre/season/year/format, Anime Details + 4 embed servers `megaplay`/`aniembed`/`anixo`/`filmu` + SUB/DUB + episode range selector `1-100+` + Theater/Focus Lights-Out modes + YouTube trailer modal + Characters/VAs + Related/Recommendations + Tags, multi-status Watchlist `watching`/`planning`/`completed`, Episode Notebook & Personal Logbook timeline with JSON backup/restore, Keyboard/Remote shortcuts modal, and toast notifications).
- **JioHotstar-Style Responsive Adaptation:** Adapt the website layout cleanly across compact phones (portrait/landscape), foldables, and tablets (bottom quick-navigation bar on phones, sticky top/side navigation on wider viewports, safe-area inset handling, landscape fullscreen video container, no horizontal overflow).
- **Real-Time Website Data & Offline-Resilient Assets:** Query `https://graphql.anilist.co` directly (removing the dead `?action=proxy` first-hop that fails inside Capacitor's `https://localhost` origin) and bundle Tailwind CSS + Lucide SVG icons + `logo.png` locally so startup never hangs on external CDNs.
- **Native Capabilities:**
  - Startup preloader + Capacitor splash matching `#030303` / `#8b5cf6`.
  - Hardware-backed Fullscreen player (`WebChromeClient.onShowCustomView` / `onHideCustomView`) with landscape lock, immersive sticky system UI, and Back-key exit.
  - D-Pad / TV-remote & hardware media-key navigation (`KEYCODE_BACK`, `KEYCODE_DPAD_*`, `KEYCODE_MEDIA_*`, plus `/` search, `F` focus, `T` theater, `ArrowLeft`/`ArrowRight` episode skip).
  - Auto-update checker fetching `https://raw.githubusercontent.com/thakoralpesh3/anime4all/main/version.json` on startup (and manually from Settings/Header) and prompting when a newer version is published.
- **Reliable Smartphone Installation:** Release APK (`debuggable=false`), `minSdkVersion = 24`, `targetSdkVersion = 35`, `versionCode = 3`, `zipalign`ed and signed with **v1 + v2 + v3** schemes using a dedicated non-debug release keystore (`CN=Anime4All, O=Anime4All, C=US`, stored locally outside git at `~/.web2apk/anime4all-release.keystore` and provisioned in GitHub Actions secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD` via `gh secret set` — *Builder call* so local and CI builds share one clean non-debug certificate).
- **Tooling & QA Loop:** Inspect source/APK via `reverse-engineer-everything` and `craft-anything` (Python bridge + local Android SDK tools, since Go/Cargo are absent locally), run `mobile-agent-testers` on Android Emulator via GitHub Actions, fix every reported functional/layout/accessibility issue, rebuild, re-test until clean, and publish `Anime4All-smartphone.apk` and updated `version.json` to `thakoralpesh3/anime4all`.
- **Backward-Compatible `version.json` Schema (*Builder call*):** Keep top-level `"version": "1.1.0"` and `"versionCode": 2` unchanged so existing `android_tv` (`1.1.0`) and `ios_app` (`1.1.0`) apps do not show false update prompts, and add `"platforms": { "smartphone": { "version": "1.2.0", "versionCode": 3, "download": "https://github.com/thakoralpesh3/anime4all/raw/main/Anime4All-smartphone.apk" } }`. The new smartphone `app.js` checks `platforms[plat].version` first (falling back to top-level `version`).

### Non-Goals
- Rebuilding `Anime4All-android-tv.apk` or `Anime4All-ios.ipa` (keep existing `android_tv/` and `ios_app/` intact unless shared workflow changes require keeping their jobs green).
- Hosting or proxying video streams on our own backend (streams use the website's 4 embed providers).
- Adding user accounts or cloud sync beyond the website's `localStorage` Watchlist, History, and Notebook JSON export/import.

### Anti-Goals
- Shipping an unstyled/blank screen if `cdn.tailwindcss.com` or `unpkg.com/lucide` fails to load.
- Leaving `PHONE APK` / `TV APK` website download banners cluttering the installed mobile app header/footer.
- Committing any private `.keystore` or signing passwords into the git repository.

## 3. Constraints & Decisions

- **Source of Truth:** Live `http://anime4all.gt.tc/` currently times out / returns an empty HTTP reply (`curl` error 52), so `/home/alpesh/.gemini/antigravity/brain/b6937388-0db5-48a3-9fc4-412e73840197/scratch/raw/anime4all_raw.html` (2,268 lines) + `/home/alpesh/.gemini/antigravity/brain/b6937388-0db5-48a3-9fc4-412e73840197/scratch/raw/anime4all_tw.css` + `/home/alpesh/anime4all/logo.png` serve as the canonical website snapshot.
- **Capacitor Stack:** `@capacitor/core@9.1.0`, `@capacitor/android@9.1.0`, `@capacitor/cli@8.6.3` in `/home/alpesh/anime4all/android_app`, built with Node `v22.12.0` (`/home/alpesh/.local/node/bin`), JDK 21 (`/home/alpesh/.local/jdk-21`), and Android SDK build-tools `35.0.0` (`/home/alpesh/.local/android-sdk`).
- **Known Website Bugs to Fix During Port:**
  1. `goBack()` in `anime4all_raw.html` checks `appHistoryStack[appHistoryStack.length - 1] > 1` (string comparison against `1`) instead of `appHistoryStack.length > 1`.
  2. `exportData()` uses a `data:text/json` anchor download that silently fails in Android WebView; add Blob/Web Share/Clipboard fallback with clear user toast feedback.
  3. `#app-preloader` and `#mobile-menu` / modal overlays must guarantee dismissal and never block `uiautomator` interaction after load.
  4. `styles.xml` currently uses `#0f1014` / `#00d4ff`; update to Anime4All `#030303` / `#8b5cf6` and regenerate launcher icons (`ic_launcher.png`, `ic_launcher_round.png`) and `splash.png` from `/home/alpesh/anime4all/logo.png`.

## 4. Approaches Considered

1. **Approach A (Chosen) — Clean-room Capacitor APK from Anime4All website source + persistent v1+v2+v3 release signing**
   - Reconstructs `android_app/www/` directly from `anime4all_raw.html` with local CSS/SVG bundling, JioHotstar-style responsive phone/tablet/foldable navigation, full D-Pad/fullscreen/auto-update bridges, and deterministic v1+v2+v3 release signing.
   - *Tradeoffs:* Slightly larger APK (~4–5 MB) from bundled styles/icons; requires uninstalling any prior `com.anime4all.app` signed with the old ephemeral debug key once on the user's phone, after which all future updates upgrade in place.
2. **Approach B — Extend `template-www` with missing features**
   - *Rejected:* Alters the Anime4All website GUI and duplicates UI logic.
3. **Approach C — Native Kotlin navigation shell + WebView content**
   - *Rejected:* Splits routing/state (Watchlist, Notebook, Back stack) across Java and JS and adds unnecessary complexity.

## 5. Architecture & Key Changes

### Web Layer (`/home/alpesh/anime4all/android_app/www/`)
- `index.html`, `styles.css`, `app.js`, `logo.png`:
  - Exact Anime4All `#030303` / `#0b0b0f` / `#8b5cf6` dark palette with locally bundled Tailwind utilities (`anime4all_tw.css` + responsive/safe-area overrides) and inline Lucide SVG icon registry (zero CDN dependency for UI rendering).
  - **Responsive JioHotstar-style Navigation:** Sticky top bar (`Search`, `Filters`, `Shortcuts`, `Update` badge) + desktop/tablet pill tabs (`Home`, `Movies`, `Series`, `Popular`, `Watchlist`, `Notebook`) + fixed thumb-friendly bottom navigation bar on `< 768px` smartphones (`Home`, `Search`, `Browse`, `Watchlist`, `Notebook`) with `>= 48dp` touch targets (`min-h-[48px] min-w-[48px]`), accessible `<button>` / `aria-label` / `role` attributes so `mobile-agent-testers` (`uiautomator`) and TalkBack detect interactive controls cleanly.
  - **Real-Time Data Engine:** Direct `https://graphql.anilist.co` GraphQL POST with in-memory LRU cache (`100` entries), retry/backoff on `429`, hover/focus prefetch, and graceful offline/network-error retry UI.
  - **Player & Controls:** Responsive 16:9 player container (`megaplay`, `aniembed`, `anixo`, `filmu`), `SUB`/`DUB` switcher, explicit **Fullscreen** toggle button (calling `requestFullscreen()` -> native `onShowCustomView` landscape lock + CSS fallback), **Theater Mode**, **Focus / Lights-Out Mode**, Episode Range selector (`1-100`, `101-200`, etc.), watched episode markers, and inline **Episode Notebook** editor.
  - **Startup Preloader & Auto-Update:** `#app-preloader` with `logo.png`, energy-beam loader, and fail-safe dismissal once initial home render completes (or `3.5s` max); background fetch of `version.json` comparing against installed `1.2.0` (`versionCode 3`) to display a non-intrusive dismissible update banner + manual check trigger.

### Native Android Layer (`/home/alpesh/anime4all/android_app/android/`)
- `variables.gradle`: Set `minSdkVersion = 24`, `compileSdkVersion = 35`, `targetSdkVersion = 35`.
- `app/build.gradle`: Bump `versionCode = 3`, `versionName = "1.2.0"`. Configure release `signingConfig` reading `KEYSTORE_PATH`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD` from environment/Gradle properties with `enableV1Signing = true`, `enableV2Signing = true`, `enableV3Signing = true` (and `debuggable false` on `release`).
- `MainActivity.java`:
  - Keep fullscreen `BridgeWebChromeClient` (`onShowCustomView`/`onHideCustomView`) with landscape orientation + sticky immersive flags.
  - Enable `WebView.setWebContentsDebuggingEnabled(false)` in release (or conditional on `BuildConfig.DEBUG`) and ensure `wv.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES)` so `uiautomator` / `mobile-agent-testers` traverses the WebView DOM controls reliably.
  - Wire `dispatchKeyEvent` for `KEYCODE_BACK` (`window.__capHandleBack()`), D-Pad spatial navigation (`KEYCODE_DPAD_*`, `KEYCODE_DPAD_CENTER` / `KEYCODE_ENTER`), and hardware media keys (`window.__capMediaKey`).
- `res/values/styles.xml` & `res/mipmap-*`: Update colors to `#030303` / `#8b5cf6` and generate crisp launcher icons + `splash.png` from `/home/alpesh/anime4all/logo.png`.

### CI, Verification & Mobile Agent Testing (`.github/workflows/build_and_test_android.yml`)
- Provision the persistent non-debug release keystore (`~/.web2apk/anime4all-release.keystore`) into GitHub Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`) via `gh secret set` so CI builds `:app:assembleRelease` signed identically to local builds, verified with `apksigner verify --verbose` (`v1=true`, `v2=true`, `v3=true`) and `aapt2 dump badging`. Note: `Anime4All-universal.apk` uses a different package (`tc.gt.anime4all`), and any prior ephemeral `com.anime4all.app` debug build must be uninstalled once before installing `v1.2.0`; future `v1.2.0+` updates will upgrade in place.
- Run `mobile-agent-testers` (`screen.py`, `crawl.py`, plus end-to-end UIAutomator/ADB checks for Home load, Search/Filter, Details/Player fullscreen & server switch, Watchlist, Notebook, and Back navigation) on the Android API 33 emulator.
- Inspect every screenshot, `01.xml` hierarchy, `findings.json`, and `logcat_errors.txt`; fix any defects, re-run CI until 0 critical/major issues remain, then upload the verified `Anime4All-smartphone.apk` and updated `version.json` / `README.md` / `index.html` to `thakoralpesh3/anime4all`.

## 6. Left to the Builder

- Exact Tailwind utility subset extraction from `anime4all_tw.css` plus custom CSS rules for bottom nav, landscape player, and focus ring styling.
- Exact `ANDROID_KEYSTORE_BASE64` / local keystore wiring details (never committed to git) and GitHub Actions workflow artifact/report inspection commands.
- Specific test tap/swipe/keyevent sequences beyond `crawl.py` to exercise Search, Filters, Watchlist, Notebook, and Fullscreen player inside `mobile-agent-testers`.
