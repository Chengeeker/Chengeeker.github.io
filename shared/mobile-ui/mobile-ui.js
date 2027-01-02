/*
 * Butterfly Mobile UI Enhancement (shared across / and /game/)
 * - PJAX-safe capture-phase Back button (popstate) stack for sidebar, TOC, search, glass panel
 * - Real-time finger-tracking swipe-right-to-close on sidebar drawer
 * - Immediate drawer close + top progress bar + PJAX HTML memory cache + drawer-open prefetching
 * - Active route highlight & mobile TOC backdrop mask
 */

(() => {
  'use strict';

  const SENTINEL_FLAG = '__muiOverlay';
  const CACHE_TTL_MS = 5 * 60 * 1000;
  const CACHE_MAX = 16;

  const isMobileViewport = () =>
    window.innerWidth <= 900 ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

  const normalizePath = rawPath => {
    let p = rawPath || '/';
    p = p.replace(/\/index\.html?$/i, '/');
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p || '/';
  };

  const canPrefetch = () => {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return true;
    if (conn.saveData) return false;
    if (typeof conn.effectiveType === 'string' && conn.effectiveType.includes('2g')) return false;
    return true;
  };

  /* ---------- 1. Top Navigation Progress Bar ---------- */

  const progress = (() => {
    let el = null;
    let bar = null;
    let timer = null;
    let value = 0;

    function ensure() {
      if (el && el.isConnected) return;
      el = document.createElement('div');
      el.id = 'mui-progress';
      el.className = 'mui-progress';
      el.setAttribute('aria-hidden', 'true');
      bar = document.createElement('div');
      bar.className = 'mui-progress-bar';
      el.appendChild(bar);
      document.body.appendChild(el);
    }

    function set(v) {
      value = Math.min(Math.max(v, 0), 1);
      if (bar) bar.style.transform = `scaleX(${value})`;
    }

    function start() {
      ensure();
      clearTimeout(timer);
      el.classList.add('is-active');
      set(0.16);
      const tick = () => {
        if (value >= 0.88) return;
        const step = (0.9 - value) * 0.18;
        set(value + Math.max(step, 0.02));
        timer = setTimeout(tick, 180);
      };
      timer = setTimeout(tick, 120);
    }

    function done() {
      if (!el) return;
      clearTimeout(timer);
      set(1);
      timer = setTimeout(() => {
        el.classList.remove('is-active');
        setTimeout(() => {
          if (!el.classList.contains('is-active')) set(0);
        }, 220);
      }, 160);
    }

    return { start, done };
  })();

  /* ---------- 2. PJAX-Safe History Overlay Stack ---------- */

  const overlayStack = [];
  const lockIds = new Set();
  let programmaticPops = 0;
  let postPopQueue = [];
  let safetyTimer = null;

  function syncScrollLock() {
    document.documentElement.classList.toggle('mui-scroll-lock', lockIds.size > 0);
  }

  function flushPostPopQueue() {
    clearTimeout(safetyTimer);
    safetyTimer = null;
    const queue = postPopQueue.slice();
    postPopQueue = [];
    queue.forEach(fn => {
      try {
        fn();
      } catch {
        // ignore callback errors
      }
    });
  }

  function handlePopState(e) {
    if (programmaticPops > 0) {
      programmaticPops -= 1;
      e.stopImmediatePropagation();
      if (programmaticPops === 0) {
        flushPostPopQueue();
      }
      return;
    }

    if (overlayStack.length > 0) {
      e.stopImmediatePropagation();
      const top = overlayStack.pop();
      lockIds.delete(top.id);
      syncScrollLock();
      if (typeof top.closeFn === 'function') {
        top.closeFn({ fromPopState: true });
      }
    }
  }

  // Capture phase so this runs BEFORE pjax.min.js's bubble-phase popstate listener
  window.addEventListener('popstate', handlePopState, true);

  const OverlayStack = {
    has(id) {
      return overlayStack.some(item => item.id === id);
    },

    push(id, closeFn, lockScroll = false) {
      if (lockScroll) {
        lockIds.add(id);
        syncScrollLock();
      }
      if (this.has(id)) return;

      let pushedHistory = false;
      if (isMobileViewport()) {
        try {
          const baseState = window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : { url: window.location.href, title: document.title };
          const sentinel = Object.assign({}, baseState, { [SENTINEL_FLAG]: id });
          window.history.pushState(sentinel, document.title, window.location.href);
          pushedHistory = true;
        } catch {
          pushedHistory = false;
        }
      }
      overlayStack.push({ id, closeFn, pushedHistory });
    },

    close(id, opts = {}) {
      const fromPopState = Boolean(opts.fromPopState);
      const deferNav = typeof opts.deferNav === 'function' ? opts.deferNav : null;

      lockIds.delete(id);
      syncScrollLock();

      const idx = overlayStack.findIndex(item => item.id === id);
      if (idx === -1) {
        if (deferNav) deferNav();
        return;
      }

      const [entry] = overlayStack.splice(idx, 1);

      if (fromPopState || !entry.pushedHistory) {
        if (deferNav) deferNav();
        return;
      }

      // Only call history.back() if the current top of browser history is our sentinel
      if (window.history.state && window.history.state[SENTINEL_FLAG] === id) {
        programmaticPops += 1;
        if (deferNav) postPopQueue.push(deferNav);
        clearTimeout(safetyTimer);
        safetyTimer = setTimeout(() => {
          programmaticPops = 0;
          flushPostPopQueue();
        }, 90);
        try {
          window.history.back();
        } catch {
          programmaticPops = 0;
          flushPostPopQueue();
        }
      } else if (deferNav) {
        deferNav();
      }
    }
  };

  /* ---------- 3. PJAX HTML Memory Cache & Prefetching ---------- */

  const htmlCache = new Map(); // url -> { text, ts }
  const inFlight = new Map();  // url -> Promise<string|null>
  const prefetchedDocs = new Set();

  function cacheKey(url) {
    try {
      const u = new URL(url, window.location.href);
      u.hash = '';
      return u.href;
    } catch {
      return url;
    }
  }

  function cacheGet(url) {
    const key = cacheKey(url);
    const hit = htmlCache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.ts > CACHE_TTL_MS) {
      htmlCache.delete(key);
      return null;
    }
    return hit.text;
  }

  function cacheSet(url, text) {
    if (typeof text !== 'string' || !text) return;
    const key = cacheKey(url);
    if (htmlCache.has(key)) htmlCache.delete(key);
    htmlCache.set(key, { text, ts: Date.now() });
    if (htmlCache.size > CACHE_MAX) {
      const oldest = htmlCache.keys().next().value;
      htmlCache.delete(oldest);
    }
  }

  function fetchIntoCache(url) {
    const key = cacheKey(url);
    if (cacheGet(key) !== null) return Promise.resolve(cacheGet(key));
    if (inFlight.has(key)) return inFlight.get(key);

    const p = fetch(key, {
      method: 'GET',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        'X-PJAX': 'true'
      }
    })
      .then(res => (res.ok ? res.text() : null))
      .then(text => {
        if (text) cacheSet(key, text);
        return text;
      })
      .catch(() => null)
      .finally(() => {
        inFlight.delete(key);
      });

    inFlight.set(key, p);
    return p;
  }

  function prefetchDocLink(href) {
    if (prefetchedDocs.has(href)) return;
    prefetchedDocs.add(href);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = href;
    document.head.appendChild(link);
  }

  function isPjaxLink(anchor) {
    if (!window.pjax || !window.pjax.options || !window.pjax.options.elements) return false;
    try {
      return anchor.matches(window.pjax.options.elements);
    } catch {
      return false;
    }
  }

  function prefetchSidebarLinks() {
    if (!canPrefetch()) return;
    const sidebar = document.getElementById('sidebar-menus');
    if (!sidebar) return;

    const current = cacheKey(window.location.href);
    const links = sidebar.querySelectorAll('.menus_items a[href], .site-data a[href]');
    links.forEach(a => {
      if (a.target === '_blank') return;
      let parsed;
      try {
        parsed = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (parsed.origin !== window.location.origin) return;
      const targetKey = cacheKey(parsed.href);
      if (targetKey === current) return;

      if (isPjaxLink(a)) {
        fetchIntoCache(targetKey);
      } else {
        prefetchDocLink(targetKey);
      }
    });
  }

  function patchPjaxCache() {
    const pjax = window.pjax;
    if (!pjax || pjax.__muiCachePatched || typeof pjax.doRequest !== 'function') return;
    pjax.__muiCachePatched = true;

    const origDoRequest = pjax.doRequest.bind(pjax);
    pjax.doRequest = function (location, options, callback) {
      const reqOpts = (options && options.requestOptions) || {};
      const method = (reqOpts.requestMethod || 'GET').toUpperCase();
      if (method !== 'GET' || reqOpts.formData || (reqOpts.requestParams && reqOpts.requestParams.length)) {
        return origDoRequest(location, options, callback);
      }

      const key = cacheKey(location);
      const cached = cacheGet(key);
      if (cached !== null) {
        const fakeReq = {
          status: 200,
          readyState: 4,
          responseText: cached,
          responseURL: location,
          getResponseHeader: () => null,
          abort: () => {}
        };
        Promise.resolve().then(() => callback(cached, fakeReq, location, options));
        return fakeReq;
      }

      const pending = inFlight.get(key);
      if (pending) {
        let aborted = false;
        let fallbackReq = null;
        const proxyReq = {
          status: 0,
          readyState: 1,
          responseURL: location,
          getResponseHeader: () => null,
          abort: () => {
            aborted = true;
            if (fallbackReq && typeof fallbackReq.abort === 'function') fallbackReq.abort();
          }
        };
        pending.then(text => {
          if (aborted) return;
          if (text) {
            proxyReq.status = 200;
            proxyReq.readyState = 4;
            proxyReq.responseText = text;
            callback(text, proxyReq, location, options);
          } else {
            fallbackReq = origDoRequest(location, options, (responseText, request, href, opts) => {
              if (aborted) return;
              if (responseText && request && request.status === 200) {
                cacheSet(request.responseURL || href || location, responseText);
              }
              callback(responseText, request, href, opts);
            });
          }
        });
        return proxyReq;
      }

      return origDoRequest(location, options, (responseText, request, href, opts) => {
        if (responseText && request && request.status === 200) {
          cacheSet(request.responseURL || href || location, responseText);
        }
        callback(responseText, request, href, opts);
      });
    };
  }

  function ensurePjaxPatched() {
    if (window.pjax) {
      patchPjaxCache();
      return;
    }
    let attempts = 0;
    const retry = () => {
      if (window.pjax) {
        patchPjaxCache();
        return;
      }
      if (++attempts < 25) setTimeout(retry, 80);
    };
    setTimeout(retry, 0);
  }

  /* ---------- 4. Sidebar Drawer Controller & Swipe Gesture ---------- */

  let sidebarOpen = false;

  function getSidebarEls() {
    return {
      drawer: document.getElementById('sidebar-menus'),
      mask: document.getElementById('menu-mask'),
      toggle: document.getElementById('toggle-menu')
    };
  }

  function ensureDrawerHeader() {
    const { drawer } = getSidebarEls();
    if (!drawer || drawer.querySelector('.mui-drawer-header')) return;

    const header = document.createElement('div');
    header.className = 'mui-drawer-header';

    const hint = document.createElement('span');
    hint.className = 'mui-drawer-hint';
    hint.textContent = '右滑关闭';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mui-drawer-close';
    closeBtn.setAttribute('aria-label', '关闭侧边栏');
    closeBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    closeBtn.addEventListener('click', () => closeSidebar());

    header.appendChild(hint);
    header.appendChild(closeBtn);
    drawer.insertBefore(header, drawer.firstChild);
  }

  function markActiveSidebarLink() {
    const { drawer } = getSidebarEls();
    if (!drawer) return;
    const cur = normalizePath(window.location.pathname);

    drawer.querySelectorAll('.menus_items a.site-page').forEach(link => {
      let target;
      try {
        target = new URL(link.href, window.location.href);
      } catch {
        link.classList.remove('mui-active');
        link.removeAttribute('aria-current');
        return;
      }
      const match = target.origin === window.location.origin && normalizePath(target.pathname) === cur;
      link.classList.toggle('mui-active', match);
      if (match) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function clearDragStyles(drawer, mask) {
    if (drawer) {
      drawer.classList.remove('is-dragging');
      drawer.style.transform = '';
    }
    if (mask) {
      mask.classList.remove('is-dragging');
      mask.style.opacity = '';
    }
  }

  function openSidebar() {
    const { drawer, mask, toggle } = getSidebarEls();
    if (!drawer || !mask) return;
    ensureDrawerHeader();
    clearDragStyles(drawer, mask);

    sidebarOpen = true;
    mask.style.display = '';
    mask.style.animation = '';
    mask.classList.add('mui-mask-open');
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    if (toggle) toggle.setAttribute('aria-expanded', 'true');

    OverlayStack.push('sidebar', opts => closeSidebar(opts), true);
    prefetchSidebarLinks();
  }

  function closeSidebar(opts = {}) {
    const { drawer, mask, toggle } = getSidebarEls();
    sidebarOpen = false;

    if (drawer) {
      clearDragStyles(drawer, mask);
      drawer.classList.remove('open');
      drawer.setAttribute('aria-hidden', 'true');
    }
    if (mask) {
      mask.classList.remove('mui-mask-open');
      mask.style.opacity = '';
      mask.style.animation = '';
    }
    if (toggle) toggle.setAttribute('aria-expanded', 'false');

    OverlayStack.close('sidebar', opts);
  }

  function bindSwipeGesture() {
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTime = 0;
    let dragX = 0;
    let velocity = 0;
    let tracking = false;
    let locking = false;
    let drawerWidth = 280;

    const onStart = e => {
      if (!sidebarOpen || e.touches.length !== 1) return;
      const { drawer, mask } = getSidebarEls();
      if (!drawer || !mask) return;
      if (!drawer.contains(e.target) && e.target !== mask) return;

      const t = e.touches[0];
      startX = lastX = t.clientX;
      startY = t.clientY;
      lastTime = performance.now();
      dragX = 0;
      velocity = 0;
      tracking = true;
      locking = false;
      drawerWidth = drawer.getBoundingClientRect().width || 280;
    };

    const onMove = e => {
      if (!tracking || !sidebarOpen || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (!locking) {
        if (Math.hypot(dx, dy) < 8) return;
        if (dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          locking = true;
          const { drawer, mask } = getSidebarEls();
          if (drawer) drawer.classList.add('is-dragging');
          if (mask) mask.classList.add('is-dragging');
        } else {
          tracking = false;
          return;
        }
      }

      e.preventDefault();
      const now = performance.now();
      const dt = Math.max(now - lastTime, 1);
      velocity = (t.clientX - lastX) / dt;
      lastX = t.clientX;
      lastTime = now;

      dragX = Math.max(0, Math.min(dx, drawerWidth));
      const { drawer, mask } = getSidebarEls();
      if (drawer) drawer.style.transform = `translate3d(${dragX}px, 0, 0)`;
      if (mask) mask.style.opacity = String(Math.max(0, 1 - dragX / drawerWidth));
    };

    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      const { drawer, mask } = getSidebarEls();
      if (!locking) return;
      locking = false;

      if (dragX > drawerWidth * 0.28 || velocity > 0.35) {
        closeSidebar();
      } else {
        clearDragStyles(drawer, mask);
      }
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onEnd, { passive: true });
  }

  function bindGlobalClicks() {
    // Capture phase intercepts #toggle-menu & #menu-mask BEFORE Butterfly's 0.5s animation handlers
    document.addEventListener(
      'click',
      e => {
        const toggle = e.target.closest && e.target.closest('#toggle-menu');
        if (toggle) {
          e.preventDefault();
          e.stopImmediatePropagation();
          sidebarOpen ? closeSidebar() : openSidebar();
          return;
        }

        if (e.target && e.target.id === 'menu-mask') {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (sidebarOpen) closeSidebar();
          return;
        }

        // Instant search-result dismissal with clean history
        const searchResults = document.getElementById('local-search-results');
        if (searchResults && searchResults.contains(e.target)) {
          const sLink = e.target.closest && e.target.closest('a[href]');
          if (!sLink || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0) return;
          let sTarget;
          try {
            sTarget = new URL(sLink.href, window.location.href);
          } catch {
            return;
          }
          if (sLink.target !== '_blank' && sTarget.origin === window.location.origin && isPjaxLink(sLink) && window.pjax && typeof window.pjax.loadUrl === 'function') {
            e.preventDefault();
            e.stopImmediatePropagation();
            const closeBtn = document.querySelector('#local-search .search-close-button');
            OverlayStack.close('search', { deferNav: () => window.pjax.loadUrl(sTarget.href) });
            if (closeBtn) closeBtn.click();
          }
          return;
        }

        const sidebar = document.getElementById('sidebar-menus');
        if (!sidebar || !sidebar.contains(e.target)) return;

        // Only intercept <a> links — leaves .site-page.group submenu toggles untouched!
        const link = e.target.closest && e.target.closest('a[href]');
        if (!link) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0) return;

        let target;
        try {
          target = new URL(link.href, window.location.href);
        } catch {
          return;
        }

        if (link.target === '_blank' || target.origin !== window.location.origin) {
          closeSidebar();
          return;
        }

        const samePage =
          normalizePath(target.pathname) === normalizePath(window.location.pathname) &&
          target.search === window.location.search;

        if (samePage && !target.hash) {
          e.preventDefault();
          e.stopImmediatePropagation();
          closeSidebar();
          return;
        }

        if (samePage && target.hash) {
          closeSidebar();
          return;
        }

        e.preventDefault();
        e.stopImmediatePropagation();

        if (isPjaxLink(link) && window.pjax && typeof window.pjax.loadUrl === 'function') {
          closeSidebar({
            deferNav: () => window.pjax.loadUrl(target.href)
          });
        } else {
          progress.start();
          closeSidebar({
            deferNav: () => window.location.assign(target.href)
          });
        }
      },
      true
    );
  }

  /* ---------- 5. Mobile TOC Backdrop + Other Overlay Back-Button Support ---------- */

  let tocObserver = null;
  let tocMask = null;

  function ensureTocMask() {
    if (tocMask && tocMask.isConnected) return tocMask;
    tocMask = document.createElement('div');
    tocMask.id = 'mui-toc-mask';
    tocMask.className = 'mui-toc-mask';
    tocMask.addEventListener('click', () => {
      const toc = document.getElementById('card-toc');
      if (toc) toc.classList.remove('open');
    });
    document.body.appendChild(tocMask);
    return tocMask;
  }

  function observeToc() {
    if (tocObserver) {
      tocObserver.disconnect();
      tocObserver = null;
    }
    const toc = document.getElementById('card-toc');
    const mask = ensureTocMask();
    if (!toc) {
      mask.classList.remove('is-open');
      OverlayStack.close('toc');
      return;
    }

    const sync = () => {
      const open = window.innerWidth <= 900 && toc.classList.contains('open');
      mask.classList.toggle('is-open', open);
      if (open) {
        OverlayStack.push('toc', () => {
          toc.classList.remove('open');
          mask.classList.remove('is-open');
        }, true);
      } else {
        OverlayStack.close('toc');
      }
    };

    sync();
    tocObserver = new MutationObserver(sync);
    tocObserver.observe(toc, { attributes: true, attributeFilter: ['class'] });
  }

  function observeSearch() {
    const mask = document.getElementById('search-mask');
    if (!mask) return;

    const sync = () => {
      const open = mask.style.display === 'block' || window.getComputedStyle(mask).display === 'block';
      if (open && !mask.style.animation.includes('to_hide')) {
        OverlayStack.push('search', () => {
          const btn = document.querySelector('#local-search .search-close-button');
          if (btn) btn.click();
        }, true);
      } else {
        OverlayStack.close('search');
      }
    };

    new MutationObserver(sync).observe(mask, { attributes: true, attributeFilter: ['style', 'class'] });
  }

  function observeGlassPanel() {
    const attach = panel => {
      const sync = () => {
        if (panel.classList.contains('is-open')) {
          OverlayStack.push('glass', () => {
            if (window.ButterflyGlassCustomizer && typeof window.ButterflyGlassCustomizer.close === 'function') {
              window.ButterflyGlassCustomizer.close();
            } else {
              panel.classList.remove('is-open');
            }
          }, false);
        } else {
          OverlayStack.close('glass');
        }
      };
      new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['class'] });
    };

    const existing = document.getElementById('lg-customizer-panel');
    if (existing) {
      attach(existing);
      return;
    }

    const bodyObs = new MutationObserver(() => {
      const panel = document.getElementById('lg-customizer-panel');
      if (panel) {
        bodyObs.disconnect();
        attach(panel);
      }
    });
    bodyObs.observe(document.body, { childList: true });
  }

  function bindTouchPrefetch() {
    document.addEventListener(
      'touchstart',
      e => {
        if (!canPrefetch() || !e.target || !e.target.closest) return;
        const link = e.target.closest('#content-inner a[href], #local-search-results a[href]');
        if (!link || link.target === '_blank') return;
        let parsed;
        try {
          parsed = new URL(link.href, window.location.href);
        } catch {
          return;
        }
        if (parsed.origin !== window.location.origin) return;
        const targetKey = cacheKey(parsed.href);
        if (targetKey === cacheKey(window.location.href)) return;
        if (isPjaxLink(link)) fetchIntoCache(targetKey);
      },
      { passive: true }
    );
  }

  /* ---------- 6. Initialize ---------- */

  function init() {
    document.documentElement.classList.add('mui-ready');

    ensureDrawerHeader();
    markActiveSidebarLink();
    bindGlobalClicks();
    bindSwipeGesture();
    bindTouchPrefetch();
    ensurePjaxPatched();
    observeToc();
    observeSearch();
    observeGlassPanel();

    // Progress bar hooks
    document.addEventListener('pjax:send', () => {
      if (sidebarOpen) closeSidebar();
      progress.start();
    });
    document.addEventListener('pjax:complete', () => {
      progress.done();
      ensurePjaxPatched();
      markActiveSidebarLink();
      observeToc();
    });
    document.addEventListener('pjax:error', () => progress.done());
    window.addEventListener('pageshow', () => progress.done());

    // Auto-close mobile sidebar when resizing to desktop
    window.addEventListener(
      'resize',
      () => {
        if (sidebarOpen && window.innerWidth > 768) {
          closeSidebar();
        }
      },
      { passive: true }
    );
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
