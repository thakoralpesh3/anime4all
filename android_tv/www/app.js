(function () {
  const cfg = window.SITE_CONFIG;
  if (!cfg) return;

  const APP_VERSION = '1.2.3';
  const APP_VERSION_CODE = 6;
  const AGE_GATE_KEY = 'anime4all_age_verified';
  const STORAGE_LIST_KEY = cfg.id + '_watchlist_v1';
  const STORAGE_SERVER_KEY = cfg.id + '_server_v1';
  const STORAGE_LANG_KEY = cfg.id + '_lang_v1';

  const state = {
    tab: 'home',
    activeCategory: 'all',
    heroItems: [],
    heroIndex: 0,
    heroTimer: null,
    rails: [],
    gridTab: 'movies',
    gridPage: 1,
    gridFilter: 'all',
    watchlist: [],
    currentItem: null,
    currentStreamUrl: '',
    currentServer: cfg.servers.some((s) => s.id === localStorage.getItem(STORAGE_SERVER_KEY)) ? localStorage.getItem(STORAGE_SERVER_KEY) : cfg.servers[0].id,
    currentLang: localStorage.getItem(STORAGE_LANG_KEY) || (cfg.languages ? cfg.languages[0].id : 'sub'),
    currentSeason: 1,
    currentEpisode: 1,
    isFullscreen: false,
    updateStatus: `Running v${APP_VERSION} • Not checked yet`,
    updateDownloadUrl: '',
  };

  function detectPlatformKey() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    if (/TV|BRAVIA|AFT|ADT|MIBOX|SHIELD|Android.*AppleWebKit.*(?!Mobile)/i.test(ua) || document.title.includes('TV')) return 'android-tv';
    return 'smartphone';
  }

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
    const prefix = `https://github.com/${cfg.githubRepo}/raw/`;
    return raw.startsWith(prefix) ? `https://raw.githubusercontent.com/${cfg.githubRepo}/${raw.slice(prefix.length)}` : raw;
  }

  async function checkForUpdates(manual = false) {
    const statusEl = qs('setting-update-status');
    if (manual && statusEl) statusEl.textContent = 'Checking for updates...';
    if (!cfg.githubRepo) return;
    try {
      let latestVer = '';
      let downloadUrl = '';
      const plat = detectPlatformKey();
      const rawUrl = `https://raw.githubusercontent.com/${cfg.githubRepo}/main/version.json?t=${Date.now()}`;
      try {
        const res = await fetch(rawUrl, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const pInfo = (data.platforms && data.platforms[plat]) || {};
          latestVer = pInfo.version || data.version || '';
          const dl = data.downloads || {};
          downloadUrl = pInfo.download || dl[plat] || data.releaseUrl || `https://github.com/${cfg.githubRepo}`;
        }
      } catch (e) {}

      if (!latestVer) {
        const relRes = await fetch(`https://api.github.com/repos/${cfg.githubRepo}/releases/latest`);
        if (relRes.ok) {
          const rel = await relRes.json();
          latestVer = (rel.tag_name || '').replace(/^v/i, '');
          downloadUrl = rel.html_url || `https://github.com/${cfg.githubRepo}/releases`;
        }
      }

      if (!latestVer) throw new Error('Update manifest unavailable');
      if (compareVersions(latestVer, APP_VERSION) > 0) {
        state.updateStatus = `Update available: v${latestVer} (current v${APP_VERSION})`;
        state.updateDownloadUrl = toDirectDownloadUrl(downloadUrl);
        const banner = qs('update-banner');
        const txt = qs('update-banner-text');
        const link = qs('update-download-link');
        if (txt) txt.textContent = `${cfg.name} v${latestVer} is available (installed: v${APP_VERSION})`;
        if (link) link.setAttribute('data-url', state.updateDownloadUrl);
        if (banner) banner.classList.remove('hidden');
        if (state.tab === 'settings') renderSettings();
      } else {
        state.updateStatus = `Up to date (v${APP_VERSION})`;
      }
    } catch (e) {
      state.updateStatus = manual ? `Update check unavailable offline (v${APP_VERSION})` : `v${APP_VERSION}`;
    }
    if (qs('setting-update-status')) qs('setting-update-status').textContent = state.updateStatus;
  }

  try {
    state.watchlist = JSON.parse(localStorage.getItem(STORAGE_LIST_KEY) || '[]');
  } catch (e) {
    state.watchlist = [];
  }

  function qs(id) { return document.getElementById(id); }

  function saveWatchlist() {
    localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(state.watchlist));
  }

  function inWatchlist(id) {
    return state.watchlist.some((x) => String(x.id) === String(id));
  }

  function toggleWatchlistItem(item) {
    if (!item) return;
    if (inWatchlist(item.id)) {
      state.watchlist = state.watchlist.filter((x) => String(x.id) !== String(item.id));
    } else {
      state.watchlist.unshift(item);
    }
    saveWatchlist();
    if (state.tab === 'mylist') renderMyList();
    renderHero();
    updateModalWatchlistBtn();
  }

  function initBranding() {
    document.title = cfg.name;
    qs('splash-title').textContent = cfg.name;
    qs('mobile-brand-name').textContent = cfg.name;
    if (cfg.seriesLabel) {
      qs('nav-series-label').textContent = cfg.seriesLabel;
    }
    if (cfg.accent) {
      document.documentElement.style.setProperty('--accent', cfg.accent);
    }
    if (cfg.accent2) {
      document.documentElement.style.setProperty('--accent-2', cfg.accent2);
    }
  }

  function hideSplash() {
    setTimeout(() => {
      const sp = qs('splash');
      if (sp) sp.classList.add('hidden');
    }, 650);
  }

  function createCard(item, rank) {
    const card = document.createElement('div');
    card.className = 'card focusable';
    card.tabIndex = 0;
    const poster = item.poster || 'logo.png';
    const badge = item.rating ? `★ ${item.rating}` : (item.year || '');
    card.innerHTML = `
      ${rank ? `<div class="card-rank">#${rank}</div>` : ''}
      ${badge ? `<div class="card-badge">${badge}</div>` : ''}
      <img class="card-poster" src="${poster}" alt="${escapeHtml(item.title)}" loading="lazy" onload="if(this.src.includes('archive.org/services/img/')&&this.naturalWidth===180&&this.naturalHeight===180){this.onerror=null;this.src='logo.png';this.style.objectFit='contain';this.style.padding='16px';}" onerror="this.onerror=null;this.src='logo.png';this.style.objectFit='contain';this.style.padding='16px';" />
      <div class="card-info">
        <div class="card-title">${escapeHtml(item.title)}</div>
        <div class="card-sub">${escapeHtml(item.subtitle || item.year || (item.mediaType === 'tv' ? 'Series' : 'Movie'))}</div>
      </div>
    `;
    card.addEventListener('click', () => openModal(item));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openModal(item);
      }
    });
    return card;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function renderHero() {
    const container = qs('hero-container');
    if (!state.heroItems.length) {
      container.innerHTML = '';
      return;
    }
    const item = state.heroItems[state.heroIndex % state.heroItems.length];
    const bg = item.backdrop || item.poster || 'logo.png';
    const isSaved = inWatchlist(item.id);
    container.innerHTML = `
      <div class="hero-slide">
        <img class="hero-bg" src="${bg}" alt="${escapeHtml(item.title)}" onerror="this.src='logo.png'" />
        <div class="hero-gradient"></div>
        <div class="hero-content">
          <div class="hero-badge">${escapeHtml(cfg.name)} • ${escapeHtml(item.mediaType === 'tv' ? 'Series' : 'Featured')}</div>
          <h1 class="hero-title">${escapeHtml(item.title)}</h1>
          <div class="hero-meta">
            ${item.year ? `<span>${escapeHtml(item.year)}</span>` : ''}
            ${item.rating ? `<span>★ ${escapeHtml(item.rating)}</span>` : ''}
            ${item.subtitle ? `<span>${escapeHtml(item.subtitle)}</span>` : ''}
          </div>
          <p class="hero-desc">${escapeHtml(item.overview || '')}</p>
          <div class="hero-actions">
            <button id="hero-play-btn" class="btn-primary focusable" tabindex="0">▶ Watch Now</button>
            <button id="hero-list-btn" class="btn-secondary focusable" tabindex="0">${isSaved ? '✓ In My List' : '+ My List'}</button>
          </div>
        </div>
        <div class="hero-dots">
          ${state.heroItems.slice(0, 6).map((_, i) => `<button class="hero-dot ${i === state.heroIndex ? 'active' : ''}" data-idx="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}
        </div>
      </div>
    `;
    qs('hero-play-btn').addEventListener('click', () => openModal(item));
    qs('hero-list-btn').addEventListener('click', () => toggleWatchlistItem(item));
    container.querySelectorAll('.hero-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        state.heroIndex = Number(dot.dataset.idx);
        renderHero();
      });
    });
  }

  function startHeroRotation() {
    if (state.heroTimer) clearInterval(state.heroTimer);
    state.heroTimer = setInterval(() => {
      if (state.tab === 'home' && qs('player-modal').classList.contains('hidden') && state.heroItems.length > 1) {
        state.heroIndex = (state.heroIndex + 1) % Math.min(state.heroItems.length, 6);
        renderHero();
      }
    }, 7000);
  }

  function renderCategoryPills() {
    const wrap = qs('category-pills');
    const cats = cfg.categories || [];
    wrap.innerHTML = '';
    cats.forEach((c) => {
      const btn = document.createElement('button');
      btn.className = 'pill-btn focusable' + (state.activeCategory === c.id ? ' active' : '');
      btn.textContent = c.label;
      btn.tabIndex = 0;
      btn.addEventListener('click', () => {
        state.activeCategory = c.id;
        renderCategoryPills();
        loadHomeRails();
      });
      wrap.appendChild(btn);
    });
  }

  async function loadHomeRails(retry = true) {
    const container = qs('rails-container');
    container.innerHTML = '<div style="padding:28px;color:#94a3b8;">Loading catalog...</div>';
    try {
      const rails = await cfg.fetchHomeRails(state.activeCategory);
      if ((!rails || !rails.some((r) => r.items && r.items.length)) && retry) {
        await new Promise((res) => setTimeout(res, 900));
        return loadHomeRails(false);
      }
      state.rails = rails;
      if (rails.length && rails[0].items.length && state.activeCategory === 'all') {
        state.heroItems = rails[0].items.slice(0, 6);
        state.heroIndex = 0;
        renderHero();
      }
      container.innerHTML = '';
      rails.forEach((rail) => {
        if (!rail.items || !rail.items.length) return;
        const sec = document.createElement('div');
        sec.className = 'rail';
        sec.innerHTML = `<div class="rail-header"><h2 class="rail-title">${escapeHtml(rail.title)}</h2></div>`;
        const track = document.createElement('div');
        track.className = 'rail-track';
        rail.items.forEach((item, idx) => {
          track.appendChild(createCard(item, rail.ranked ? idx + 1 : null));
        });
        sec.appendChild(track);
        container.appendChild(sec);
      });
    } catch (err) {
      if (retry) {
        await new Promise((res) => setTimeout(res, 900));
        return loadHomeRails(false);
      }
      container.innerHTML = `<div style="padding:28px;color:#f87171;">Failed to load data: ${escapeHtml(err.message || err)}<div style="margin-top:12px;"><button class="btn-primary focusable" type="button" onclick="App.reloadHome()">Retry Catalog</button></div></div>`;
    }
  }

  async function loadGrid(tab, reset = true) {
    if (reset) {
      state.gridTab = tab;
      state.gridPage = 1;
      qs('grid-results').innerHTML = '<div style="color:#94a3b8;">Loading...</div>';
    }
    qs('grid-title').textContent = tab === 'series' ? (cfg.seriesLabel || 'Series') : 'Movies';
    try {
      const res = await cfg.fetchGrid(tab, state.gridPage);
      if (reset) qs('grid-results').innerHTML = '';
      res.items.forEach((item) => qs('grid-results').appendChild(createCard(item)));
      qs('load-more-btn').style.display = res.hasMore ? 'inline-flex' : 'none';
    } catch (err) {
      qs('grid-results').innerHTML = `<div style="color:#f87171;">Error loading items.</div>`;
    }
  }

  let searchDebounce = null;
  function setupSearch() {
    const input = qs('search-input');
    input.addEventListener('input', () => {
      clearTimeout(searchDebounce);
      const q = input.value.trim();
      searchDebounce = setTimeout(async () => {
        const resEl = qs('search-results');
        if (!q) {
          resEl.innerHTML = '';
          return;
        }
        resEl.innerHTML = '<div style="color:#94a3b8;">Searching...</div>';
        try {
          const items = await cfg.search(q);
          resEl.innerHTML = items.length ? '' : '<div style="color:#94a3b8;">No results found.</div>';
          items.forEach((it) => resEl.appendChild(createCard(it)));
        } catch (e) {
          resEl.innerHTML = '<div style="color:#f87171;">Search failed.</div>';
        }
      }, 350);
    });
  }

  function renderMyList() {
    const el = qs('mylist-results');
    el.innerHTML = '';
    if (!state.watchlist.length) {
      el.innerHTML = '<div style="color:#94a3b8;">Your list is empty. Add titles using + My List.</div>';
      return;
    }
    state.watchlist.forEach((item) => el.appendChild(createCard(item)));
  }

  function renderSettings() {
    const panel = qs('settings-panel');
    panel.innerHTML = `
      <div class="setting-card">
        <h4>Default Streaming Server</h4>
        <p>Select preferred playback server for ${escapeHtml(cfg.name)}.</p>
        <select id="setting-server" class="select-input focusable">
          ${cfg.servers.map((s) => `<option value="${s.id}" ${s.id === state.currentServer ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
        </select>
      </div>
      ${cfg.languages ? `
      <div class="setting-card">
        <h4>Preferred Audio / Track</h4>
        <select id="setting-lang" class="select-input focusable">
          ${cfg.languages.map((l) => `<option value="${l.id}" ${l.id === state.currentLang ? 'selected' : ''}>${escapeHtml(l.label)}</option>`).join('')}
        </select>
      </div>` : ''}
      ${cfg.renderExtraSettings ? cfg.renderExtraSettings() : ''}
      <div class="setting-card">
        <h4>My List Data</h4>
        <p>${state.watchlist.length} saved item(s) on this device.</p>
        <button id="clear-list-btn" class="btn-secondary focusable">Clear My List</button>
      </div>
      <div class="setting-card">
        <h4>App Updates (Auto Check Enabled)</h4>
        <p id="setting-update-status">${escapeHtml(state.updateStatus)}</p>
        <div class="hero-actions">
          <button id="check-update-btn" class="btn-secondary focusable" type="button">Check for Updates</button>
          <button id="reload-page-btn" class="btn-secondary focusable" type="button" onclick="App.reloadPage()">Reload Page</button>
          ${state.updateDownloadUrl ? `<button class="btn-primary focusable" type="button" onclick="App.downloadAppUpdate(event)">Download in Browser</button>` : ''}
        </div>
      </div>
      <div class="setting-card">
        <h4>About</h4>
        <p>${escapeHtml(cfg.name)} v${APP_VERSION} • Source: ${escapeHtml(cfg.sourceDomain)}</p>
      </div>
    `;
    qs('check-update-btn').addEventListener('click', () => checkForUpdates(true));
    qs('setting-server').addEventListener('change', (e) => {
      state.currentServer = e.target.value;
      localStorage.setItem(STORAGE_SERVER_KEY, state.currentServer);
    });
    if (qs('setting-lang')) {
      qs('setting-lang').addEventListener('change', (e) => {
        state.currentLang = e.target.value;
        localStorage.setItem(STORAGE_LANG_KEY, state.currentLang);
      });
    }
    qs('clear-list-btn').addEventListener('click', () => {
      state.watchlist = [];
      saveWatchlist();
      renderSettings();
    });
    if (cfg.bindExtraSettings) cfg.bindExtraSettings();
  }

  function navigate(tab) {
    state.tab = tab;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    if (tab === 'home') {
      qs('view-home').classList.add('active');
    } else if (tab === 'search') {
      qs('view-search').classList.add('active');
      setTimeout(() => qs('search-input').focus(), 100);
    } else if (tab === 'series' || tab === 'movies') {
      qs('view-grid').classList.add('active');
      loadGrid(tab, true);
    } else if (tab === 'mylist') {
      qs('view-mylist').classList.add('active');
      renderMyList();
    } else if (tab === 'settings') {
      qs('view-settings').classList.add('active');
      renderSettings();
    }
  }

  function updateModalWatchlistBtn() {
    const btn = qs('modal-watchlist-btn');
    if (!state.currentItem) return;
    btn.textContent = inWatchlist(state.currentItem.id) ? '✓ In My List' : '+ My List';
  }

  function renderServerList() {
    const el = qs('server-list');
    el.innerHTML = '';
    cfg.servers.forEach((srv) => {
      const btn = document.createElement('button');
      btn.className = 'pill-btn focusable' + (state.currentServer === srv.id ? ' active' : '');
      btn.textContent = srv.label;
      btn.addEventListener('click', () => {
        state.currentServer = srv.id;
        localStorage.setItem(STORAGE_SERVER_KEY, srv.id);
        renderServerList();
        loadPlayerFrame();
      });
      el.appendChild(btn);
    });
  }

  function renderLangList() {
    const group = qs('lang-group');
    const el = qs('lang-list');
    if (!cfg.languages) {
      group.style.display = 'none';
      return;
    }
    group.style.display = 'flex';
    el.innerHTML = '';
    cfg.languages.forEach((lang) => {
      const btn = document.createElement('button');
      btn.className = 'pill-btn focusable' + (state.currentLang === lang.id ? ' active' : '');
      btn.textContent = lang.label;
      btn.addEventListener('click', () => {
        state.currentLang = lang.id;
        localStorage.setItem(STORAGE_LANG_KEY, lang.id);
        renderLangList();
        loadPlayerFrame();
      });
      el.appendChild(btn);
    });
  }

  async function renderEpisodeControls(item) {
    const wrap = qs('episode-controls');
    if (item.mediaType !== 'tv' && !item.episodes) {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';
    const seasonSelect = qs('season-select');
    const epList = qs('episode-list');
    const details = cfg.fetchSeriesDetails ? await cfg.fetchSeriesDetails(item) : { seasons: [{ season_number: 1, episode_count: item.episodes || 12 }] };
    const seasons = details.seasons && details.seasons.length ? details.seasons : [{ season_number: 1, episode_count: item.episodes || 12 }];

    seasonSelect.innerHTML = seasons.map((s) => `<option value="${s.season_number}">Season ${s.season_number}</option>`).join('');
    seasonSelect.value = String(state.currentSeason);

    const drawEpisodes = (sNum) => {
      const found = seasons.find((s) => Number(s.season_number) === Number(sNum)) || seasons[0];
      const count = Math.min(found.episode_count || 12, 100);
      epList.innerHTML = '';
      for (let i = 1; i <= count; i++) {
        const b = document.createElement('button');
        b.className = 'ep-btn focusable' + (state.currentEpisode === i ? ' active' : '');
        b.textContent = `Ep ${i}`;
        b.addEventListener('click', () => {
          state.currentEpisode = i;
          drawEpisodes(sNum);
          loadPlayerFrame();
        });
        epList.appendChild(b);
      }
    };

    seasonSelect.onchange = () => {
      state.currentSeason = Number(seasonSelect.value);
      state.currentEpisode = 1;
      drawEpisodes(state.currentSeason);
      loadPlayerFrame();
    };
    drawEpisodes(state.currentSeason);
  }

  async function loadPlayerFrame() {
    if (!state.currentItem) return;
    const iframe = qs('player-iframe');
    const video = qs('player-video');
    const loader = qs('player-loading');
    loader.classList.remove('hidden');

    let resolved;
    if (typeof cfg.resolveStream === 'function') {
      resolved = await cfg.resolveStream(state.currentItem, state.currentServer, state.currentSeason, state.currentEpisode, state.currentLang);
    } else {
      resolved = {
        kind: 'iframe',
        url: cfg.getStreamUrl(state.currentItem, state.currentServer, state.currentSeason, state.currentEpisode, state.currentLang),
      };
    }
    state.currentStreamUrl = (resolved && resolved.url) ? resolved.url : '';

    if (resolved && resolved.kind === 'video' && video) {
      iframe.classList.add('hidden');
      iframe.src = 'about:blank';
      video.classList.remove('hidden');
      video.src = resolved.url;
      const hideLoader = () => loader.classList.add('hidden');
      video.onloadedmetadata = hideLoader;
      video.onloadeddata = hideLoader;
      video.oncanplay = hideLoader;
      video.onplaying = hideLoader;
      video.ontimeupdate = hideLoader;
      video.onerror = () => {
        // Fallback to Archive.org embed iframe if direct video fails
        video.classList.add('hidden');
        video.pause();
        video.removeAttribute('src');
        iframe.classList.remove('hidden');
        const fallbackUrl = cfg.getStreamUrl(state.currentItem, 'archive_embed', state.currentSeason, state.currentEpisode, state.currentLang);
        state.currentStreamUrl = fallbackUrl;
        iframe.src = fallbackUrl;
        loader.classList.add('hidden');
      };
      video.play().catch(() => {});
      setTimeout(hideLoader, 2200);
    } else {
      if (video) {
        video.classList.add('hidden');
        video.pause();
        video.removeAttribute('src');
      }
      iframe.classList.remove('hidden');
      iframe.referrerPolicy = state.currentServer === 'embedwave' ? 'no-referrer' : 'no-referrer-when-downgrade';
      iframe.src = resolved.url;
      iframe.onload = () => loader.classList.add('hidden');
      setTimeout(() => loader.classList.add('hidden'), 2800);
    }
  }

  function toggleFullscreen() {
    const stage = qs('player-stage');
    if (!stage) return;
    const video = qs('player-video');
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (state.isFullscreen || stage.classList.contains('is-fullscreen')) {
      state.isFullscreen = false;
      stage.classList.remove('is-fullscreen');
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (fsEl && exit) try { exit.call(document); } catch (e) {}
      return;
    }
    state.isFullscreen = true;
    stage.classList.add('is-fullscreen');
    if (video && !video.classList.contains('hidden') && typeof video.webkitEnterFullscreen === 'function') {
      try { video.webkitEnterFullscreen(); return; } catch (e) {}
    }
    const req = stage.requestFullscreen || stage.webkitRequestFullscreen;
    if (req) {
      try {
        const p = req.call(stage);
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    }
  }

  async function openModal(item) {
    state.currentItem = item;
    state.currentSeason = 1;
    state.currentEpisode = 1;
    qs('modal-title').textContent = item.title;
    qs('modal-meta').textContent = [item.year, item.rating ? `★ ${item.rating}` : '', item.subtitle].filter(Boolean).join(' • ');
    qs('modal-overview').textContent = item.overview || '';
    updateModalWatchlistBtn();
    renderServerList();
    renderLangList();
    qs('player-modal').classList.remove('hidden');
    qs('modal-fullscreen-btn').focus();
    loadPlayerFrame();
    await renderEpisodeControls(item);
  }

  function closeModal() {
    const stage = qs('player-stage');
    state.isFullscreen = false;
    if (stage) stage.classList.remove('is-fullscreen');
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) try { exit.call(document); } catch (e) {}
    }
    qs('player-modal').classList.add('hidden');
    qs('player-iframe').src = 'about:blank';
    const video = qs('player-video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }

  function handleBackNavigation() {
    const gate = qs('age-gate');
    if (gate && !gate.classList.contains('hidden')) return 'EXIT';
    const stage = qs('player-stage');
    if (state.isFullscreen || (stage && stage.classList.contains('is-fullscreen'))) {
      toggleFullscreen();
      return 'HANDLED';
    }
    if (!qs('player-modal').classList.contains('hidden')) {
      closeModal();
      return 'HANDLED';
    }
    if (state.tab !== 'home') {
      navigate('home');
      return 'HANDLED';
    }
    return 'EXIT';
  }

  // Android TV D-Pad Spatial Navigation & Media Remote Keys
  function setupDpadNavigation() {
    document.addEventListener('fullscreenchange', () => {
      const stage = qs('player-stage');
      const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      state.isFullscreen = active;
      if (!active && stage) stage.classList.remove('is-fullscreen');
    });
    document.addEventListener('keydown', (e) => {
      const modalOpen = !qs('player-modal').classList.contains('hidden');
      if ((e.key === 'f' || e.key === 'F') && modalOpen && !(document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName))) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (e.key === 'Escape' || e.key === 'Backspace') {
        if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
        if (handleBackNavigation() === 'HANDLED') {
          e.preventDefault();
          return;
        }
      }

      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      if (document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;

      const ageGate = qs('age-gate');
      const ageGateOpen = ageGate && !ageGate.classList.contains('hidden');
      const focusables = Array.from(document.querySelectorAll('.focusable')).filter((el) => {
        if (el.offsetParent === null || el.disabled) return false;
        if (ageGateOpen && !ageGate.contains(el)) return false;
        if (modalOpen && !qs('player-modal').contains(el)) return false;
        return true;
      });
      if (!focusables.length) return;

      const cur = document.activeElement && focusables.includes(document.activeElement) ? document.activeElement : focusables[0];
      const cr = cur.getBoundingClientRect();
      const cx = cr.left + cr.width / 2;
      const cy = cr.top + cr.height / 2;

      let best = null;
      let bestScore = Infinity;

      for (const el of focusables) {
        if (el === cur) continue;
        const r = el.getBoundingClientRect();
        const ex = r.left + r.width / 2;
        const ey = r.top + r.height / 2;
        const dx = ex - cx;
        const dy = ey - cy;

        if (e.key === 'ArrowRight' && dx <= 8) continue;
        if (e.key === 'ArrowLeft' && dx >= -8) continue;
        if (e.key === 'ArrowDown' && dy <= 8) continue;
        if (e.key === 'ArrowUp' && dy >= -8) continue;

        const primary = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? Math.abs(dx) : Math.abs(dy);
        const secondary = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? Math.abs(dy) : Math.abs(dx);
        const score = primary + secondary * 2.5;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }

      if (best) {
        e.preventDefault();
        best.focus({ preventScroll: false });
        best.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
  }

  window.__capToggleFullscreen = toggleFullscreen;
  window.__capHandleBack = handleBackNavigation;
  window.__capMediaKey = (keyCode) => {
    const v = qs('player-video');
    if (!v || v.classList.contains('hidden')) return;
    if (keyCode === 85) { v.paused ? v.play() : v.pause(); }
    else if (keyCode === 126) { v.play(); }
    else if (keyCode === 127) { v.pause(); }
    else if (keyCode === 90) { v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); }
    else if (keyCode === 89) { v.currentTime = Math.max(0, v.currentTime - 10); }
  };

  let tvStarted = false;

  function startTvApp() {
    if (tvStarted) return;
    tvStarted = true;
    loadHomeRails().finally(hideSplash);
    setTimeout(hideSplash, 1100);
    startHeroRotation();
    setTimeout(() => checkForUpdates(false), 1800);
  }

  function onAgeGateToggle(checked) {
    const btn = qs('age-gate-continue');
    if (!btn) return;
    btn.disabled = !checked;
    if (checked) btn.focus();
  }

  function confirmAgeGate() {
    const cb = qs('age-gate-checkbox');
    if (!cb || !cb.checked) return;
    try { localStorage.setItem(AGE_GATE_KEY, 'true'); } catch (e) {}
    const gate = qs('age-gate');
    if (gate) gate.classList.add('hidden');
    startTvApp();
  }

  function exitAppFromAgeGate() {
    if (window.AndroidUpdater && typeof window.AndroidUpdater.exitApp === 'function') {
      window.AndroidUpdater.exitApp();
    }
  }

  function downloadAppUpdate(e) {
    if (e && e.preventDefault) e.preventDefault();
    const url = toDirectDownloadUrl(state.updateDownloadUrl || `https://raw.githubusercontent.com/${cfg.githubRepo}/main/Anime4All-android-tv.apk`);
    if (window.AndroidUpdater && typeof window.AndroidUpdater.openUpdateUrl === 'function') {
      window.AndroidUpdater.openUpdateUrl(url);
      return false;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    return false;
  }

  function reloadPage() {
    if (window.AndroidUpdater && typeof window.AndroidUpdater.reloadPage === 'function') {
      window.AndroidUpdater.reloadPage();
      return;
    }
    window.location.reload();
  }

  window.App = {
    navigate,
    closeModal,
    toggleFullscreen,
    onAgeGateToggle,
    confirmAgeGate,
    exitAppFromAgeGate,
    downloadAppUpdate,
    reloadPage,
    openExternalPlayer: () => {
      if (state.currentStreamUrl) window.open(state.currentStreamUrl, '_blank', 'noopener,noreferrer');
    },
    reloadHome: () => loadHomeRails(true),
    checkForUpdates,
    dismissUpdateBanner: () => {
      const b = qs('update-banner');
      if (b) b.classList.add('hidden');
    },
    toggleModalWatchlist: () => toggleWatchlistItem(state.currentItem),
    clearSearch: () => {
      qs('search-input').value = '';
      qs('search-results').innerHTML = '';
    },
    loadMoreGrid: () => {
      state.gridPage += 1;
      loadGrid(state.gridTab, false);
    },
  };

  document.addEventListener('DOMContentLoaded', () => {
    initBranding();
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.tab));
    });
    setupSearch();
    setupDpadNavigation();
    renderCategoryPills();
    const checkLabel = document.querySelector('.age-gate-check');
    if (checkLabel) {
      checkLabel.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const cb = qs('age-gate-checkbox');
          if (cb) {
            cb.checked = !cb.checked;
            onAgeGateToggle(cb.checked);
          }
        }
      });
    }
    let verified = false;
    try { verified = localStorage.getItem(AGE_GATE_KEY) === 'true'; } catch (e) {}
    if (verified) {
      startTvApp();
    } else {
      hideSplash();
      const gate = qs('age-gate');
      if (gate) gate.classList.remove('hidden');
      if (checkLabel) setTimeout(() => checkLabel.focus(), 100);
    }
  });
})();
