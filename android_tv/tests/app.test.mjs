import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');

function createStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

function makeMockElement(id = '') {
  const classes = new Set();
  return {
    id,
    innerHTML: '',
    innerText: '',
    textContent: '',
    value: '',
    src: '',
    href: '',
    style: {},
    children: [],
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) {
          classes.add(c);
        } else {
          classes.delete(c);
        }
      },
      contains: (c) => classes.has(c),
    },
    addEventListener: () => {},
    appendChild: () => {},
    remove: () => {},
    focus: () => {},
    blur: () => {},
    click: () => {},
    select: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
    contains: () => false,
    setAttribute: function (k, v) { this[k] = v; },
    getAttribute: function (k) { return this[k] || null; },
    scrollIntoView: () => {},
  };
}

function setupEnv(fetchImpl) {
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeMockElement(id));
    return elements.get(id);
  };
  const storage = createStorage();
  const doc = {
    body: makeMockElement('body'),
    documentElement: makeMockElement('html'),
    fullscreenElement: null,
    exitFullscreen: async () => {},
    getElementById: getEl,
    createElement: () => makeMockElement('tmp'),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    execCommand: () => true,
  };
  const win = {
    location: { hash: '', origin: 'https://localhost', reload: () => {} },
    history: { back: () => {} },
    scrollTo: () => {},
    addEventListener: () => {},
    lucide: { createIcons: () => {} },
  };
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.localStorage = storage;
  globalThis.fetch = fetchImpl || (async () => ({ ok: true, status: 200, json: async () => ({ data: {} }) }));
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 6) Mobile' },
    configurable: true,
  });

  delete require.cache[path.join(root, 'www/app.js')];
  const app = require(path.join(root, 'www/app.js'));
  return { app, win, doc, storage, getEl };
}

test('goBack pops appHistoryStack cleanly across nested routes', () => {
  const { app, win } = setupEnv();
  // Disable location.hash mutation interference by testing in-memory stack directly
  app.state.view = 'home';
  win.navigateTo('category/Trending');
  win.navigateTo('anime/21');
  assert.equal(app.appHistoryStack.length, 3);
  win.location.hash = '';
  win.goBack();
  assert.equal(app.appHistoryStack.at(-1), 'category/Trending');
  win.location.hash = '';
  win.goBack();
  assert.equal(app.appHistoryStack.at(-1), '');
});

test('compareVersions and checkForUpdates reads platforms.android-tv first', async () => {
  const manifest = {
    version: '1.1.0',
    versionCode: 2,
    platforms: {
      'android-tv': {
        version: '2.1.0',
        versionCode: 8,
        download: 'https://github.com/thakoralpesh3/anime4all/raw/main/Anime4All-android-tv.apk',
      },
    },
  };
  const { app, getEl } = setupEnv(async () => ({
    ok: true,
    status: 200,
    json: async () => manifest,
  }));
  assert.equal(app.compareVersions('2.0.0', '1.2.3'), 1);
  assert.equal(app.compareVersions('2.0.0', '2.0.0'), 0);
  await app.checkForUpdates(true);
  const banner = getEl('update-banner');
  assert.equal(banner.classList.contains('hidden'), false);
  assert.match(getEl('update-banner-text').textContent, /2\.1\.0/);
  const expectedDirectUrl = 'https://raw.githubusercontent.com/thakoralpesh3/anime4all/main/Anime4All-android-tv.apk';
  assert.equal(getEl('update-download-link').getAttribute('data-url'), expectedDirectUrl);
  assert.equal(getEl('modal-update-download').classList.contains('hidden'), false);

  let openedUrl = '';
  globalThis.window.AndroidUpdater = { openUpdateUrl: (u) => { openedUrl = u; } };
  globalThis.window.downloadAppUpdate();
  assert.equal(openedUrl, expectedDirectUrl);
});

test('checkForUpdates falls back to GitHub releases API and reports offline errors', async () => {
  const { app, getEl } = setupEnv(async (url) => {
    if (String(url).includes('version.json')) return { ok: false, status: 500 };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'v2.2.0',
        assets: [
          { name: 'Anime4All-smartphone.apk', browser_download_url: 'https://example.com/phone.apk' },
          { name: 'Anime4All-android-tv.apk', browser_download_url: 'https://github.com/thakoralpesh3/anime4all/releases/download/v2.2.0/Anime4All-android-tv.apk' },
        ],
      }),
    };
  });
  await app.checkForUpdates(true);
  assert.equal(getEl('update-banner').classList.contains('hidden'), false);
  assert.match(getEl('update-download-link').getAttribute('data-url'), /Anime4All-android-tv\.apk$/);

  const offlineEnv = setupEnv(async () => { throw new Error('network down'); });
  await offlineEnv.app.checkForUpdates(true);
  assert.equal(offlineEnv.getEl('modal-update-status').textContent, 'Unable to check GitHub');
});

test('history, watchlist, notebook, and JSON backup import validation', () => {
  const { app, storage, getEl } = setupEnv();
  app.state.currentAnime = {
    id: 101,
    title: { english: 'Test Anime', romaji: 'Test Anime' },
    coverImage: { medium: 'https://example.com/a.jpg', large: 'https://example.com/a.jpg' },
    format: 'TV',
    averageScore: 88,
    episodes: 12,
  };
  app.saveHistory(101, 3);
  assert.deepEqual(app.state.history[101], [3]);
  assert.equal(app.state.historyOrder[0], 101);

  globalThis.window.toggleWatchlistWithStatus(101, 'watching');
  assert.equal(app.state.watchlist[101].status, 'watching');

  getEl('episode-note-input').value = 'Great episode';
  globalThis.window.saveEpisodeNote(101, 3);
  assert.equal(app.state.notes[101][3].note, 'Great episode');

  // Invalid JSON must not overwrite valid state
  const ok = app.importDataFromString('{bad json');
  assert.equal(ok, false);
  assert.equal(app.state.watchlist[101].status, 'watching');
  assert.ok(storage.getItem('anime4all_notes'));
});

test('fetchAPI handles 429 retry, caching, and offline null return', async () => {
  let calls = 0;
  const { app } = setupEnv(async () => {
    calls += 1;
    if (calls === 1) {
      return {
        ok: false,
        status: 429,
        headers: { get: () => '0' },
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: { ok: true } }),
    };
  });
  const res1 = await app.fetchAPI('query { Viewer { id } }', {}, 3);
  assert.deepEqual(res1, { ok: true });
  assert.equal(calls, 2);

  // Cached hit should not call fetch again
  const res2 = await app.fetchAPI('query { Viewer { id } }', {}, 3);
  assert.deepEqual(res2, { ok: true });
  assert.equal(calls, 2);

  // Offline error returns null gracefully
  globalThis.fetch = async () => { throw new Error('offline'); };
  const res3 = await app.fetchAPI('query { offline }', {}, 1);
  assert.equal(res3, null);
});

test('index.html exposes accessible mobile navigation without APK download clutter', () => {
  const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
  assert.ok(!html.includes('Anime4All-v1.0.0-smartphone.apk'), 'APK must not embed external APK download links');
  assert.ok(!html.includes('OPENWORLD4All'), 'APK must not embed external cross-site banners');
  assert.ok(html.includes('id="bottom-nav"'), 'Must include responsive smartphone bottom-nav');
  assert.ok(html.includes('id="update-banner"'), 'Must include auto-update banner');
  assert.ok(html.includes('id="app-preloader"'), 'Must include startup preloader');
  assert.ok(html.includes('aria-label="Home"'), 'Bottom nav buttons must expose aria-label');
});

test('togglePlayerFullscreen and __syncFullscreenUi keep state and DOM synchronized', async () => {
  const { app, win, getEl } = setupEnv();
  const container = getEl('video-player-container');
  const fsBtn = getEl('player-fs-btn');
  await win.togglePlayerFullscreen();
  assert.equal(app.state.player.fullscreen, true);
  assert.equal(container.classList.contains('is-fullscreen'), true);
  assert.equal(fsBtn.getAttribute('aria-label'), 'Exit Fullscreen');

  win.__syncFullscreenUi(false);
  assert.equal(app.state.player.fullscreen, false);
  assert.equal(container.classList.contains('is-fullscreen'), false);
  assert.equal(fsBtn.getAttribute('aria-label'), 'Enter Fullscreen');
});

test('18+ age gate requires checkbox before continuing and persists acceptance', () => {
  const { app, win, storage, getEl } = setupEnv();
  assert.equal(app.isAgeVerified(), false);
  const gate = getEl('age-gate');
  const cb = getEl('age-gate-checkbox');
  const btn = getEl('age-gate-continue');
  gate.classList.remove('hidden');

  // Cannot proceed unchecked and Back exits app
  cb.checked = false;
  win.confirmAgeGate();
  assert.equal(app.isAgeVerified(), false);
  assert.equal(win.__capHandleBack(), 'EXIT');

  // Checking enables Continue; confirming persists anime4all_age_verified
  win.onAgeGateToggle(true);
  assert.equal(btn.disabled, false);
  cb.checked = true;
  win.confirmAgeGate();
  assert.equal(app.isAgeVerified(), true);
  assert.equal(storage.getItem('anime4all_age_verified'), 'true');
  assert.equal(gate.classList.contains('hidden'), true);
});

test('reloadPage clears API cache and invokes native reload when available', () => {
  const { app, win } = setupEnv();
  app.apiCache.set('k1', { cached: true });
  assert.equal(app.apiCache.size, 1);
  win.reloadPage();
  assert.equal(app.apiCache.size, 0);

  let nativeReloaded = false;
  app.apiCache.set('k2', { cached: true });
  win.AndroidUpdater = { reloadPage: () => { nativeReloaded = true; } };
  win.reloadPage();
  assert.equal(app.apiCache.size, 0);
  assert.equal(nativeReloaded, true);
});
