// 日常只改同目录 cache-refresh.txt 的第一行。1 开启，0 关闭。
const fs = require('node:fs')
const path = require('node:path')

const file = path.join(__dirname, 'cache-refresh.txt')
const setting = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/, 1)[0].trim() : '0'

if (setting !== '1' && setting !== '0') {
  console.warn('cache-refresh.txt 第一行应填 1 或 0，本次按 0 处理。')
}

// 空配置让 hexo-offline 完整沿用插件默认值，方便随时恢复。
module.exports = setting !== '1' ? {} : {
  // Workbox 会优先匹配预缓存。页面和代码必须从中排除，才能走下面的联网规则。
  globPatterns: ['**/*.{png,jpg,gif,webp,svg,eot,ttf,woff,woff2}'],
  skipWaiting: true,
  clientsClaim: true,
  importScripts: ['./workbox-refresh-once.js'],
  runtimeCaching: [{
    // Butterfly 的 PJAX 站内跳转也是普通请求，不能只匹配浏览器整页导航。
    urlPattern: ({ sameOrigin, request, url }) => sameOrigin &&
      url.pathname.startsWith(new URL(self.registration.scope).pathname) &&
      !url.pathname.startsWith('/game/') && (
      request.mode === 'navigate' ||
      request.headers.has('X-PJAX') ||
      /(?:\/|\.(?:html?|css|m?js|xml))$/i.test(url.pathname)
    ),
    handler: 'NetworkFirst',
    options: {
      cacheName: 'hexo-site-content-v1',
      // Workbox 的 fetchOptions 不应用于整页导航。这里让页面和站内请求都向服务器核对版本。
      plugins: [{
        requestWillFetch: async ({ request }) =>
          request.cache === 'default' || request.cache === 'force-cache'
            ? new Request(request, { cache: 'no-cache' })
            : request,
        // 避免浏览器直接从内存复用旧样式和脚本。Workbox 会将回调压成一行，保留分号。
        handlerWillRespond: async ({ request, response }) => {
          if (!['style', 'script'].includes(request.destination) || response.status !== 200 || response.redirected) return response;
          const headers = new Headers(response.headers);
          if (/\b(?:no-cache|no-store|max-age=0)\b/i.test(headers.get('Cache-Control'))) return response;
          headers.append('Cache-Control', 'no-cache');
          headers.delete('Content-Encoding');
          headers.delete('Content-Length');
          return new Response(response.body, { headers });
        }
      }],
      expiration: { maxEntries: 200, purgeOnQuotaError: true }
    }
  }]
}
