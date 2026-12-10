(function () {
  if (window.__capTvBridgeLoaded) return;
  window.__capTvBridgeLoaded = true;

  var style = document.createElement('style');
  style.textContent = [
    'html, body { max-width: 100vw; overflow-x: hidden; -webkit-tap-highlight-color: transparent; }',
    'body { padding-top: env(safe-area-inset-top); padding-bottom: env(safe-area-inset-bottom); padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }',
    '.h-scroller, [class*="overflow-x-auto"] { -webkit-overflow-scrolling: touch; scroll-behavior: smooth; }',
    'a:focus, button:focus, input:focus, select:focus, [tabindex]:focus, [onclick]:focus {',
    '  outline: 3px solid #38bdf8 !important;',
    '  outline-offset: 2px !important;',
    '  box-shadow: 0 0 20px rgba(56, 189, 248, 0.65) !important;',
    '  z-index: 30;',
    '}',
    '/* JioHotstar-style adaptive sizing across Phone, Tablet, Android TV, and 4K */',
    '@media (max-width: 639px) {',
    '  .hero-slider, #billboard-hero { min-height: 44vh; }',
    '  .h-scroller > *, [class*="overflow-x-auto"] > [onclick] { min-width: 122px; }',
    '}',
    '@media (min-width: 640px) and (max-width: 1023px) {',
    '  main, header, #curated-shelves-container, #ott-rails-feed { padding-left: max(16px, env(safe-area-inset-left)); padding-right: max(16px, env(safe-area-inset-right)); }',
    '}',
    '@media (min-width: 1024px) {',
    '  html { font-size: clamp(15px, 1.05vw, 20px); }',
    '  #header > div, #curated-shelves-container, #ott-rails-feed, #main-content { padding-left: clamp(20px, 2.5vw, 48px); padding-right: clamp(20px, 2.5vw, 48px); }',
    '}',
    ':fullscreen, :-webkit-full-screen { width: 100vw !important; height: 100dvh !important; background: #000 !important; }',
    ':fullscreen iframe, :-webkit-full-screen iframe, :fullscreen video, :-webkit-full-screen video { width: 100% !important; height: 100% !important; }',
  ].join('\n');
  document.head.appendChild(style);

  function markFocusables() {
    var nodes = document.querySelectorAll('a, button, input, select, [onclick]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el.hasAttribute('tabindex') && !el.disabled) {
        el.setAttribute('tabindex', '0');
      }
    }
  }

  function injectPlayerFullscreenButtons() {
    var animeBar = document.querySelector('#video-player-container button[onclick*="toggleTheaterMode"]');
    if (animeBar && animeBar.parentElement && !document.getElementById('cap-anime-fs-btn')) {
      var btn = document.createElement('button');
      btn.id = 'cap-anime-fs-btn';
      btn.type = 'button';
      btn.title = 'Fullscreen';
      btn.className = 'p-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-200 hover:text-white transition-all active:scale-95';
      btn.innerHTML = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
      btn.onclick = function () { window.__capToggleFullscreen(); };
      animeBar.parentElement.appendChild(btn);
    }

    var retroBar = document.getElementById('player-mode-embed');
    if (retroBar && retroBar.parentElement && !document.getElementById('cap-retro-fs-btn')) {
      var rbtn = document.createElement('button');
      rbtn.id = 'cap-retro-fs-btn';
      rbtn.type = 'button';
      rbtn.textContent = 'Fullscreen';
      rbtn.className = 'px-2.5 py-1 rounded-lg bg-gray-800 text-white hover:bg-red-600 transition-all ml-1';
      rbtn.onclick = function () { window.__capToggleFullscreen(); };
      retroBar.parentElement.appendChild(rbtn);
    }
  }

  window.__capToggleFullscreen = function () {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document);
      return;
    }
    if (typeof window.toggleFullScreen === 'function') {
      window.toggleFullScreen();
      return;
    }
    var target =
      document.getElementById('main-video-player') ||
      document.getElementById('player-frame') ||
      document.getElementById('video-player-container') ||
      document.getElementById('details-player-container') ||
      document.getElementById('player-wrapper');
    if (target) {
      var req = target.requestFullscreen || target.webkitRequestFullscreen;
      if (req) {
        try {
          var p = req.call(target);
          if (p && p.catch) p.catch(function () {
            if (typeof target.webkitEnterFullscreen === 'function') target.webkitEnterFullscreen();
          });
          return;
        } catch (e) {}
      }
      if (typeof target.webkitEnterFullscreen === 'function') {
        target.webkitEnterFullscreen();
      }
    }
  };

  window.__capMediaKey = function (keyCode) {
    var v = document.querySelector('video');
    if (v) {
      if (keyCode === 85) { if (v.paused) v.play(); else v.pause(); return true; }
      if (keyCode === 126) { v.play(); return true; }
      if (keyCode === 127) { v.pause(); return true; }
      if (keyCode === 90) { v.currentTime += 10; return true; }
      if (keyCode === 89) { v.currentTime = Math.max(0, v.currentTime - 10); return true; }
    }
    return false;
  };

  window.__capHandleBack = function () {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      var exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) exit.call(document);
      return 'HANDLED';
    }
    var pw = document.getElementById('player-wrapper');
    if (pw && pw.classList.contains('pseudo-fullscreen') && typeof window.toggleFullScreen === 'function') {
      window.toggleFullScreen();
      return 'HANDLED';
    }
    var owSettings = document.getElementById('settings-modal');
    if (owSettings && !owSettings.classList.contains('hidden') && typeof window.toggleSettingsModal === 'function') {
      window.toggleSettingsModal();
      return 'HANDLED';
    }
    var dv = document.getElementById('details-view');
    if (dv && !dv.classList.contains('hidden')) {
      if (typeof window.closeDetailsView === 'function') { window.closeDetailsView(); return 'HANDLED'; }
      if (typeof window.goBackUI === 'function') { window.goBackUI(); return 'HANDLED'; }
    }
    var owGrid = document.getElementById('grid-view-container');
    if (owGrid && !owGrid.classList.contains('hidden') && typeof window.exitSectionGrid === 'function') {
      window.exitSectionGrid();
      return 'HANDLED';
    }
    for (var mId of ['trailer-modal', 'shortcuts-modal', 'confirm-modal']) {
      var m = document.getElementById(mId);
      if (m && !m.classList.contains('hidden') && window.getComputedStyle(m).display !== 'none') {
        var closeBtn = m.querySelector('button');
        if (closeBtn) closeBtn.click();
        return 'HANDLED';
      }
    }
    var animePlayer = document.getElementById('video-player-section');
    if (animePlayer && animePlayer.offsetParent !== null) {
      window.history.back();
      return 'HANDLED';
    }
    return 'EXIT';
  };

  function getFocusables() {
    markFocusables();
    var nodes = document.querySelectorAll('a, button, input, select, [tabindex], [onclick]');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.disabled) continue;
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      var cs = window.getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      list.push(el);
    }
    return list;
  }

  document.addEventListener('keydown', function (e) {
    var active = document.activeElement;
    var isInput = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');

    if ((e.key === 'f' || e.key === 'F') && !isInput) {
      if (document.getElementById('player-wrapper') || document.getElementById('video-player-container') || document.getElementById('details-player-container')) {
        e.preventDefault();
        window.__capToggleFullscreen();
        return;
      }
    }

    if (e.key === 'Enter' && active && !isInput && active.tagName !== 'A' && active.tagName !== 'BUTTON') {
      e.preventDefault();
      active.click();
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.key) === -1) return;
    if (isInput && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;

    var focusables = getFocusables();
    if (!focusables.length) return;

    var cur = (active && focusables.indexOf(active) !== -1) ? active : focusables[0];
    var cr = cur.getBoundingClientRect();
    var cx = cr.left + cr.width / 2;
    var cy = cr.top + cr.height / 2;

    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < focusables.length; i++) {
      var el = focusables[i];
      if (el === cur) continue;
      var r = el.getBoundingClientRect();
      var ex = r.left + r.width / 2;
      var ey = r.top + r.height / 2;
      var dx = ex - cx;
      var dy = ey - cy;

      if (e.key === 'ArrowRight' && dx <= 6) continue;
      if (e.key === 'ArrowLeft' && dx >= -6) continue;
      if (e.key === 'ArrowDown' && dy <= 6) continue;
      if (e.key === 'ArrowUp' && dy >= -6) continue;

      var primary = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? Math.abs(dx) : Math.abs(dy);
      var secondary = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? Math.abs(dy) : Math.abs(dx);
      var score = primary + secondary * 2.5;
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

  document.addEventListener('DOMContentLoaded', function () {
    markFocusables();
    injectPlayerFullscreenButtons();
    var obs = new MutationObserver(function () {
      markFocusables();
      injectPlayerFullscreenButtons();
    });
    obs.observe(document.body, { childList: true, subtree: true });
  });
})();
