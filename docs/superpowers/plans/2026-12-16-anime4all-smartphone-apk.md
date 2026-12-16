# Anime4All Smartphone APK Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `Anime4All-smartphone.apk` (`com.anime4all.app`, `v1.2.0` / `versionCode: 3`) from scratch in Capacitor with the exact Anime4All website GUI, logo, real-time AniList data, JioHotstar-style responsive layout, remote/fullscreen/auto-update support, deterministic v1+v2+v3 release signing, and full `mobile-agent-testers` emulator verification on `thakoralpesh3/anime4all`.

**Architecture:** Extract the full Anime4All website experience from `anime4all_raw.html` into a self-contained `android_app/www/` bundle (locally compiled Tailwind CSS + inline Lucide SVG registry + `logo.png` + direct AniList GraphQL client) paired with native `MainActivity.java` fullscreen/D-pad/accessibility bridges and a non-debug release Gradle build signed consistently across local and GitHub Actions environments.

**Tech Stack:** Capacitor (`@capacitor/core@9.1.0`, `@capacitor/android@9.1.0`, `@capacitor/cli@8.6.3`), Tailwind CSS v3 CLI, Vanilla ES6 JS, Android Gradle (`compileSdk 35`, `targetSdk 35`, `minSdk 24`), `apksigner` / `aapt2`, `reverse-engineer-everything`, `craft-anything`, `mobile-agent-testers` (`screen.py`, `crawl.py`), GitHub Actions + `gh`.

**Spec:** `/home/alpesh/anime4all/docs/superpowers/specs/2026-12-16-anime4all-smartphone-apk-design.md`

## Global Constraints

- App ID: `com.anime4all.app`, `versionName: "1.2.0"`, `versionCode: 3`.
- Android SDK levels: `minSdkVersion = 24`, `compileSdkVersion = 35`, `targetSdkVersion = 35`.
- Signing: `release` APK (`debuggable = false`) signed with **v1 + v2 + v3** schemes (`enableV1Signing = true`, `enableV2Signing = true`, `enableV3Signing = true`) via a single non-debug keystore (`CN=Anime4All, O=Anime4All, C=US`) outside git and via GitHub Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`). Never commit `.keystore` files or secrets to git.
- Exact Website Parity: `#030303` (`darkBg`), `#0b0b0f` (`panelBg`), `#1f1f29` (`borderLine`), `#8b5cf6` / `#7c3aed` (`brand-500` / `brand-600`), `logo.png`, `#app-preloader`, Home rails + Airing Calendar + Highest Rated, Search + Live Suggestions + Advanced Filters, Anime Details + 4 embed servers (`megaplay`, `aniembed`, `anixo`, `filmu`) + `SUB`/`DUB` + Theater + Focus + Trailers + Characters + Related/Recommendations + Tags, Multi-status Watchlist, Episode Notebook + Personal Logbook + JSON Backup/Restore.
- Zero runtime CDN dependency for UI CSS or Lucide icons (`www/tailwind.css` and `www/icons.js` bundled locally).
- Strip external `PHONE APK` / `TV APK` download banners from inside the installed mobile app.
- Keep `android_tv/` and `ios_app/` intact; update `version.json` with top-level `1.1.0` preserved and `platforms.smartphone` at `1.2.0`.

## Review Focus

1. **Offline/Slow Network on Startup or API Rate Limit (`429`):** `#app-preloader` must still dismiss within `3.5s`, and `fetchAPI` must handle network failure or `429` without leaving a blank screen or uncaught rejection (covered in Task 3).
2. **Deep Back-Stack Navigation & Modal Escape (`goBack()`):** `goBack()` in the original site compared `appHistoryStack[last] > 1` (string > number, always false); pressing Android Back from nested anime -> related anime -> home or with an open modal/fullscreen player must pop cleanly without prematurely closing the app (covered in Task 3 & Task 4).
3. **Android WebView JSON Backup Export (`exportData`):** `data:text/json` anchor downloads can silently fail in Capacitor WebView; `exportData` must gracefully use Blob/Share/Clipboard fallback with user feedback, and `importData` must reject malformed JSON without corrupting `localStorage` (covered in Task 3).
4. **UIAutomator / TalkBack Visibility & 48dp Touch Targets in `mobile-agent-testers`:** All clickable cards/buttons/nav tabs must have accessible semantics (`<button>`, `aria-label`, `tabindex="0"`) and `>= 48px` tap targets, and `WebView` must set `IMPORTANT_FOR_ACCESSIBILITY_YES` so `crawl.py` discovers screens instead of reporting `"The app did not open on a screen of its own"` (covered in Task 2, Task 3, Task 4 & Task 5).
5. **Foldable / Landscape / Notch Overflow & Fullscreen Exit:** Rotating to landscape or entering fullscreen video on a phone must not trap the user without an exit path or clip headers/bottom navigation behind system bars (covered in Task 2 & Task 4).

---

### Task 1: Keystore Provisioning, Native Signing & Android Theme Alignment

**Files:**
- Modify: `/home/alpesh/anime4all/android_app/android/variables.gradle`
- Modify: `/home/alpesh/anime4all/android_app/android/app/build.gradle`
- Modify: `/home/alpesh/anime4all/android_app/android/app/src/main/res/values/styles.xml`
- Modify: `/home/alpesh/anime4all/android_app/android/app/src/main/res/mipmap-*/ic_launcher*.png` and `drawable*/splash.png`
- Create (outside repo): `/home/alpesh/.web2apk/anime4all-release.keystore`
- Create (GitHub Secrets on `thakoralpesh3/anime4all`): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`

**Interfaces:**
- Consumes: `/home/alpesh/anime4all/logo.png`, `/home/alpesh/.local/jdk-21/bin/keytool`, `/home/alpesh/.local/android-sdk/build-tools/35.0.0/apksigner`, `aapt2`.
- Produces: Deterministic release signing config reading `KEYSTORE_PATH` / `KEYSTORE_PASSWORD` / `KEY_ALIAS` / `KEY_PASSWORD` from Gradle properties or env vars (`ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), generating signed `app-release.apk` with `v1=true, v2=true, v3=true`.

- [ ] **Step 1: Generate dedicated non-debug release keystore outside repo and set GitHub Secrets**

Generate `/home/alpesh/.web2apk/anime4all-release.keystore` (`CN=Anime4All, O=Anime4All, C=US`, RSA 2048, validity 10000 days, alias `anime4all`) with a strong password, and upload base64 + credentials to `thakoralpesh3/anime4all` using `gh secret set` (never print secrets to stdout or commit the keystore).

- [ ] **Step 2: Update `variables.gradle`, `app/build.gradle`, and `styles.xml`**

In `/home/alpesh/anime4all/android_app/android/variables.gradle`:
set `minSdkVersion = 24`, `compileSdkVersion = 35`, `targetSdkVersion = 35`.

In `/home/alpesh/anime4all/android_app/android/app/build.gradle`:
set `versionCode 3`, `versionName "1.2.0"`, add `signingConfigs { release { ... enableV1Signing true; enableV2Signing true; enableV3Signing true } }` wired to `System.getenv(...)` / `project.findProperty(...)`, and attach `signingConfig signingConfigs.release` + `debuggable false` to `buildTypes.release` when keystore properties are present.

In `/home/alpesh/anime4all/android_app/android/app/src/main/res/values/styles.xml`:
replace `#0f1014` / `#00d4ff` with `#030303` and `#8b5cf6`.

- [ ] **Step 3: Regenerate launcher icons and splash PNGs from `logo.png`**

Use Python + Pillow to regenerate `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png`, `ic_launcher_round.png`, and `drawable*/splash.png` centered on `#030303` from `/home/alpesh/anime4all/logo.png` (and remove `mipmap-anydpi-v26` if present).

- [ ] **Step 4: Build local release APK and verify signature + badging**

Run `./gradlew :app:assembleRelease --no-daemon` with the keystore env vars, then run:
`apksigner verify --verbose --print-certs android/app/build/outputs/apk/release/app-release.apk`
and
`aapt2 dump badging android/app/build/outputs/apk/release/app-release.apk`
Expected: `Verified using v1 scheme: true`, `v2: true`, `v3: true`, `CN=Anime4All`, `versionCode='3'`, `versionName='1.2.0'`, `targetSdkVersion:'35'`, and NO `application-debuggable` line.

- [ ] **Step 5: Commit native Gradle/theme/icon updates**

```bash
git add android_app/android/variables.gradle android_app/android/app/build.gradle android_app/android/app/src/main/res/
git commit -m "fix(android): configure deterministic v1/v2/v3 release signing, targetSdk 35, and Anime4All theme"
```

---

### Task 2: Local Tailwind CSS Pipeline, Responsive JioHotstar CSS & Offline Lucide SVG Registry

**Files:**
- Modify: `/home/alpesh/anime4all/android_app/package.json`
- Create: `/home/alpesh/anime4all/android_app/tailwind.config.js`
- Create: `/home/alpesh/anime4all/android_app/src/input.css`
- Create: `/home/alpesh/anime4all/android_app/www/tailwind.css` (built output)
- Modify: `/home/alpesh/anime4all/android_app/www/styles.css`
- Create: `/home/alpesh/anime4all/android_app/www/icons.js`
- Create: `/home/alpesh/anime4all/android_app/tests/verify_assets.mjs`

**Interfaces:**
- Produces:
  - `www/tailwind.css`: locally compiled Tailwind v3 utility classes scanning `www/index.html` and `www/app.js` with `brand` (`50`..`950`), `darkBg: '#030303'`, `panelBg: '#0b0b0f'`, `borderLine: '#1f1f29'`.
  - `www/styles.css`: custom CSS for `#app-preloader`, `.preloader-bar`, `.hero-mask`, `#focus-overlay`, `.bottom-nav` (`<768px` JioHotstar-style phone navigation with `env(safe-area-inset-bottom)`), responsive foldable/tablet rail adjustments, fullscreen stage fallback, D-pad `:focus-visible` / `.tv-focused` neon ring, and `min-height: 48px` interactive hit targets.
  - `window.lucide = { createIcons(root) }` in `www/icons.js` replacing `<i data-lucide="...">` with inline `<svg>` paths from a complete local icon map covering all icons used in `anime4all_raw.html` plus fullscreen/update/home/grid icons.

- [ ] **Step 1: Write asset verification test (`tests/verify_assets.mjs`)**

Write a Node test asserting:
1. `www/index.html` contains zero `<script src="https://...">` or `<link href="https://cdn.tailwindcss.com...">` tags.
2. Every `data-lucide="<name>"` occurrence in `www/index.html` and `www/app.js` exists in `ICONS` exported by `www/icons.js`.
3. `www/tailwind.css` contains `.bg-darkBg`, `.bg-brand-600`, `.grid-cols-5`, `.sm\:grid-cols-8`, `.md\:grid-cols-10`, `.lg\:grid-cols-12`.

- [ ] **Step 2: Run asset verification test to confirm failure before implementation**

Run: `/home/alpesh/.local/node/bin/node tests/verify_assets.mjs`
Expected: FAIL (`www/icons.js` / `www/tailwind.css` not found).

- [ ] **Step 3: Configure Tailwind v3 locally and create `www/styles.css` and `www/icons.js`**

- Add `tailwindcss` (`^3.4.17`) under `devDependencies` and `"build:css": "tailwindcss -i ./src/input.css -o ./www/tailwind.css --minify"` in `android_app/package.json`.
- Create `tailwind.config.js` scanning `./www/index.html` and `./www/app.js`.
- Write `www/styles.css` with exact Anime4All styles + responsive JioHotstar phone bottom bar, safe-area padding, landscape player sizing, and 48dp target rules.
- Write `www/icons.js` with clean inline SVG path definitions for all Lucide icons used in the app (`video`, `x`, `keyboard`, `menu`, `bookmark`, `book-open`, `search`, `sliders-horizontal`, `play-circle`, `skip-back`, `skip-forward`, `monitor`, `eye-off`, `list`, `chevron-down`, `users`, `layers`, `thumbs-up`, `external-link`, `youtube`, `arrow-left`, `share-2`, `clock`, `star`, `hash`, `heart`, `building-2`, `globe`, `save`, `download`, `upload`, `trash-2`, `trending-up`, `play`, `calendar`, `frown`, `chevron-left`, `chevron-right`, `alert-triangle`, `check-circle-2`, `alert-circle`, `info`, `maximize`, `minimize`, `refresh-cw`, `home`, `film`, `tv`, `sparkles`).

- [ ] **Step 4: Run `npm install` + `npm run build:css` (once Task 3 files exist too, or re-run after Task 3) and commit Task 2 setup**

Verify `www/tailwind.css` compiles cleanly and `tests/verify_assets.mjs` passes for `icons.js`. Commit changes.

---

### Task 3: Anime4All Exact Website App Shell, Features, Responsive UX & Bridges

**Files:**
- Modify: `/home/alpesh/anime4all/android_app/www/index.html`
- Modify: `/home/alpesh/anime4all/android_app/www/app.js`
- Delete: `/home/alpesh/anime4all/android_app/www/site-config.js` (replaced by native Anime4All `app.js` port)
- Create: `/home/alpesh/anime4all/android_app/tests/app.test.mjs`

**Interfaces:**
- Consumes: `window.lucide.createIcons` (`icons.js`), `logo.png`, `tailwind.css`, `styles.css`, `https://graphql.anilist.co`, `https://raw.githubusercontent.com/thakoralpesh3/anime4all/main/version.json`.
- Produces (exported for Node tests via `module.exports` guard when `typeof module !== 'undefined'` + bound on `window` in browser):
  - `fetchAPI(query, variables, retries)` (direct AniList GraphQL with LRU cache & 429 retry)
  - `goBack()` (fixed `appHistoryStack.length > 1` check + modal/fullscreen close)
  - `saveHistory(id, episode)` / `removeHistory(e, id)`
  - `toggleWatchlistWithStatus(animeId, status)`
  - `saveEpisodeNote(animeId, ep)` / `deleteJournalLog(animeId, ep)`
  - `exportData()` / `importDataFromString(jsonText)`
  - `compareVersions(a, b)` / `checkForUpdates(manual)` (reads `platforms.smartphone` then top-level `version`)
  - `togglePlayerFullscreen()` (calls `requestFullscreen` on `#video-player-container` with CSS fullscreen fallback)
  - `window.__capHandleBack()` and `window.__capMediaKey(keyCode)` for `MainActivity.java`

- [ ] **Step 1: Write unit & DOM behavior tests in `android_app/tests/app.test.mjs`**

Using Node's built-in `node:test` + `assert` (with minimal `window`/`document`/`localStorage`/`fetch` mocks):
1. `test_goBack_pops_stack`: pushing `['', 'category/Trending', 'anime/21']` and calling `goBack()` navigates to `'category/Trending'`, then `''` (testing the `appHistoryStack.length > 1` fix).
2. `test_compareVersions_and_platform_update`: `version.json` with top-level `"1.1.0"` and `platforms.smartphone.version = "1.3.0"` triggers update banner against installed `"1.2.0"`, while `platforms.smartphone.version = "1.2.0"` reports up to date.
3. `test_history_watchlist_notes_roundtrip`: `saveHistory`, `toggleWatchlistWithStatus`, `saveEpisodeNote`, `exportData` payload structure, and `importDataFromString` rejection on invalid JSON without wiping existing state.
4. `test_fetchAPI_handles_429_and_offline`: retries on `429`, caches `data`, returns `null` cleanly on network error without throwing.
5. `test_accessibility_and_no_apk_banners`: `www/index.html` has no `PHONE APK` / `TV APK` download links, includes `bottom-nav` buttons with `aria-label` and `role="button"`, and includes `update-banner`.

- [ ] **Step 2: Run `node --test tests/app.test.mjs` to verify failure**

Run: `/home/alpesh/.local/node/bin/node --test tests/app.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Author `www/index.html` and `www/app.js` from `anime4all_raw.html`**

Implement the exact Anime4All UI & full feature set in `www/index.html` and `www/app.js`:
- Exact `#app-preloader` with `logo.png` + SVG fallback + energy beam + 3.5s fail-safe dismissal.
- Responsive header (brand logo + `PREMIUM` pill, desktop nav pills, live search bar with `/` shortcut, clear button, advanced filters popover, update check icon button, shortcuts guide trigger) + JioHotstar-style fixed `<768px` smartphone bottom bar (`Home`, `Search`, `Series`, `Watchlist`, `Notebook`) + mobile menu drawer (no APK download clutter).
- Dismissible `#update-banner` wired to `checkForUpdates()`.
- Complete Home, Category/Search/Pagination, Anime Details + 4-server Player (`megaplay`, `aniembed`, `anixo`, `filmu`) + `SUB`/`DUB` + Fullscreen + Theater + Focus + Episode Range + Characters + Related + Recommendations + Tags + Trailers, Watchlist (All/Watching/Planning/Completed), and Notebook/Journal + WebView-safe Backup/Restore.
- Accessible interactive controls (`<button>`, `aria-label`, `tabindex="0"`, `>= 48px` tap targets) and D-pad spatial navigation (`ArrowUp/Down/Left/Right`, `Enter`, `Escape`, `/`, `F`, `T`) + `window.__capHandleBack` + `window.__capMediaKey`.

- [ ] **Step 4: Rebuild `www/tailwind.css` and run all Node verification tests**

Run:
`/home/alpesh/.local/node/bin/npm run build:css`
`/home/alpesh/.local/node/bin/node tests/verify_assets.mjs`
`/home/alpesh/.local/node/bin/node --test tests/app.test.mjs`
Expected: ALL PASS.

- [ ] **Step 5: Commit web layer**

```bash
git add android_app/package.json android_app/tailwind.config.js android_app/src/ android_app/www/ android_app/tests/
git commit -m "feat(app): port full Anime4All website UI and features with responsive phone layout and offline assets"
```

---

### Task 4: Native `MainActivity.java` Bridges, `cap sync`, Local APK Build & REE/Craft Checks

**Files:**
- Modify: `/home/alpesh/anime4all/android_app/android/app/src/main/java/com/anime4all/app/MainActivity.java`
- Modify: `/home/alpesh/anime4all/android_app/capacitor.config.json` (verify `androidScheme: "https"`, `allowMixedContent: true`)
- Output artifact (local check): `/home/alpesh/anime4all/android_app/android/app/build/outputs/apk/release/app-release.apk`

**Interfaces:**
- Consumes: `www/` bundle from Task 3, `window.__capHandleBack()`, `window.__capMediaKey(code)`, signing config from Task 1.
- Produces: Synced Android project and verified local release APK inspected by `reverse-engineer-everything` and `craft-anything` bridges + `apksigner` / `aapt2`.

- [ ] **Step 1: Update `MainActivity.java`**

- Keep `BridgeWebChromeClient` fullscreen `onShowCustomView` / `onHideCustomView` with `SCREEN_ORIENTATION_SENSOR_LANDSCAPE` and `SYSTEM_UI_FLAG_IMMERSIVE_STICKY`.
- Add `wv.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);` and `WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);`.
- Keep `KEYCODE_BACK` calling `window.__capHandleBack()` and `KEYCODE_MEDIA_*` calling `window.__capMediaKey(code)`.

- [ ] **Step 2: Run `npx cap sync android` and `./gradlew :app:assembleRelease --no-daemon`**

Verify build succeeds with exit code `0`, `apksigner verify --verbose` shows `v1=true, v2=true, v3=true`, and `aapt2 dump badging` confirms `com.anime4all.app` `versionCode='3'` `versionName='1.2.0'` `targetSdkVersion:'35'` (no `application-debuggable`).

- [ ] **Step 3: Run `reverse-engineer-everything` & `craft-anything` static checks on built APK and `www/`**

Invoke `/home/alpesh/web-to-apk-agent/web2apk/reverse_engineer_everything_bridge.py` (`analyze_artifact`) and `craft_anything_bridge.py` (`craft_android_blueprint`) on the rebuilt `www/` and `app-release.apk`, verifying zero missing permissions or critical findings.

- [ ] **Step 4: Commit `MainActivity.java` and `capacitor.config.json`**

```bash
git add android_app/android/app/src/main/java/com/anime4all/app/MainActivity.java android_app/capacitor.config.json
git commit -m "fix(native): enable WebView accessibility for QA agents and refine fullscreen/back handling"
```

---

### Task 5: GitHub Actions CI, `mobile-agent-testers` QA Loop, Fix & Final GitHub Release

**Files:**
- Modify: `/home/alpesh/anime4all/.github/workflows/build_and_test_android.yml`
- Modify: `/home/alpesh/anime4all/version.json`
- Modify: `/home/alpesh/anime4all/Anime4All-smartphone.apk`
- Modify: `/home/alpesh/anime4all/README.md`
- Modify: `/home/alpesh/anime4all/index.html`

**Interfaces:**
- Consumes: GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`) from Task 1, `pierridotite/mobile-agent-testers` (`screen.py`, `crawl.py`), `gh` CLI.
- Produces: Passing CI `Build & Test Android APKs` workflow run, inspected `android-test-reports` artifacts, any issue fixes committed and re-tested until clean, and final `Anime4All-smartphone.apk` + `version.json` (`1.2.0`) committed and pushed to `thakoralpesh3/anime4all`.

- [ ] **Step 1: Update `.github/workflows/build_and_test_android.yml`**

- Build Smartphone APK with `:app:assembleRelease` using decoded `ANDROID_KEYSTORE_BASE64` + password secrets, verify `apksigner verify --verbose` (`v1+v2+v3`), and upload `Anime4All-smartphone.apk` artifact (keeping Android TV build working too).
- In `test-mobile-agent-testers` job on API 33 emulator:
  - Test `Anime4All-smartphone.apk` with `adb install -r -g` (verifying clean installation), launch `com.anime4all.app`, capture `screen.py` portrait & landscape screenshots, run `mobile-agent-testers/scripts/android/crawl.py` (`--taps 30 --minutes 5`), plus an ADB scripted flow exercising Search, Filters, Details/Server switch, Fullscreen toggle, Watchlist, Notebook, and Back navigation, and dump `logcat -d -s AndroidRuntime:E capacitor:E WebViewChromium:E`.

- [ ] **Step 2: Push and run GitHub Actions QA**

Push branch commits to `origin main`, wait for `Build & Test Android APKs` workflow completion via `gh run watch`, and download `android-apks` + `android-test-reports` via `gh run download`.

- [ ] **Step 3: Inspect `mobile-agent-testers` screenshots, `01.xml`, `findings.json`, and `logcat_errors.txt` — fix any issues and re-run**

Read all captured screenshots (`read_file`), `crawl/findings.json`, `crawl/report.md`, and `logcat_errors.txt`. If any crash, unrendered screen, layout overlap, 0-tap crawl issue, or console error occurs, fix the root cause in `android_app/`, re-test locally + push, and re-run CI until `mobile-agent-testers` reports clean screens and zero errors.

- [ ] **Step 4: Publish verified `Anime4All-smartphone.apk`, `version.json`, `README.md`, and `index.html`**

- Copy the CI-verified `Anime4All-smartphone.apk` to `/home/alpesh/anime4all/Anime4All-smartphone.apk`.
- Verify `apksigner verify --verbose` (`v1=true, v2=true, v3=true`) and `aapt2 dump badging` on the committed APK.
- Update `version.json` (preserving top-level `1.1.0` for TV/iOS and adding `"platforms": { "smartphone": { "version": "1.2.0", "versionCode": 3, "download": "https://github.com/thakoralpesh3/anime4all/raw/main/Anime4All-smartphone.apk" } }`), plus update smartphone version/size badges in `README.md` and `index.html`.
- Commit and push to `thakoralpesh3/anime4all` `main` (and verify live `git ls-remote` / `gh run list` green).
