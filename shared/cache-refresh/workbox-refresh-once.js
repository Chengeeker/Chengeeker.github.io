// 旧页面没有更新监听器，由新 Service Worker 在首次接管时刷新一次。
(() => {
  const scope = self.registration.scope
  const stateCache = 'hexo-refresh-once-' + scope
  const marker = new URL('network-first-v1', scope).href

  async function detectOldSite () {
    if (!self.registration.active || await caches.match(marker, { cacheName: stateCache })) return

    // 旧版 Workbox 按版本缓存了首页，激活时它会清理这些条目，需提前判断。
    const oldHome = await caches.match(new URL('index.html', scope).href, {
      cacheName: 'workbox-precache-v2-' + scope,
      ignoreSearch: true
    })
    if (!oldHome) return
    const state = await caches.open(stateCache)
    await state.put(marker, new Response('pending'))
  }

  async function refreshOnce () {
    const record = await caches.match(marker, { cacheName: stateCache })
    if (!record || await record.text() !== 'pending') return

    // 先记为已处理，避免刷新、后续发版或切换开关再次触发。
    const state = await caches.open(stateCache)
    await state.put(marker, new Response('done'))
    if (self.navigator.onLine === false) return

    const windows = await self.clients.matchAll({ type: 'window' })
    const pages = windows.filter(page => page.frameType !== 'nested' && page.url.startsWith(scope))
    const page = pages.find(page => page.focused) ||
      pages.find(page => page.visibilityState === 'visible') || pages[0]
    if (!page || typeof page.navigate !== 'function') return

    // 新导航的请求要等激活事件结束才能处理，不能在 waitUntil 里等待导航完成。
    page.navigate(page.url).catch(() => {})
  }

  // 浏览器若拒绝访问缓存，跳过自动刷新，保证正常的缓存规则仍可更新。
  self.addEventListener('install', event => event.waitUntil(detectOldSite().catch(() => {})))
  self.addEventListener('activate', event => event.waitUntil(refreshOnce().catch(() => {})))
})()
