(function (global) {
  const APP_VERSION = '2.0.0';
  const APP_VERSION_CODE = 7;
  const PLATFORM_KEY = 'android-tv';
  const DEFAULT_APK_NAME = 'Anime4All-android-tv.apk';
  const AGE_GATE_KEY = 'anime4all_age_verified';
  const GITHUB_REPO = 'thakoralpesh3/anime4all';
  const ANILIST_API_URL = 'https://graphql.anilist.co';

  const safeStorage = {
    getItem(key) {
      try {
        return localStorage.getItem(key);
      } catch (e) {
        return null;
      }
    },
    setItem(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch (e) {}
    },
  };

  function safeParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const apiCache = new Map();
  function setApiCache(key, val) {
    if (apiCache.size > 100) {
      const firstKey = apiCache.keys().next().value;
      apiCache.delete(firstKey);
    }
    apiCache.set(key, val);
  }

  const state = {
    view: 'home',
    history: safeParse(safeStorage.getItem('anime4all_history'), {}),
    historyOrder: safeParse(safeStorage.getItem('anime4all_history_order'), []),
    historyTimestamps: safeParse(safeStorage.getItem('anime4all_history_timestamps'), {}),
    watchlist:
      safeParse(safeStorage.getItem('anime4all_watchlist_extended'), null) ||
      safeParse(safeStorage.getItem('anime4all_watchlist'), {}),
    notes: safeParse(safeStorage.getItem('anime4all_notes'), {}),
    currentAnime: null,
    player: { episode: 1, lang: 'sub', rangeStart: 1, server: 'megaplay', theater: false, focus: false, fullscreen: false },
    search: { page: 1, hasNextPage: false, variables: {}, isEpisodes: false },
    watchlistFilter: 'all',
    updateStatus: `Running v${APP_VERSION}`,
    updateUrl: `https://raw.githubusercontent.com/${GITHUB_REPO}/main/${DEFAULT_APK_NAME}`,
  };

  if ((!state.historyOrder || state.historyOrder.length === 0) && Object.keys(state.history).length > 0) {
    state.historyOrder = Object.keys(state.history).map(Number);
  }

  const currentY = new Date().getFullYear();
  const yearElem = document.getElementById('year');
  if (yearElem) yearElem.innerText = String(currentY);

  const yearSelect = document.getElementById('filter-year');
  if (yearSelect && yearSelect.children && yearSelect.children.length <= 1) {
    for (let i = 0; i < 30; i++) {
      const opt = document.createElement('option');
      opt.value = String(currentY - i);
      opt.innerText = String(currentY - i);
      yearSelect.appendChild(opt);
    }
  }

  let isInitialPreloaderDismissed = false;
  function hideInitialLoader() {
    if (isInitialPreloaderDismissed) return;
    isInitialPreloaderDismissed = true;
    const loader = document.getElementById('app-preloader');
    if (loader) {
      loader.classList.add('opacity-0', 'pointer-events-none');
      setTimeout(() => {
        try {
          loader.remove();
        } catch (e) {}
      }, 450);
    }
  }
  const preloaderTimer = setTimeout(hideInitialLoader, 3500);
  if (preloaderTimer && typeof preloaderTimer.unref === 'function') preloaderTimer.unref();

  function compareVersions(a, b) {
    const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  function toDirectDownloadUrl(url) {
    const raw = String(url || '');
    const prefix = `https://github.com/${GITHUB_REPO}/raw/`;
    return raw.startsWith(prefix) ? `https://raw.githubusercontent.com/${GITHUB_REPO}/${raw.slice(prefix.length)}` : raw;
  }

  async function fetchManifestUpdate() {
    const res = await fetch(`https://raw.githubusercontent.com/${GITHUB_REPO}/main/version.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const plat = (data.platforms && data.platforms[PLATFORM_KEY]) || {};
    const version = plat.version || data.version || '';
    const versionCode = Number(plat.versionCode || data.versionCode || 0);
    const download = toDirectDownloadUrl(
      plat.download ||
      (data.downloads && data.downloads[PLATFORM_KEY]) ||
      data.releaseUrl ||
      `https://raw.githubusercontent.com/${GITHUB_REPO}/main/${DEFAULT_APK_NAME}`
    );
    if (!version) throw new Error('Missing version');
    return { version, versionCode, download };
  }

  async function fetchGithubReleaseUpdate() {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rel = await res.json();
    const version = String(rel.tag_name || rel.name || '').replace(/^v/i, '').trim();
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const apk =
      assets.find((a) => /android-tv.*\.apk$/i.test(a.name || '')) ||
      assets.find((a) => /tv.*\.apk$/i.test(a.name || '')) ||
      assets.find((a) => /\.apk$/i.test(a.name || ''));
    const download = (apk && apk.browser_download_url) || rel.html_url || `https://github.com/${GITHUB_REPO}/releases/latest`;
    if (!version) throw new Error('Missing release version');
    return { version, versionCode: 0, download };
  }

  async function checkForUpdates(manual = false) {
    const modalStatus = document.getElementById('modal-update-status');
    const modalDlBtn = document.getElementById('modal-update-download');
    if (manual && modalStatus) modalStatus.textContent = 'Checking GitHub...';
    try {
      let info = null;
      let isNewer = false;
      try {
        info = await fetchManifestUpdate();
        isNewer = compareVersions(info.version, APP_VERSION) > 0 || info.versionCode > APP_VERSION_CODE;
      } catch (manifestErr) {
        info = await fetchGithubReleaseUpdate();
        isNewer = compareVersions(info.version, APP_VERSION) > 0;
      }
      if (!isNewer && manual) {
        try {
          const rel = await fetchGithubReleaseUpdate();
          if (compareVersions(rel.version, APP_VERSION) > 0) {
            info = rel;
            isNewer = true;
          }
        } catch (relErr) {}
      }

      if (isNewer && info) {
        state.updateUrl = info.download;
        state.updateStatus = `Update available: v${info.version} (current v${APP_VERSION})`;
        const banner = document.getElementById('update-banner');
        const txt = document.getElementById('update-banner-text');
        const link = document.getElementById('update-download-link');
        const dot = document.getElementById('update-dot');
        if (txt) txt.textContent = `Anime4All v${info.version} is available (installed v${APP_VERSION})`;
        if (link) {
          link.dataset = link.dataset || {};
          link.dataset.url = info.download;
          link.setAttribute('data-url', info.download);
        }
        if (banner) banner.classList.remove('hidden');
        if (dot) dot.classList.remove('hidden');
        if (modalDlBtn) modalDlBtn.classList.remove('hidden');
        if (manual) showToast(`Update available: v${info.version}`, 'info');
      } else {
        state.updateStatus = `Up to date (v${APP_VERSION})`;
        if (modalDlBtn) modalDlBtn.classList.add('hidden');
        if (manual) showToast(`You are on the latest version (v${APP_VERSION})`, 'success');
      }
    } catch (err) {
      state.updateStatus = 'Unable to check GitHub';
      if (manual) showToast('Could not check GitHub updates right now.', 'info');
    }
    if (modalStatus) modalStatus.textContent = state.updateStatus;
  }

  function downloadAppUpdate(e) {
    if (e && e.preventDefault) e.preventDefault();
    const url = toDirectDownloadUrl(state.updateUrl || `https://raw.githubusercontent.com/${GITHUB_REPO}/main/${DEFAULT_APK_NAME}`);
    if (global.AndroidUpdater && typeof global.AndroidUpdater.openUpdateUrl === 'function') {
      global.AndroidUpdater.openUpdateUrl(url);
      return false;
    }
    if (typeof global.open === 'function') global.open(url, '_blank', 'noopener,noreferrer');
    return false;
  }

  global.reloadPage = () => {
    apiCache.clear();
    if (global.AndroidUpdater && typeof global.AndroidUpdater.reloadPage === 'function') {
      global.AndroidUpdater.reloadPage();
      return;
    }
    showToast('Refreshing page...', 'info');
    const route = appHistoryStack.at(-1) || '';
    handleRoute(route);
  };

  global.dismissUpdateBanner = () => {
    document.getElementById('update-banner')?.classList.add('hidden');
  };
  global.checkForUpdates = checkForUpdates;
  global.downloadAppUpdate = downloadAppUpdate;

  function showConfirmModal(title, text, onConfirm) {
    const prevModal = document.getElementById('custom-confirm-modal');
    if (prevModal) prevModal.remove();
    const modal = document.createElement('div');
    modal.id = 'custom-confirm-modal';
    modal.className = 'fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm fade-in';
    modal.innerHTML = `
      <div class="bg-panelBg border border-borderLine rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
        <div class="flex items-start gap-4">
          <div class="p-3 bg-red-500/10 text-red-400 border border-red-500/20 rounded-xl flex-shrink-0">
            <i data-lucide="alert-triangle" class="w-6 h-6"></i>
          </div>
          <div>
            <h3 class="text-lg font-bold text-white">${escapeHtml(title)}</h3>
            <p class="text-sm text-zinc-400 mt-1 leading-relaxed">${escapeHtml(text)}</p>
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-2">
          <button type="button" onclick="document.getElementById('custom-confirm-modal').remove()" class="px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white bg-zinc-900 border border-zinc-800 rounded-xl transition-colors">Cancel</button>
          <button type="button" id="modal-confirm-btn" class="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-500 rounded-xl transition-all shadow-lg shadow-red-600/20 active:scale-95">Confirm</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    if (global.lucide) global.lucide.createIcons(modal);
    document.getElementById('modal-confirm-btn').addEventListener('click', () => {
      onConfirm();
      modal.remove();
    });
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'fade-in flex items-center gap-3 px-4 py-3 rounded-xl border shadow-2xl text-sm font-medium transition-all duration-300 bg-zinc-950 border-zinc-800 text-zinc-100 relative pointer-events-auto';
    let icon = '<i data-lucide="info" class="w-5 h-5 text-brand-400"></i>';
    if (type === 'success') {
      toast.classList.add('border-emerald-500/30');
      icon = '<i data-lucide="check-circle-2" class="w-5 h-5 text-emerald-400"></i>';
    } else if (type === 'error') {
      toast.classList.add('border-rose-500/30');
      icon = '<i data-lucide="alert-circle" class="w-5 h-5 text-rose-400"></i>';
    } else {
      toast.classList.add('border-brand-500/30');
    }
    toast.innerHTML = `${icon}<div class="flex-1 pr-2 text-zinc-200">${escapeHtml(message)}</div><button type="button" aria-label="Dismiss Notification" onclick="this.parentElement.remove()" class="text-zinc-500 hover:text-zinc-200 transition-colors flex items-center justify-center"><i data-lucide="x" class="w-4 h-4"></i></button>`;
    container.appendChild(toast);
    if (global.lucide) global.lucide.createIcons(toast);
    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-x-4');
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  global.copyShareLink = async (text) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast('Shareable catalog link copied!', 'success');
        return;
      }
    } catch (e) {}
    const input = document.createElement('textarea');
    input.value = text;
    input.style.position = 'fixed';
    document.body.appendChild(input);
    input.select();
    try {
      document.execCommand('copy');
      showToast('Shareable catalog link copied!', 'success');
    } catch (err) {
      showToast('Failed to copy catalog link.', 'error');
    }
    input.remove();
  };

  global.openTrailerModal = (youtubeId, title) => {
    if (!youtubeId) {
      showToast('Trailer not found for this title.', 'info');
      return;
    }
    document.getElementById('trailer-modal-title').innerText = `Trailer - ${title}`;
    document.getElementById('trailer-iframe').src = `https://www.youtube.com/embed/${youtubeId}?autoplay=1`;
    document.getElementById('trailer-modal').classList.remove('hidden');
  };

  function closeTrailerModal() {
    const modal = document.getElementById('trailer-modal');
    if (modal) modal.classList.add('hidden');
    const iframe = document.getElementById('trailer-iframe');
    if (iframe) iframe.src = '';
  }
  global.closeTrailerModal = closeTrailerModal;

  function toggleShortcutsModal(show) {
    const modal = document.getElementById('shortcuts-modal');
    if (!modal) return;
    if (show) {
      const verEl = document.getElementById('modal-app-version');
      const stEl = document.getElementById('modal-update-status');
      if (verEl) verEl.textContent = `v${APP_VERSION} (build ${APP_VERSION_CODE})`;
      if (stEl) stEl.textContent = state.updateStatus;
      modal.classList.remove('hidden');
    } else {
      modal.classList.add('hidden');
    }
  }
  global.toggleShortcutsModal = toggleShortcutsModal;

  function toggleTheaterMode() {
    state.player.theater = !state.player.theater;
    const container = document.getElementById('video-player-container');
    const playerGrid = document.getElementById('player-layout-grid');
    if (state.player.theater) {
      container?.classList.remove('max-w-5xl');
      container?.classList.add('max-w-full', 'w-full');
      playerGrid?.classList.remove('lg:w-3/4');
      playerGrid?.classList.add('lg:w-full');
    } else {
      container?.classList.add('max-w-5xl');
      container?.classList.remove('max-w-full', 'w-full');
      playerGrid?.classList.add('lg:w-3/4');
      playerGrid?.classList.remove('lg:w-full');
    }
    showToast(state.player.theater ? 'Theater mode activated' : 'Theater mode deactivated', 'info');
  }
  global.toggleTheaterMode = toggleTheaterMode;

  function toggleFocusMode(forceState = null) {
    state.player.focus = forceState !== null ? forceState : !state.player.focus;
    document.body.classList.toggle('focus-mode', state.player.focus);
  }
  global.toggleFocusMode = toggleFocusMode;

  function syncFullscreenUi(active) {
    state.player.fullscreen = !!active;
    const container = document.getElementById('video-player-container');
    if (container) container.classList.toggle('is-fullscreen', state.player.fullscreen);
    const fsBtn = document.getElementById('player-fs-btn');
    if (fsBtn) {
      fsBtn.setAttribute('aria-label', state.player.fullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen');
      fsBtn.innerHTML = state.player.fullscreen
        ? '<i data-lucide="minimize" class="w-4 h-4"></i>'
        : '<i data-lucide="maximize" class="w-4 h-4"></i>';
      if (global.lucide) global.lucide.createIcons(fsBtn);
    }
  }
  global.__syncFullscreenUi = syncFullscreenUi;

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('fullscreenchange', () => {
      syncFullscreenUi(!!document.fullscreenElement);
    });
  }

  global.togglePlayerFullscreen = async (forceExit = false) => {
    const container = document.getElementById('video-player-container');
    if (!container) return;
    const currentlyFs = !!document.fullscreenElement || state.player.fullscreen;
    if (forceExit || currentlyFs) {
      syncFullscreenUi(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        try { await document.exitFullscreen(); } catch (e) {}
      }
    } else {
      syncFullscreenUi(true);
      if (container.requestFullscreen) {
        try { await container.requestFullscreen(); } catch (e) {}
      }
    }
  };

  global.toggleWatchlistWithStatus = (animeId, status) => {
    const anime = state.currentAnime;
    if (!anime) return;
    if (status === 'remove' || status === 'none') {
      delete state.watchlist[animeId];
      showToast('Removed from Watchlist', 'info');
    } else {
      state.watchlist[animeId] = {
        id: anime.id,
        title: anime.title,
        coverImage: anime.coverImage,
        format: anime.format,
        averageScore: anime.averageScore,
        episodes: anime.episodes,
        status,
        updatedAt: Date.now(),
      };
      showToast(`Saved as "${status.toUpperCase()}"`, 'success');
    }
    safeStorage.setItem('anime4all_watchlist_extended', JSON.stringify(state.watchlist));
    renderDetailsDOM();
  };

  global.saveEpisodeNote = (animeId, ep) => {
    const input = document.getElementById('episode-note-input');
    const val = (input ? input.value : '').trim();
    if (!state.notes[animeId]) state.notes[animeId] = {};
    state.notes[animeId][ep] = {
      note: val,
      updatedAt: Date.now(),
      animeTitle: state.currentAnime?.title?.english || state.currentAnime?.title?.romaji || 'Anime',
      coverImage: state.currentAnime?.coverImage?.medium || '',
    };
    safeStorage.setItem('anime4all_notes', JSON.stringify(state.notes));
    showToast(`Logged Episode ${ep} review to local journal!`, 'success');
  };

  const QUERIES = {
    HOME: `query ($now: Int, $nextDays: Int) {
      trending: Page(page: 1, perPage: 12) { media(sort: TRENDING_DESC, type: ANIME, isAdult: false) { id title { romaji english } coverImage { extraLarge large } bannerImage description averageScore episodes format status } }
      latest: Page(page: 1, perPage: 12) { airingSchedules(airingAt_lesser: $now, sort: TIME_DESC) { episode media { id title { romaji english } coverImage { large } averageScore episodes format isAdult } } }
      completed: Page(page: 1, perPage: 12) { media(sort: END_DATE_DESC, status: FINISHED, type: ANIME, isAdult: false, format: TV) { id title { romaji english } coverImage { large } averageScore episodes format } }
      top: Page(page: 1, perPage: 10) { media(sort: SCORE_DESC, type: ANIME, isAdult: false, format: TV) { id title { romaji english } coverImage { medium } averageScore } }
      schedule: Page(page: 1, perPage: 20) { airingSchedules(airingAt_greater: $now, airingAt_lesser: $nextDays, sort: TIME) { id episode airingAt media { id title { romaji english } isAdult } } }
    }`,
    CONTINUE: `query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids, type: ANIME) { id title { romaji english } coverImage { large } averageScore episodes format } } }`,
    SEARCH: `query ($search: String, $page: Int, $genre: String, $season: MediaSeason, $seasonYear: Int, $format: MediaFormat, $sort: [MediaSort], $status: MediaStatus) { Page(page: $page, perPage: 20) { pageInfo { total lastPage currentPage hasNextPage } media(search: $search, genre: $genre, season: $season, seasonYear: $seasonYear, format: $format, sort: $sort, status: $status, type: ANIME, isAdult: false) { id title { romaji english } coverImage { large } averageScore episodes format } } }`,
    EPISODES: `query ($page: Int, $now: Int) { Page(page: $page, perPage: 50) { pageInfo { total lastPage currentPage hasNextPage } airingSchedules(airingAt_lesser: $now, sort: TIME_DESC) { episode media { id title { romaji english } coverImage { large } averageScore episodes format isAdult } } } }`,
    DETAILS: `query ($id: Int) { Media(id: $id) {
      id title { romaji english native } coverImage { extraLarge large medium } bannerImage description averageScore meanScore popularity favourites trending episodes duration status genres format season seasonYear source
      startDate { year month day } endDate { year month day }
      nextAiringEpisode { episode timeUntilAiring }
      studios(isMain: true) { nodes { name } }
      trailer { id site }
      externalLinks { url site }
      tags { name rank isMediaSpoiler }
      characters(sort: ROLE, perPage: 12) { edges { role node { name { full } image { medium } } voiceActors(language: JAPANESE) { name { full } image { medium } } } }
      relations { edges { relationType(version: 2) node { id title { romaji english } format status averageScore coverImage { large } } } }
      recommendations(perPage: 10, sort: RATING_DESC) { nodes { mediaRecommendation { id title { romaji english } format status averageScore episodes coverImage { large } } } }
    } }`,
  };

  async function fetchAPI(query, variables = {}, retries = 3) {
    const cacheKey = JSON.stringify({ query, variables });
    if (apiCache.has(cacheKey)) return apiCache.get(cacheKey);
    const payload = JSON.stringify({ query, variables });

    for (let i = 0; i < retries; i++) {
      let timer = null;
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        if (ctrl) timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(ANILIST_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: payload,
          signal: ctrl ? ctrl.signal : undefined,
        });
        if (timer) clearTimeout(timer);
        if (res.status === 429) {
          const delay = Number(res.headers?.get('Retry-After') || 1) * 1000;
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.errors) return null;
        if (json.data) setApiCache(cacheKey, json.data);
        return json.data;
      } catch (err) {
        if (timer) clearTimeout(timer);
        if (i === retries - 1) return null;
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, i)));
      }
    }
    return null;
  }

  global.prefetchAnime = (id) => {
    if (id) fetchAPI(QUERIES.DETAILS, { id });
  };

  function saveHistory(id, episode) {
    id = parseInt(id, 10);
    episode = parseInt(episode, 10);
    if (!state.history[id]) state.history[id] = [];
    state.history[id] = state.history[id].filter((ep) => ep !== episode);
    state.history[id].push(episode);
    state.historyOrder = [id, ...(state.historyOrder || []).filter((x) => x !== id)];
    state.historyTimestamps[id] = Date.now();
    safeStorage.setItem('anime4all_history', JSON.stringify(state.history));
    safeStorage.setItem('anime4all_history_order', JSON.stringify(state.historyOrder));
    safeStorage.setItem('anime4all_history_timestamps', JSON.stringify(state.historyTimestamps));
  }

  function removeHistory(e, id) {
    if (e && e.stopPropagation) e.stopPropagation();
    id = parseInt(id, 10);
    delete state.history[id];
    delete state.historyTimestamps[id];
    state.historyOrder = (state.historyOrder || []).filter((x) => x !== id);
    safeStorage.setItem('anime4all_history', JSON.stringify(state.history));
    safeStorage.setItem('anime4all_history_order', JSON.stringify(state.historyOrder));
    safeStorage.setItem('anime4all_history_timestamps', JSON.stringify(state.historyTimestamps));
    showToast('History item deleted', 'info');
    if (state.view === 'home') initHomeData();
  }

  function formatTimeUntil(seconds) {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
  }

  function showLoading() {
    const content = document.getElementById('app-content');
    if (!content) return;
    content.innerHTML = `<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">${Array(10)
      .fill('<div class="bg-panelBg rounded-xl aspect-[2/3] animate-pulse border border-zinc-900"></div>')
      .join('')}</div>`;
  }

  function createCard(anime, overlay = null, isHistory = false) {
    if (!anime) return '';
    const title = escapeHtml(anime.title?.english || anime.title?.romaji || 'Untitled Show');
    const img = anime.coverImage?.large || anime.coverImage?.extraLarge || 'logo.png';
    const score = anime.averageScore ? `${anime.averageScore}%` : 'N/A';
    const progress =
      isHistory && state.history[anime.id] ? `Ep ${state.history[anime.id][state.history[anime.id].length - 1]} Watched` : null;

    return `
      <div role="button" tabindex="0" aria-label="${title}"
           class="group relative rounded-xl overflow-hidden cursor-pointer bg-panelBg border border-zinc-900 card-glow transition-all duration-300 w-full aspect-[2/3] shadow-md hover:-translate-y-1 active:scale-[0.98]"
           onmouseenter="prefetchAnime(${anime.id})"
           onclick="navigateTo('anime/${anime.id}')"
           onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();navigateTo('anime/${anime.id}');}">
        <img src="${img}" alt="${title}" decoding="async" class="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" loading="lazy" onerror="this.onerror=null;this.src='logo.png';" />
        <div class="absolute top-0 right-0 ${overlay ? 'bg-brand-600' : 'bg-black/80 backdrop-blur-md border-l border-b border-zinc-800'} text-white text-[10px] px-2.5 py-1 rounded-bl-xl font-bold z-10">
          ${overlay || `<span class="opacity-75">EPS</span> ${anime.episodes || '?'}`}
        </div>
        ${
          isHistory
            ? `<button type="button" aria-label="Remove ${title} from history" onclick="removeHistory(event, ${anime.id})" class="absolute top-2 left-2 z-20 bg-black/80 text-zinc-300 hover:text-red-500 hover:bg-black p-2 rounded-full backdrop-blur-sm border border-white/10 transition-colors flex items-center justify-center">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
              <div class="absolute bottom-0 h-1.5 bg-brand-500 w-full z-20"></div>`
            : ''
        }
        <div class="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent opacity-95 flex flex-col justify-end p-3 sm:p-4">
          <h3 class="text-white font-bold text-xs sm:text-sm line-clamp-2 mb-1.5 leading-tight group-hover:text-brand-400 transition-colors">${title}</h3>
          ${
            progress
              ? `<div class="text-xs text-brand-400 font-semibold flex items-center gap-1"><i data-lucide="play-circle" class="w-3.5 h-3.5"></i> ${progress}</div>`
              : `<div class="flex items-center gap-2 text-[11px] text-zinc-300 font-semibold">
                  <span class="bg-white/10 px-1.5 py-0.5 rounded text-white">${anime.format || 'TV'}</span>
                  <span class="flex items-center gap-0.5 text-yellow-500"><i data-lucide="star" class="w-3 h-3 fill-current"></i> ${score}</span>
                </div>`
          }
        </div>
      </div>`;
  }

  const appHistoryStack = [''];

  function navigateTo(route) {
    try {
      global.location.hash = route;
    } catch (e) {}
    if (appHistoryStack[appHistoryStack.length - 1] !== route) {
      appHistoryStack.push(route);
    }
    handleRoute(route);
  }
  global.navigateTo = navigateTo;

  function goBack() {
    if (appHistoryStack.length > 1) {
      appHistoryStack.pop();
      const prevRoute = appHistoryStack[appHistoryStack.length - 1];
      try {
        global.location.hash = prevRoute;
      } catch (e) {}
      handleRoute(prevRoute);
      return true;
    }
    return false;
  }
  global.goBack = goBack;

  if (global.addEventListener) {
    global.addEventListener('hashchange', () => {
      try {
        const route = global.location.hash.slice(1);
        if (appHistoryStack[appHistoryStack.length - 1] !== route) {
          appHistoryStack.push(route);
          handleRoute(route);
        }
      } catch (e) {}
    });
  }

  global.getSafeShareUrl = (path) => `https://anime4all.gt.tc/#${path}`;

  function getStreamUrl(animeId) {
    const { server, episode, lang } = state.player;
    if (server === 'aniembed') return `https://aniembed.se/e/${animeId}/${episode}?lang=${lang}&autoplay=1&t=0`;
    if (server === 'anixo') return `https://anixo.buzz/embed/ani/${animeId}/${episode}?track=${lang}`;
    if (server === 'filmu') return `https://embed.filmu.in/anime/${animeId}/1/${episode}`;
    return `https://megaplay.buzz/stream/ani/${animeId}/${episode}/${lang}`;
  }

  async function loadDetailsData(id) {
    state.view = 'details';
    state.player = {
      episode: 1,
      lang: state.player.lang || 'sub',
      rangeStart: 1,
      server: state.player.server || 'megaplay',
      theater: state.player.theater,
      focus: false,
      fullscreen: false,
    };

    if (state.history[id] && state.history[id].length > 0) {
      state.player.episode = state.history[id][state.history[id].length - 1];
      if (state.player.episode > 100) {
        state.player.rangeStart = Math.floor((state.player.episode - 1) / 100) * 100 + 1;
      }
      saveHistory(id, state.player.episode);
    } else {
      saveHistory(id, 1);
    }

    const cacheKey = JSON.stringify({ query: QUERIES.DETAILS, variables: { id } });
    if (!apiCache.has(cacheKey)) {
      document.getElementById('app-content').innerHTML = '<div class="flex h-96 items-center justify-center"><div class="loader"></div></div>';
    }

    const data = await fetchAPI(QUERIES.DETAILS, { id });
    if (state.view !== 'details') return;

    if (!data || !data.Media) {
      document.getElementById('app-content').innerHTML = `
        <div class="flex flex-col items-center justify-center h-96 text-center px-4">
          <i data-lucide="alert-triangle" class="w-16 h-16 text-red-500 mb-4"></i>
          <h2 class="text-2xl font-bold text-white mb-2">Failed to load anime details.</h2>
          <p class="text-zinc-400 mb-6 max-w-md text-sm">Check your internet connection and retry.</p>
          <button type="button" onclick="navigateTo('anime/${id}')" class="px-6 py-3 bg-brand-600 hover:bg-brand-500 text-white rounded-xl font-bold">Retry Connection</button>
        </div>`;
      if (global.lucide) global.lucide.createIcons();
      hideInitialLoader();
      return;
    }

    state.currentAnime = data.Media;
    renderDetailsDOM();
  }

  function updatePartialEpisodeDOM() {
    const anime = state.currentAnime;
    if (!anime) return false;
    const playerFrame = document.getElementById('player-frame');
    if (!playerFrame) return false;
    playerFrame.src = getStreamUrl(anime.id);

    const title = anime.title?.english || anime.title?.romaji || 'Anime';
    const titleHeader = document.querySelector('#video-player-container .line-clamp-1');
    if (titleHeader) titleHeader.innerText = `${title} - Episode ${state.player.episode}`;

    document.querySelectorAll('#episode-grid button').forEach((btn) => {
      const epNum = parseInt(btn.innerText, 10);
      const isCur = epNum === state.player.episode;
      const isWatched = state.history[anime.id]?.includes(epNum);
      btn.className = `h-12 rounded-lg text-xs font-semibold transition-all border active:scale-95 ${
        isCur
          ? 'bg-brand-600 text-white border-brand-500 shadow-lg font-bold'
          : isWatched
            ? 'bg-zinc-800 text-green-400 border-zinc-700'
            : 'bg-zinc-900/55 text-zinc-400 border-zinc-800'
      }`;
    });

    const epNote = state.notes[anime.id]?.[state.player.episode]?.note || '';
    const noteInput = document.getElementById('episode-note-input');
    if (noteInput) noteInput.value = epNote;
    return true;
  }

  function renderDetailsDOM() {
    const anime = state.currentAnime;
    if (!anime) return;
    const rawTitle = anime.title?.english || anime.title?.romaji || 'Anime Details';
    const title = escapeHtml(rawTitle);
    const desc = anime.description || 'No synopsis available.';
    const episodeCount = anime.nextAiringEpisode ? anime.nextAiringEpisode.episode - 1 : anime.episodes || Infinity;
    const streamUrl = getStreamUrl(anime.id);
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formatDate = (d) => (!d || !d.year ? '?' : `${d.day ? d.day + ' ' : ''}${d.month ? monthNames[d.month - 1] + ' ' : ''}${d.year}`);

    let episodeHTML = '';
    if (episodeCount > 0) {
      const end = episodeCount === Infinity ? state.player.rangeStart + 99 : Math.min(state.player.rangeStart + 99, episodeCount);
      for (let i = state.player.rangeStart; i <= end; i++) {
        const isCur = i === state.player.episode;
        const isWatched = state.history[anime.id]?.includes(i);
        const cls = isCur
          ? 'bg-brand-600 text-white border-brand-500 shadow-lg font-bold'
          : isWatched
            ? 'bg-zinc-800 text-green-400 border-zinc-700'
            : 'bg-zinc-900/55 text-zinc-400 border-zinc-800 hover:bg-zinc-800 hover:text-white';
        episodeHTML += `<button type="button" onclick="changeEpisode(${i})" aria-label="Episode ${i}" class="h-12 rounded-lg text-xs font-semibold transition-all border active:scale-95 ${cls}">${i}</button>`;
      }
    } else {
      episodeHTML = '<div class="col-span-full text-zinc-500 text-center py-4 italic bg-zinc-900/50 rounded-lg border border-zinc-800">No episodes released yet.</div>';
    }

    let dropdownHTML = '';
    if (episodeCount > 100 && episodeCount !== Infinity) {
      let opts = '';
      for (let i = 0; i < episodeCount; i += 100) {
        const s = i + 1;
        const e = Math.min(i + 100, episodeCount);
        opts += `<option value="${s}" ${s === state.player.rangeStart ? 'selected' : ''}>${s} - ${e}</option>`;
      }
      dropdownHTML = `<select aria-label="Episode Range" onchange="changeRange(this.value)" class="bg-zinc-800 text-white text-xs px-4 py-2 rounded-lg border border-zinc-700 outline-none focus:border-brand-500 font-medium">${opts}</select>`;
    } else if (episodeCount === Infinity) {
      dropdownHTML = `<select aria-label="Episode Range" onchange="changeRange(this.value)" class="bg-zinc-800 text-white text-xs px-4 py-2 rounded-lg border border-zinc-700 outline-none focus:border-brand-500 font-medium"><option value="1">1 - 100</option><option value="101">101 - 200</option><option value="201">201 - 300</option></select>`;
    }

    const charEdges = anime.characters?.edges || [];
    const charsHTML = charEdges.length
      ? `<div class="bg-zinc-900/30 rounded-2xl p-5 sm:p-6 border border-zinc-800/80 mt-6">
          <h3 class="text-lg font-bold text-white mb-4 flex items-center gap-2"><i data-lucide="users" class="text-pink-500 w-5 h-5"></i> Characters &amp; Voice Cast</h3>
          <div class="flex overflow-x-auto gap-4 pb-2">
            ${charEdges
              .map(
                (c) => `<div class="flex-shrink-0 w-48 bg-panelBg rounded-lg overflow-hidden flex h-20 border border-zinc-800/70">
                  <img src="${c.node?.image?.medium || 'logo.png'}" alt="${escapeHtml(c.node?.name?.full || 'Character')}" class="w-14 h-full object-cover flex-shrink-0" />
                  <div class="flex-1 flex flex-col justify-center p-2 min-w-0">
                    <div class="text-[11px] font-bold text-zinc-200 line-clamp-1">${escapeHtml(c.node?.name?.full || 'Character')}</div>
                    <div class="text-[9px] text-zinc-500 uppercase font-black mt-0.5">${escapeHtml(c.role || '')}</div>
                    ${c.voiceActors?.[0] ? `<div class="text-[9px] text-zinc-400 mt-0.5 truncate">VA: ${escapeHtml(c.voiceActors[0].name.full)}</div>` : ''}
                  </div>
                </div>`
              )
              .join('')}
          </div>
        </div>`
      : '';

    const relEdges = (anime.relations?.edges || []).filter((r) => ['TV', 'ONA', 'MOVIE'].includes(r.node?.format) && r.node?.status !== 'NOT_YET_RELEASED');
    const relHTML = relEdges.length
      ? `<div class="mt-8"><h3 class="text-lg font-bold text-white mb-4 flex gap-2 items-center"><i data-lucide="layers" class="text-purple-500 w-5 h-5"></i> Related Content</h3><div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">${relEdges
          .map((r) => createCard(r.node, `<span class="uppercase">${escapeHtml((r.relationType || '').replace(/_/g, ' '))}</span>`))
          .join('')}</div></div>`
      : '';

    const recommendations = (anime.recommendations?.nodes || []).map((n) => n.mediaRecommendation).filter(Boolean);
    const recHTML = recommendations.length
      ? `<div class="mt-8"><h3 class="text-lg font-bold text-white mb-4 flex gap-2 items-center"><i data-lucide="thumbs-up" class="text-blue-500 w-5 h-5"></i> Recommended for You</h3><div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">${recommendations
          .map((r) => createCard(r))
          .join('')}</div></div>`
      : '';

    const trailerHTML =
      anime.trailer && anime.trailer.site === 'youtube'
        ? `<button type="button" onclick="openTrailerModal('${anime.trailer.id}', '${rawTitle.replace(/'/g, "\\'")}')" class="flex items-center justify-center gap-2 w-full bg-red-600 hover:bg-red-500 text-white font-bold py-3 px-4 rounded-xl transition-colors mt-3 text-xs">
            <i data-lucide="youtube" class="w-4 h-4"></i> Watch Trailer
          </button>`
        : '';

    const tagsHTML = anime.tags?.length
      ? `<div class="mt-6"><h3 class="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Related Tags</h3><div class="flex flex-wrap gap-2">${anime.tags
          .slice(0, 12)
          .map((t) => `<button type="button" onclick="navigateTo('category/${encodeURIComponent(t.name)}')" class="text-[11px] px-3 py-2 bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white rounded-lg">${escapeHtml(t.name)}</button>`)
          .join('')}</div></div>`
      : '';

    const isPrevDisabled = state.player.episode <= 1;
    const isNextDisabled = (episodeCount !== Infinity && state.player.episode >= episodeCount) || episodeCount === 0;
    const watchStatus = state.watchlist[anime.id]?.status || 'none';
    const currentEpNote = state.notes[anime.id]?.[state.player.episode]?.note || '';

    document.getElementById('app-content').innerHTML = `
      <div class="flex flex-wrap justify-between items-center gap-3 mb-5">
        <button type="button" onclick="goBack()" aria-label="Go Back" class="flex items-center gap-2 text-zinc-300 hover:text-white bg-zinc-900/70 px-4 py-2 rounded-full border border-zinc-800">
          <i data-lucide="arrow-left" class="w-4 h-4"></i><span class="font-semibold text-xs">Back</span>
        </button>
        <div class="flex items-center gap-2 flex-wrap">
          <button type="button" onclick="copyShareLink(getSafeShareUrl('anime/${anime.id}'))" class="flex items-center gap-1.5 px-4 py-2 bg-zinc-900 border border-zinc-800 rounded-full text-xs font-bold text-zinc-200">
            <i data-lucide="share-2" class="w-3.5 h-3.5 text-brand-400"></i> Share
          </button>
          <select aria-label="Watchlist Status" onchange="toggleWatchlistWithStatus(${anime.id}, this.value)" class="bg-zinc-900 border ${watchStatus !== 'none' ? 'border-brand-500/60 text-brand-400' : 'border-zinc-800 text-zinc-200'} px-4 py-2 rounded-full text-xs font-bold outline-none">
            <option value="none" ${watchStatus === 'none' ? 'selected' : ''}>+ Watchlist</option>
            <option value="watching" ${watchStatus === 'watching' ? 'selected' : ''}>Watching</option>
            <option value="planning" ${watchStatus === 'planning' ? 'selected' : ''}>Plan to Watch</option>
            <option value="completed" ${watchStatus === 'completed' ? 'selected' : ''}>Completed</option>
            <option value="remove">Remove</option>
          </select>
        </div>
      </div>

      <div id="video-player-section" class="w-full flex justify-center flex-col items-center">
        <div id="video-player-container" class="w-full ${state.player.theater ? 'max-w-full' : 'max-w-5xl'} bg-black rounded-2xl overflow-hidden shadow-2xl border border-zinc-800 relative mb-6">
          <div class="player-stage-box relative w-full" style="padding-top: 56.25%;">
            <div class="absolute inset-0 flex items-center justify-center bg-zinc-950 z-0"><div class="loader opacity-50"></div></div>
            <iframe id="player-frame" title="${title} Video Player" src="${streamUrl}" class="absolute top-0 left-0 w-full h-full z-10" frameborder="0" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture; fullscreen"></iframe>
          </div>
          <div class="player-meta-bar bg-panelBg/95 backdrop-blur-md p-3 sm:p-4 flex flex-col md:flex-row items-center justify-between gap-3 border-t border-zinc-800/80">
            <div class="flex items-center gap-3 w-full md:w-auto min-w-0">
              <div class="bg-brand-600 p-2.5 rounded-xl text-white flex-shrink-0"><i data-lucide="play-circle" class="w-5 h-5"></i></div>
              <div class="min-w-0">
                <div class="text-[10px] text-brand-400 font-extrabold uppercase tracking-wider">Now Streaming</div>
                <div class="text-white font-bold text-sm line-clamp-1">${title} - Episode ${state.player.episode}</div>
              </div>
            </div>
            <div class="flex items-center gap-2 flex-wrap justify-center">
              <button type="button" onclick="navEp(-1)" aria-label="Previous Episode" class="p-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-white border border-zinc-700 ${isPrevDisabled ? 'opacity-40 pointer-events-none' : ''}" ${isPrevDisabled ? 'disabled' : ''}><i data-lucide="skip-back" class="w-4 h-4"></i></button>
              <button type="button" onclick="navEp(1)" aria-label="Next Episode" class="p-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-white border border-zinc-700 ${isNextDisabled ? 'opacity-40 pointer-events-none' : ''}" ${isNextDisabled ? 'disabled' : ''}><i data-lucide="skip-forward" class="w-4 h-4"></i></button>
              <div class="flex gap-1 bg-zinc-800/80 p-1 rounded-lg border border-zinc-700 flex-wrap">
                ${['megaplay', 'aniembed', 'anixo', 'filmu']
                  .map(
                    (srv) =>
                      `<button type="button" onclick="setServer('${srv}')" class="px-3 py-2 text-[11px] font-black uppercase rounded-md ${state.player.server === srv ? 'bg-brand-600 text-white' : 'text-zinc-300 hover:text-white'}">${srv}</button>`
                  )
                  .join('')}
              </div>
              <div class="flex gap-1 bg-zinc-800/80 p-1 rounded-lg border border-zinc-700 ${state.player.server === 'filmu' ? 'opacity-40 pointer-events-none' : ''}">
                <button type="button" onclick="setLang('sub')" class="px-3 py-2 text-[11px] font-black uppercase rounded-md ${state.player.lang === 'sub' ? 'bg-brand-600 text-white' : 'text-zinc-300'}">Sub</button>
                <button type="button" onclick="setLang('dub')" class="px-3 py-2 text-[11px] font-black uppercase rounded-md ${state.player.lang === 'dub' ? 'bg-brand-600 text-white' : 'text-zinc-300'}">Dub</button>
              </div>
              <button type="button" id="player-fs-btn" onclick="togglePlayerFullscreen()" aria-label="Enter Fullscreen" class="p-2 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 hover:text-white flex items-center justify-center"><i data-lucide="maximize" class="w-4 h-4"></i></button>
              <button type="button" onclick="toggleTheaterMode()" aria-label="Theater Mode" class="player-theater-btn hidden sm:flex p-2 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-300 hover:text-white items-center justify-center"><i data-lucide="monitor" class="w-4 h-4"></i></button>
              <button type="button" onclick="toggleFocusMode()" aria-label="Lights Out Focus Mode" class="p-2 rounded-lg ${state.player.focus ? 'bg-brand-600 text-white' : 'bg-zinc-900 text-zinc-300'} border border-zinc-700 flex items-center justify-center"><i data-lucide="eye-off" class="w-4 h-4"></i></button>
            </div>
          </div>
        </div>

        <div class="w-full ${state.player.theater ? 'max-w-full' : 'max-w-5xl'} bg-zinc-900/30 rounded-2xl p-4 sm:p-6 border border-zinc-800/80 mb-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="text-base sm:text-lg font-bold text-white flex items-center gap-2"><i data-lucide="list" class="w-5 h-5 text-zinc-400"></i> Episode Directory</h3>
            ${dropdownHTML}
          </div>
          <div class="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 gap-2 max-h-64 overflow-y-auto pr-1" id="episode-grid">${episodeHTML}</div>
        </div>
      </div>

      <div id="player-layout-grid" class="lg:w-3/4 mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">
        <div class="md:col-span-1 space-y-6">
          <div class="rounded-2xl border border-zinc-800 overflow-hidden bg-zinc-900">
            <img src="${anime.coverImage?.extraLarge || anime.coverImage?.large || 'logo.png'}" alt="${title}" class="w-full h-auto object-cover" />
            <div class="p-4 space-y-3">
              ${trailerHTML}
              <div class="border-t border-zinc-800/80 pt-3 space-y-2 text-xs font-semibold">
                <div class="flex justify-between"><span class="text-zinc-500">Format</span><span class="text-white">${anime.format || '?'}</span></div>
                <div class="flex justify-between"><span class="text-zinc-500">Episodes</span><span class="text-white">${anime.episodes || '?'}</span></div>
                <div class="flex justify-between"><span class="text-zinc-500">Duration</span><span class="text-white">${anime.duration ? anime.duration + 'm' : '?'}</span></div>
                <div class="flex justify-between"><span class="text-zinc-500">Status</span><span class="text-white">${anime.status || '?'}</span></div>
                <div class="flex justify-between"><span class="text-zinc-500">Start</span><span class="text-white">${formatDate(anime.startDate)}</span></div>
              </div>
            </div>
          </div>
          <div class="bg-zinc-900/30 border border-zinc-800/80 rounded-2xl p-4">
            <h3 class="text-xs font-black text-brand-400 uppercase tracking-widest mb-2 flex items-center gap-1.5"><i data-lucide="book-open" class="w-4 h-4"></i> Episode Notebook</h3>
            <textarea id="episode-note-input" rows="3" aria-label="Episode Notebook Note" placeholder="Write personal notes for Episode ${state.player.episode}..." class="w-full bg-zinc-950 border border-zinc-800 focus:border-brand-500 outline-none p-3 rounded-xl text-xs text-zinc-200 resize-none">${escapeHtml(currentEpNote)}</textarea>
            <button type="button" onclick="saveEpisodeNote(${anime.id}, ${state.player.episode})" class="mt-2 w-full bg-zinc-800 hover:bg-brand-600 text-white py-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
              <i data-lucide="save" class="w-3.5 h-3.5"></i> Save Notebook Log
            </button>
          </div>
        </div>

        <div class="md:col-span-2 space-y-6">
          <div class="bg-zinc-900/30 border border-zinc-800/80 rounded-2xl p-5 sm:p-6">
            <h1 class="text-2xl md:text-4xl font-extrabold text-white mb-3">${title}</h1>
            <div class="flex flex-wrap gap-2 mb-5">
              ${(anime.genres || []).map((g) => `<span class="bg-zinc-800/70 border border-zinc-800 text-zinc-300 text-xs px-3 py-1 rounded-full font-semibold">${escapeHtml(g)}</span>`).join('')}
              ${anime.nextAiringEpisode ? `<div class="flex items-center gap-1 bg-brand-900/30 px-3 py-1 rounded-full text-brand-400 text-xs font-bold border border-brand-500/30"><i data-lucide="clock" class="w-3 h-3"></i> EP ${anime.nextAiringEpisode.episode} in ${formatTimeUntil(anime.nextAiringEpisode.timeUntilAiring)}</div>` : ''}
            </div>
            <div class="grid grid-cols-3 gap-4 py-4 border-y border-zinc-800/70">
              <div><div class="text-[10px] text-zinc-500 font-bold uppercase">Rating</div><div class="text-base sm:text-lg font-black text-white flex items-center gap-1"><i data-lucide="star" class="w-4 h-4 text-yellow-500 fill-current"></i> ${anime.averageScore || 0}%</div></div>
              <div><div class="text-[10px] text-zinc-500 font-bold uppercase">Popularity</div><div class="text-base sm:text-lg font-black text-white flex items-center gap-1"><i data-lucide="hash" class="w-4 h-4 text-brand-500"></i> ${anime.popularity ? anime.popularity.toLocaleString() : 'N/A'}</div></div>
              <div><div class="text-[10px] text-zinc-500 font-bold uppercase">Favorites</div><div class="text-base sm:text-lg font-black text-white flex items-center gap-1"><i data-lucide="heart" class="w-4 h-4 text-pink-500 fill-current"></i> ${anime.favourites ? anime.favourites.toLocaleString() : 0}</div></div>
            </div>
            <div class="mt-5">
              <h3 class="text-xs font-black text-zinc-400 uppercase tracking-wider mb-2">Synopsis</h3>
              <div class="text-zinc-300 text-xs md:text-sm leading-relaxed">${desc}</div>
              ${tagsHTML}
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="bg-zinc-900/30 rounded-xl p-4 border border-zinc-800/80 flex items-center gap-3">
              <div class="p-2.5 bg-zinc-900 rounded-lg text-brand-400 border border-zinc-800"><i data-lucide="building-2" class="w-5 h-5"></i></div>
              <div><div class="text-[10px] text-zinc-500 font-black uppercase">Studio</div><div class="text-white text-xs font-bold">${escapeHtml(anime.studios?.nodes?.[0]?.name || 'Unknown')}</div></div>
            </div>
            <div class="bg-zinc-900/30 rounded-xl p-4 border border-zinc-800/80 flex items-center gap-3">
              <div class="p-2.5 bg-zinc-900 rounded-lg text-brand-400 border border-zinc-800"><i data-lucide="globe" class="w-5 h-5"></i></div>
              <div class="min-w-0"><div class="text-[10px] text-zinc-500 font-black uppercase">Native Title</div><div class="text-white text-xs font-bold truncate">${escapeHtml(anime.title?.native || 'Unknown')}</div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="lg:w-3/4 mx-auto">${charsHTML}${relHTML}${recHTML}</div>`;

    if (global.lucide) global.lucide.createIcons();
    hideInitialLoader();
    if (global.scrollTo) global.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderWatchlistDOM() {
    state.view = 'watchlist';
    updateNavState('Watchlist');
    const container = document.getElementById('app-content');
    let list = Object.values(state.watchlist);
    if (state.watchlistFilter !== 'all') list = list.filter((item) => item.status === state.watchlistFilter);

    const btnCls = (f) => (state.watchlistFilter === f ? 'bg-brand-600 text-white font-bold' : 'text-zinc-400 hover:text-zinc-200');
    const headerHTML = `
      <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 border-b border-zinc-900 pb-4">
        <div class="flex items-center gap-3">
          <button type="button" onclick="goBack()" aria-label="Back" class="p-2 rounded-lg bg-zinc-900 text-white border border-zinc-800 flex items-center justify-center"><i data-lucide="arrow-left" class="w-5 h-5"></i></button>
          <h2 class="text-xl md:text-2xl font-black text-white">My Tracked Catalog</h2>
        </div>
        <div class="flex flex-wrap gap-1.5 bg-zinc-950 p-1 rounded-xl border border-zinc-900 text-xs">
          ${['all', 'watching', 'planning', 'completed']
            .map((f) => `<button type="button" onclick="changeWatchlistFilter('${f}')" class="px-3 py-2 rounded-lg capitalize ${btnCls(f)}">${f}</button>`)
            .join('')}
        </div>
      </div>`;

    if (list.length === 0) {
      container.innerHTML = `${headerHTML}<div class="flex flex-col items-center justify-center py-20 text-center max-w-md mx-auto"><i data-lucide="bookmark" class="w-10 h-10 text-brand-400 mb-4"></i><h2 class="text-xl font-bold text-white mb-2">No tracked titles here</h2><p class="text-zinc-400 mb-6 text-sm">Add shows from their streaming pages to track your progress.</p><button type="button" onclick="navigateTo('')" class="px-6 py-3 bg-brand-600 text-white rounded-xl text-xs font-bold">Discover Anime</button></div>`;
    } else {
      container.innerHTML = `${headerHTML}<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">${list.map((a) => createCard(a)).join('')}</div>`;
    }
    if (global.lucide) global.lucide.createIcons();
    hideInitialLoader();
  }

  global.changeWatchlistFilter = (filterVal) => {
    state.watchlistFilter = filterVal;
    renderWatchlistDOM();
  };

  function renderJournalDOM() {
    state.view = 'journal';
    updateNavState('Journal');
    const container = document.getElementById('app-content');
    const logs = [];
    Object.keys(state.notes).forEach((animeId) => {
      Object.keys(state.notes[animeId]).forEach((ep) => {
        const obj = state.notes[animeId][ep];
        if (obj && obj.note) logs.push({ animeId, episode: ep, note: obj.note, updatedAt: obj.updatedAt || Date.now(), animeTitle: obj.animeTitle || 'Catalog Title', coverImage: obj.coverImage || 'logo.png' });
      });
    });
    logs.sort((a, b) => b.updatedAt - a.updatedAt);

    const headerHTML = `
      <div class="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6 border-b border-zinc-900 pb-4">
        <div class="flex items-center gap-3">
          <button type="button" onclick="goBack()" aria-label="Back" class="p-2 rounded-lg bg-zinc-900 text-white border border-zinc-800 flex items-center justify-center"><i data-lucide="arrow-left" class="w-5 h-5"></i></button>
          <h2 class="text-xl md:text-2xl font-black text-white">My Personal Logbook</h2>
        </div>
        <div class="flex gap-2 flex-wrap">
          <button type="button" onclick="exportData()" class="px-4 py-2 bg-zinc-900 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-200 flex items-center gap-1.5"><i data-lucide="download" class="w-4 h-4 text-emerald-400"></i> Export Backup</button>
          <button type="button" onclick="importDataTrigger()" class="px-4 py-2 bg-zinc-900 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-200 flex items-center gap-1.5"><i data-lucide="upload" class="w-4 h-4 text-brand-400"></i> Restore Backup</button>
          <input type="file" id="import-file-input" class="hidden" accept=".json" onchange="importData(event)" />
        </div>
      </div>`;

    if (logs.length === 0) {
      container.innerHTML = `${headerHTML}<div class="flex flex-col items-center justify-center py-20 text-center max-w-md mx-auto"><i data-lucide="book-open" class="w-10 h-10 text-emerald-400 mb-4"></i><h2 class="text-xl font-bold text-white mb-2">No logs written yet</h2><p class="text-zinc-400 mb-6 text-sm">Your Episode Notebook entries will appear here.</p><button type="button" onclick="navigateTo('')" class="px-6 py-3 bg-brand-600 text-white rounded-xl text-xs font-bold">Browse Episodes</button></div>`;
    } else {
      container.innerHTML = `${headerHTML}<div class="max-w-3xl mx-auto space-y-4">${logs
        .map(
          (log) => `<div class="bg-zinc-900/30 border border-zinc-800 p-4 rounded-2xl flex gap-4">
            <button type="button" onclick="navigateTo('anime/${log.animeId}')" aria-label="Open ${escapeHtml(log.animeTitle)}" class="w-16 h-20 bg-zinc-950 rounded overflow-hidden flex-shrink-0 border border-zinc-800 p-0">
              <img src="${log.coverImage || 'logo.png'}" alt="${escapeHtml(log.animeTitle)}" class="w-full h-full object-cover" />
            </button>
            <div class="flex-grow min-w-0">
              <h3 class="text-sm font-bold text-white truncate">${escapeHtml(log.animeTitle)}</h3>
              <div class="text-xs text-brand-400 font-black mt-0.5 uppercase">Episode ${log.episode} Log</div>
              <p class="text-xs text-zinc-300 mt-2 bg-zinc-950/60 p-3 rounded-xl border border-zinc-900">${escapeHtml(log.note)}</p>
              <div class="flex justify-end mt-2"><button type="button" onclick="deleteJournalLog('${log.animeId}', '${log.episode}')" class="text-xs text-zinc-400 hover:text-red-400 font-bold flex items-center gap-1 px-3 py-1"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i> Delete Log</button></div>
            </div>
          </div>`
        )
        .join('')}</div>`;
    }
    if (global.lucide) global.lucide.createIcons();
    hideInitialLoader();
  }

  global.deleteJournalLog = (animeId, ep) => {
    showConfirmModal('Delete notebook log?', 'This will permanently delete this episode log from your device.', () => {
      if (state.notes[animeId]) {
        delete state.notes[animeId][ep];
        if (Object.keys(state.notes[animeId]).length === 0) delete state.notes[animeId];
        safeStorage.setItem('anime4all_notes', JSON.stringify(state.notes));
        showToast('Note log deleted', 'info');
        renderJournalDOM();
      }
    });
  };

  function buildBackupPayload() {
    return JSON.stringify({
      history: state.history,
      historyOrder: state.historyOrder,
      historyTimestamps: state.historyTimestamps,
      watchlist: state.watchlist,
      notes: state.notes,
    });
  }

  function importDataFromString(jsonText) {
    try {
      const imported = JSON.parse(jsonText);
      if (!imported || typeof imported !== 'object' || (!imported.history && !imported.watchlist && !imported.notes)) {
        return false;
      }
      state.history = imported.history || {};
      state.historyOrder = imported.historyOrder || Object.keys(state.history).map(Number);
      state.historyTimestamps = imported.historyTimestamps || {};
      state.watchlist = imported.watchlist || {};
      state.notes = imported.notes || {};
      safeStorage.setItem('anime4all_history', JSON.stringify(state.history));
      safeStorage.setItem('anime4all_history_order', JSON.stringify(state.historyOrder));
      safeStorage.setItem('anime4all_history_timestamps', JSON.stringify(state.historyTimestamps));
      safeStorage.setItem('anime4all_watchlist_extended', JSON.stringify(state.watchlist));
      safeStorage.setItem('anime4all_notes', JSON.stringify(state.notes));
      return true;
    } catch (e) {
      return false;
    }
  }

  global.exportData = async () => {
    const jsonText = buildBackupPayload();
    if (global.AndroidUpdater && typeof global.AndroidUpdater.shareBackup === 'function') {
      global.AndroidUpdater.shareBackup(jsonText);
      showToast('Backup ready to save or share!', 'success');
      return;
    }
    try {
      if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        const blob = new Blob([jsonText], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `anime4all_backup_${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Backup compiled & exported!', 'success');
        return;
      }
    } catch (e) {}
    await global.copyShareLink(jsonText);
  };

  global.importDataTrigger = () => document.getElementById('import-file-input')?.click();
  global.importData = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      if (importDataFromString(e.target.result)) {
        showToast('Backup restored!', 'success');
        renderJournalDOM();
      } else {
        showToast('Invalid backup JSON file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  async function initHomeData() {
    state.view = 'home';
    const now = Math.floor(Date.now() / 1000);
    const homeCacheKey = JSON.stringify({ query: QUERIES.HOME, variables: { now, nextDays: now + 86400 * 7 } });
    if (!apiCache.has(homeCacheKey)) showLoading();
    updateNavState('home');
    toggleFocusMode(false);

    const historyIds = (state.historyOrder?.length ? state.historyOrder : Object.keys(state.history).map(Number)).filter((id) => state.history[id]);
    const [homeData, historyData] = await Promise.all([
      fetchAPI(QUERIES.HOME, { now, nextDays: now + 86400 * 7 }),
      historyIds.length ? fetchAPI(QUERIES.CONTINUE, { ids: historyIds }) : Promise.resolve(null),
    ]);
    if (state.view !== 'home') return;

    if (!homeData) {
      document.getElementById('app-content').innerHTML = `
        <div class="text-center py-20 px-4 bg-zinc-900/50 rounded-2xl border border-zinc-800">
          <p class="text-red-400 font-bold mb-4">Unable to reach AniList catalog right now.</p>
          <button type="button" onclick="navigateTo('')" class="px-6 py-3 bg-brand-600 text-white rounded-xl text-xs font-bold">Retry</button>
        </div>`;
      hideInitialLoader();
      return;
    }

    const trending = homeData.trending?.media || [];
    const latest = (homeData.latest?.airingSchedules || []).filter((ep) => ep.media && !ep.media.isAdult);
    const completed = homeData.completed?.media || [];
    const top = homeData.top?.media || [];
    const schedule = (homeData.schedule?.airingSchedules || []).filter((ep) => ep.media && !ep.media.isAdult);
    const rawContinue = historyData?.Page?.media || [];
    const continueWatchingList = historyIds.map((id) => rawContinue.find((m) => m.id === id)).filter(Boolean);

    const hero = trending[0] || {};
    const heroTitle = escapeHtml(hero.title?.english || hero.title?.romaji || 'Featured Anime');
    const heroImg = hero.bannerImage || hero.coverImage?.extraLarge || '';
    const heroDesc = escapeHtml(hero.description ? hero.description.replace(/<[^>]+>/g, '').substring(0, 200) + '...' : '');

    document.getElementById('app-content').innerHTML = `
      <div class="hero-banner relative w-full h-[320px] sm:h-[380px] md:h-[460px] overflow-hidden mb-8 sm:mb-10 group rounded-2xl shadow-2xl bg-zinc-900 border border-zinc-800">
        <div class="absolute inset-0 bg-cover bg-center" style="background-image: url('${heroImg}')"></div>
        <div class="absolute inset-0 hero-mask"></div>
        <div class="absolute bottom-0 left-0 p-5 sm:p-8 md:p-12 w-full max-w-3xl flex flex-col justify-end h-full">
          <span class="inline-flex w-fit items-center gap-1.5 bg-brand-500/15 text-brand-400 border border-brand-500/30 px-3 py-1 rounded-full text-xs font-bold mb-3"><i data-lucide="trending-up" class="w-3.5 h-3.5"></i> CURRENTLY TRENDING</span>
          <h1 class="text-2xl sm:text-3xl md:text-5xl font-black text-white mb-3 leading-tight">${heroTitle}</h1>
          <p class="hidden md:block text-zinc-300 text-sm mb-6 max-w-2xl">${heroDesc}</p>
          <button type="button" onclick="navigateTo('anime/${hero.id}')" class="w-fit bg-brand-600 hover:bg-brand-500 text-white px-7 py-3.5 rounded-xl font-extrabold flex items-center gap-2 text-sm shadow-lg">
            <i data-lucide="play" class="fill-current w-5 h-5"></i> WATCH NOW
          </button>
        </div>
      </div>

      <div class="flex flex-col lg:flex-row gap-8">
        <div class="lg:w-3/4 space-y-10">
          ${continueWatchingList.length ? `<div class="bg-zinc-950/50 p-4 sm:p-6 rounded-2xl border border-zinc-900"><div class="flex items-center gap-2 text-lg sm:text-xl font-bold text-white mb-4"><span class="w-1.5 h-6 bg-orange-500 rounded-full"></span> Continue Watching</div><div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">${continueWatchingList.map((m) => createCard(m, null, true)).join('')}</div></div>` : ''}
          <div><div class="flex items-center justify-between mb-4"><div class="flex items-center gap-2 text-lg sm:text-xl font-bold text-white"><span class="w-1.5 h-6 bg-brand-500 rounded-full"></span> Hot &amp; Trending</div><button type="button" onclick="navigateTo('category/Trending')" class="text-xs text-brand-400 font-semibold px-3 py-2">View All</button></div><div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">${trending.slice(0, 8).map((m) => createCard(m)).join('')}</div></div>
          <div><div class="flex items-center justify-between mb-4"><div class="flex items-center gap-2 text-lg sm:text-xl font-bold text-white"><span class="w-1.5 h-6 bg-yellow-500 rounded-full"></span> Airing Episodes</div><button type="button" onclick="navigateTo('category/Latest')" class="text-xs text-brand-400 font-semibold px-3 py-2">View All</button></div><div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">${latest.map((ep) => createCard(ep.media, `Ep ${ep.episode}`)).join('')}</div></div>
          <div><div class="flex items-center justify-between mb-4"><div class="flex items-center gap-2 text-lg sm:text-xl font-bold text-white"><span class="w-1.5 h-6 bg-emerald-500 rounded-full"></span> Completed Masterpieces</div><button type="button" onclick="navigateTo('category/Completed')" class="text-xs text-brand-400 font-semibold px-3 py-2">View All</button></div><div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">${completed.map((m) => createCard(m)).join('')}</div></div>
        </div>

        <div class="lg:w-1/4 space-y-6">
          <div class="bg-zinc-900/30 rounded-2xl p-5 border border-zinc-800">
            <h3 class="text-base font-bold text-white mb-4 border-b border-zinc-850 pb-3 flex justify-between items-center">Highest Rated <span class="text-[9px] bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded uppercase">All-Time</span></h3>
            <div class="flex flex-col gap-2">
              ${top
                .map(
                  (m, i) => `<button type="button" onclick="navigateTo('anime/${m.id}')" class="w-full text-left group flex items-center gap-3 p-2 rounded-lg hover:bg-zinc-900/80 border border-transparent hover:border-zinc-800">
                    <span class="text-lg font-black italic w-6 text-center ${i < 3 ? 'text-brand-500' : 'text-zinc-600'}">${i + 1}</span>
                    <img src="${m.coverImage?.medium || 'logo.png'}" alt="${escapeHtml(m.title?.english || m.title?.romaji || '')}" class="w-10 h-14 rounded object-cover flex-shrink-0" />
                    <div class="min-w-0 flex-1">
                      <div class="text-xs font-semibold text-zinc-200 truncate group-hover:text-brand-400">${escapeHtml(m.title?.english || m.title?.romaji || '')}</div>
                      <div class="text-[10px] text-green-400 flex items-center gap-0.5 mt-1 font-semibold"><i data-lucide="star" class="w-2.5 h-2.5 fill-current"></i> ${m.averageScore || 0}%</div>
                    </div>
                  </button>`
                )
                .join('')}
            </div>
          </div>

          <div class="bg-zinc-900/30 rounded-2xl p-5 border border-zinc-800">
            <h3 class="text-base font-bold text-white mb-4 border-b border-zinc-850 pb-3 flex items-center gap-2"><i data-lucide="calendar" class="w-4 h-4 text-zinc-400"></i> Airing Calendar</h3>
            <div class="flex flex-col gap-1 max-h-[460px] overflow-y-auto pr-1">
              ${schedule
                .map((s) => {
                  const d = new Date(s.airingAt * 1000);
                  const dayStr = d.toLocaleDateString([], { weekday: 'short' });
                  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  return `<button type="button" onclick="navigateTo('anime/${s.media?.id}')" class="w-full text-left flex items-center justify-between text-sm p-2.5 hover:bg-zinc-900/50 rounded-lg border border-transparent hover:border-zinc-800">
                    <div class="mr-3 min-w-[4rem] text-center"><span class="text-[10px] font-black text-brand-400 uppercase block">${dayStr}</span><span class="text-[10px] font-bold text-zinc-500">${timeStr}</span></div>
                    <div class="flex-1 min-w-0 border-l border-zinc-855 pl-3"><div class="text-zinc-300 truncate text-xs font-medium">${escapeHtml(s.media?.title?.english || s.media?.title?.romaji || '')}</div><span class="text-brand-500 text-[10px] font-bold">Episode ${s.episode}</span></div>
                  </button>`;
                })
                .join('')}
            </div>
          </div>
        </div>
      </div>`;

    if (global.lucide) global.lucide.createIcons();
    hideInitialLoader();
  }

  global.toggleMobileMenu = () => {
    const m = document.getElementById('mobile-menu');
    if (!m) return;
    const isHidden = m.classList.contains('hidden');
    m.classList.toggle('hidden', !isHidden);
    m.classList.toggle('flex', isHidden);
  };

  global.toggleFilters = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    document.getElementById('filter-panel')?.classList.toggle('hidden');
  };

  global.focusSearchBar = () => {
    const inp = document.getElementById('search-input');
    if (inp) {
      inp.focus();
      if (global.scrollTo) global.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const searchInput = document.getElementById('search-input');
  const suggestBox = document.getElementById('search-suggestions');
  const clearBtn = document.getElementById('search-clear');
  let searchTimer;

  global.clearSearch = () => {
    clearTimeout(searchTimer);
    if (searchInput) searchInput.value = '';
    clearBtn?.classList.add('hidden');
    suggestBox?.classList.add('hidden');
    searchInput?.focus();
  };

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const val = e.target.value;
      clearBtn?.classList.toggle('hidden', val.length === 0);
      clearTimeout(searchTimer);
      if (val.length > 0) {
        document.getElementById('filter-panel')?.classList.add('hidden');
        searchTimer = setTimeout(async () => {
          const data = await fetchAPI(QUERIES.SEARCH, { search: val, page: 1 });
          if (data?.Page?.media && suggestBox) {
            suggestBox.innerHTML = data.Page.media
              .slice(0, 5)
              .map(
                (m) => `<button type="button" onclick="navigateTo('anime/${m.id}'); document.getElementById('search-suggestions').classList.add('hidden');" class="w-full text-left flex items-center gap-3 p-3 hover:bg-zinc-900 border-b border-zinc-855 last:border-0">
                  <img src="${m.coverImage?.medium || 'logo.png'}" alt="${escapeHtml(m.title?.english || m.title?.romaji || '')}" class="w-10 h-14 object-cover rounded flex-shrink-0" />
                  <div class="min-w-0"><div class="text-sm font-bold text-zinc-200 line-clamp-1">${escapeHtml(m.title?.english || m.title?.romaji || '')}</div><div class="text-xs text-zinc-500">${m.seasonYear || ''} • ${m.format || ''}</div></div>
                </button>`
              )
              .join('');
            suggestBox.classList.remove('hidden');
          }
        }, 180);
      } else {
        suggestBox?.classList.add('hidden');
      }
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        clearTimeout(searchTimer);
        suggestBox?.classList.add('hidden');
        searchInput.blur();
        navigateTo(`search/${encodeURIComponent(e.target.value)}`);
      }
    });
  }

  async function search(variables) {
    state.view = 'search';
    showLoading();
    if (!variables.page) {
      state.search.page = 1;
      state.search.variables = variables;
      state.search.isEpisodes = variables.type === 'EPISODES';
    } else {
      state.search.page = variables.page;
    }

    const data = state.search.isEpisodes
      ? await fetchAPI(QUERIES.EPISODES, { page: state.search.page, now: Math.floor(Date.now() / 1000) })
      : await fetchAPI(QUERIES.SEARCH, { page: state.search.page, perPage: 20, sort: 'POPULARITY_DESC', ...state.search.variables });
    if (state.view !== 'search') return;

    const container = document.getElementById('app-content');
    const list = state.search.isEpisodes ? data?.Page?.airingSchedules?.filter((ep) => ep.media && !ep.media.isAdult) : data?.Page?.media;
    if (!data || !list || list.length === 0) {
      container.innerHTML = `<button type="button" onclick="goBack()" class="mb-6 flex items-center gap-2 text-zinc-300 bg-zinc-900 px-4 py-2 rounded-full border border-zinc-800"><i data-lucide="arrow-left" class="w-4 h-4"></i> Back</button><div class="flex flex-col items-center justify-center py-24 text-zinc-400"><i data-lucide="frown" class="w-12 h-12 text-brand-400 mb-3"></i><p class="text-lg font-medium text-white">No matches found.</p></div>`;
      if (global.lucide) global.lucide.createIcons();
      hideInitialLoader();
      return;
    }

    state.search.hasNextPage = data.Page?.pageInfo?.hasNextPage || false;
    let title = 'Discover Catalog';
    if (state.search.isEpisodes) title = 'Latest Episodes';
    else if (state.search.variables.genre) title = `${state.search.variables.genre} Genre`;
    else if (state.search.variables.search) title = `Results: "${state.search.variables.search}"`;
    else if (state.search.variables.format) title = state.search.variables.format === 'TV' ? 'TV Series' : state.search.variables.format;
    else if (state.search.variables.sort === 'TRENDING_DESC') title = 'Trending Updates';
    else if (state.search.variables.sort === 'POPULARITY_DESC') title = 'Top Popular Shows';
    else if (state.search.variables.status === 'FINISHED') title = 'Recently Finished';

    container.innerHTML = `
      <div class="flex items-center justify-between mb-6 border-b border-zinc-900 pb-4">
        <div class="flex items-center gap-3">
          <button type="button" onclick="goBack()" aria-label="Back" class="p-2 rounded-lg bg-zinc-900 text-white border border-zinc-800 flex items-center justify-center"><i data-lucide="arrow-left" class="w-5 h-5"></i></button>
          <h2 class="text-xl md:text-2xl font-black text-white truncate">${escapeHtml(title)}</h2>
        </div>
        <div class="text-zinc-400 text-xs font-semibold bg-zinc-950 px-3 py-1.5 rounded-full border border-zinc-900">Page ${state.search.page}</div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
        ${list.map((item) => (state.search.isEpisodes ? createCard(item.media, `Ep ${item.episode}`) : createCard(item))).join('')}
      </div>
      <div class="flex justify-center gap-4 mt-10 mb-6">
        <button type="button" onclick="changeSearchPage(-1)" ${state.search.page === 1 ? 'disabled' : ''} class="flex items-center gap-2 px-6 py-3 rounded-xl font-bold ${state.search.page === 1 ? 'bg-zinc-950 text-zinc-600' : 'bg-zinc-900 text-white border border-zinc-800'}"><i data-lucide="chevron-left" class="w-5 h-5"></i> Previous</button>
        <button type="button" onclick="changeSearchPage(1)" ${!state.search.hasNextPage ? 'disabled' : ''} class="flex items-center gap-2 px-6 py-3 rounded-xl font-bold ${!state.search.hasNextPage ? 'bg-zinc-950 text-zinc-600' : 'bg-brand-600 text-white'}">Next <i data-lucide="chevron-right" class="w-5 h-5"></i></button>
      </div>`;
    if (global.lucide) global.lucide.createIcons();
    hideInitialLoader();
  }

  global.changeSearchPage = (dir) => {
    const newPage = state.search.page + dir;
    if (newPage > 0) search({ ...state.search.variables, page: newPage, type: state.search.isEpisodes ? 'EPISODES' : undefined });
  };

  global.applyFilters = () => {
    document.getElementById('filter-panel')?.classList.add('hidden');
    const vars = {};
    const genre = document.getElementById('filter-genre')?.value;
    const season = document.getElementById('filter-season')?.value;
    const year = document.getElementById('filter-year')?.value;
    const format = document.getElementById('filter-format')?.value;
    if (genre) vars.genre = genre;
    if (season) vars.season = season;
    if (year) vars.seasonYear = parseInt(year, 10);
    if (format) vars.format = format;
    search(vars);
  };

  function updateNavState(active = 'home') {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.remove('bg-white/10', 'text-white');
      btn.classList.add('text-zinc-300');
    });
    document.querySelectorAll('.bottom-nav-btn').forEach((btn) => btn.classList.remove('active'));
    const desktopMap = { Movies: 'nav-movies', 'TV Series': 'nav-tv', 'Most Popular': 'nav-popular', Watchlist: 'nav-watchlist', Journal: 'nav-journal', home: 'nav-home' };
    const bottomMap = { 'TV Series': 'bnav-series', Watchlist: 'bnav-watchlist', Journal: 'bnav-journal', home: 'bnav-home' };
    if (desktopMap[active]) document.getElementById(desktopMap[active])?.classList.add('bg-white/10', 'text-white');
    if (bottomMap[active]) document.getElementById(bottomMap[active])?.classList.add('active');
  }

  global.changeEpisode = (ep) => {
    state.player.episode = ep;
    if (state.currentAnime?.id) saveHistory(state.currentAnime.id, ep);
    if (!updatePartialEpisodeDOM()) renderDetailsDOM();
  };

  global.navEp = (dir) => {
    if (!state.currentAnime) return;
    const maxEp = state.currentAnime.nextAiringEpisode ? state.currentAnime.nextAiringEpisode.episode - 1 : state.currentAnime.episodes || Infinity;
    const newEp = state.player.episode + dir;
    if (newEp > 0 && newEp <= maxEp) global.changeEpisode(newEp);
  };

  global.setLang = (l) => { state.player.lang = l; renderDetailsDOM(); };
  global.setServer = (s) => { state.player.server = s; renderDetailsDOM(); };
  global.changeRange = (s) => { state.player.rangeStart = parseInt(s, 10); renderDetailsDOM(); };
  global.removeHistory = removeHistory;

  function getActiveFocusScope() {
    for (const id of ['age-gate', 'trailer-modal', 'shortcuts-modal', 'mobile-menu', 'filter-panel']) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('hidden')) return el;
    }
    return document;
  }

  function moveSpatialFocus(dir) {
    const scope = getActiveFocusScope();
    const items = Array.from(scope.querySelectorAll('button, [role="button"], select, input, a[href], [tabindex="0"]')).filter((el) => {
      if (el.disabled) return false;
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      return r && r.width > 0 && r.height > 0;
    });
    if (!items.length) return;
    const cur = document.activeElement;
    if (!cur || !items.includes(cur)) {
      items[0].focus();
      if (items[0].scrollIntoView) items[0].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      return;
    }
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    let best = null;
    let bestScore = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const dx = r.left + r.width / 2 - cx;
      const dy = r.top + r.height / 2 - cy;
      if (dir === 'right' && dx <= 8) continue;
      if (dir === 'left' && dx >= -8) continue;
      if (dir === 'down' && dy <= 8) continue;
      if (dir === 'up' && dy >= -8) continue;
      const primary = dir === 'left' || dir === 'right' ? Math.abs(dx) : Math.abs(dy);
      const secondary = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
      const score = primary + secondary * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) {
      best.focus();
      if (best.scrollIntoView) best.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }

  document.addEventListener('keydown', (e) => {
    const target = e.target || {};
    if (target.id === 'age-gate-checkbox' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      target.checked = !target.checked;
      global.onAgeGateToggle(target.checked);
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
      if (target.tagName === 'INPUT' && target.type !== 'checkbox') return;
      e.preventDefault();
      if (e.key === 'ArrowRight') state.view === 'details' && state.player.fullscreen ? global.navEp(1) : moveSpatialFocus('right');
      else if (e.key === 'ArrowLeft') state.view === 'details' && state.player.fullscreen ? global.navEp(-1) : moveSpatialFocus('left');
      else if (e.key === 'ArrowDown') moveSpatialFocus('down');
      else if (e.key === 'ArrowUp') moveSpatialFocus('up');
      return;
    }
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;
    if (e.key === '/') { e.preventDefault(); global.focusSearchBar(); }
    else if (e.key === 'Escape') global.__capHandleBack();
    else if (e.key.toLowerCase() === 't' && state.view === 'details') global.toggleTheaterMode();
    else if (e.key.toLowerCase() === 'f' && state.view === 'details') global.togglePlayerFullscreen();
  });

  function isAgeVerified() {
    return safeStorage.getItem(AGE_GATE_KEY) === 'true';
  }

  let pendingInitialPath = '';
  let appStarted = false;

  function launchAppContent() {
    if (appStarted) return;
    appStarted = true;
    handleRoute(pendingInitialPath);
    setTimeout(() => checkForUpdates(false), 2000);
  }

  global.onAgeGateToggle = (checked) => {
    const btn = document.getElementById('age-gate-continue');
    if (!btn) return;
    btn.disabled = !checked;
    btn.classList.toggle('opacity-40', !checked);
    btn.classList.toggle('cursor-not-allowed', !checked);
    if (checked && btn.focus) btn.focus();
  };

  global.confirmAgeGate = () => {
    const cb = document.getElementById('age-gate-checkbox');
    if (!cb || !cb.checked) return;
    safeStorage.setItem(AGE_GATE_KEY, 'true');
    const gate = document.getElementById('age-gate');
    if (gate) gate.classList.add('hidden');
    launchAppContent();
  };

  global.exitAppFromAgeGate = () => {
    if (global.AndroidUpdater && typeof global.AndroidUpdater.exitApp === 'function') {
      global.AndroidUpdater.exitApp();
      return;
    }
    showToast('You must be 18+ to use this app.', 'error');
  };

  global.__capHandleBack = () => {
    const ageGate = document.getElementById('age-gate');
    if (ageGate && !ageGate.classList.contains('hidden')) return 'EXIT';
    const trailer = document.getElementById('trailer-modal');
    if (trailer && !trailer.classList.contains('hidden')) { global.closeTrailerModal(); return 'HANDLED'; }
    const shortcuts = document.getElementById('shortcuts-modal');
    if (shortcuts && !shortcuts.classList.contains('hidden')) { global.toggleShortcutsModal(false); return 'HANDLED'; }
    const mobileMenu = document.getElementById('mobile-menu');
    if (mobileMenu && !mobileMenu.classList.contains('hidden')) { global.toggleMobileMenu(); return 'HANDLED'; }
    const filters = document.getElementById('filter-panel');
    if (filters && !filters.classList.contains('hidden')) { filters.classList.add('hidden'); return 'HANDLED'; }
    if (state.player.fullscreen) { global.togglePlayerFullscreen(true); return 'HANDLED'; }
    if (state.player.focus) { global.toggleFocusMode(false); return 'HANDLED'; }
    if (global.goBack()) return 'HANDLED';
    return 'EXIT';
  };

  global.__capMediaKey = (code) => {
    if (code === 90 || code === 87) global.navEp(1);
    else if (code === 89 || code === 88) global.navEp(-1);
  };

  function handleCategoryParams(param) {
    updateNavState(param);
    switch (param) {
      case 'Movies': search({ format: 'MOVIE' }); break;
      case 'TV Series': search({ format: 'TV' }); break;
      case 'Most Popular': search({ sort: 'POPULARITY_DESC' }); break;
      case 'Trending': search({ sort: 'TRENDING_DESC' }); break;
      case 'Latest': search({ type: 'EPISODES' }); break;
      case 'Completed': search({ status: 'FINISHED', sort: 'END_DATE_DESC', format: 'TV' }); break;
      default: search({ genre: param });
    }
  }

  function handleRoute(route) {
    const hash = decodeURIComponent(route || '');
    global.toggleFocusMode(false);
    global.closeTrailerModal();
    global.toggleShortcutsModal(false);
    document.getElementById('search-suggestions')?.classList.add('hidden');
    document.getElementById('filter-panel')?.classList.add('hidden');
    const mm = document.getElementById('mobile-menu');
    if (mm) { mm.classList.add('hidden'); mm.classList.remove('flex'); }

    if (hash.startsWith('anime/')) loadDetailsData(parseInt(hash.split('/')[1], 10));
    else if (hash.startsWith('category/')) handleCategoryParams(hash.split('/')[1]);
    else if (hash.startsWith('search/')) {
      const q = hash.split('/')[1] || '';
      if (searchInput) searchInput.value = q;
      search({ search: q });
    } else if (hash === 'watchlist') renderWatchlistDOM();
    else if (hash === 'journal') renderJournalDOM();
    else initHomeData();
  }

  if (typeof module === 'undefined') {
    if (global.lucide) global.lucide.createIcons();
    try {
      if (global.location && global.location.hash) pendingInitialPath = global.location.hash.slice(1);
    } catch (e) {}
    if (pendingInitialPath) appHistoryStack.push(pendingInitialPath);
    if (isAgeVerified()) {
      launchAppContent();
    } else {
      hideInitialLoader();
      const gate = document.getElementById('age-gate');
      if (gate) gate.classList.remove('hidden');
      const cb = document.getElementById('age-gate-checkbox');
      if (cb && cb.focus) setTimeout(() => cb.focus(), 100);
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      state,
      appHistoryStack,
      fetchAPI,
      saveHistory,
      removeHistory,
      compareVersions,
      checkForUpdates,
      importDataFromString,
      handleRoute,
      reloadPage: global.reloadPage,
      apiCache,
      isAgeVerified,
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
