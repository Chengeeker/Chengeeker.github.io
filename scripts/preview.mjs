import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.resolve(__dirname, '..', 'dist')
const port = Number(process.env.PORT || 4173)
const host = process.env.HOST || '127.0.0.1'

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject'
}

if (!fs.existsSync(distDir)) {
  console.error('dist/ not found. Run `npm run build` first.')
  process.exit(1)
}

function resolveFile(urlPath) {
  let decoded
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0].split('#')[0])
  } catch {
    return null
  }
  const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '')
  const candidate = path.join(distDir, safePath)
  if (!candidate.startsWith(distDir)) return null

  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate
  }
  const indexFile = path.join(candidate, 'index.html')
  if (fs.existsSync(indexFile) && fs.statSync(indexFile).isFile()) {
    return indexFile
  }
  if (!path.extname(candidate)) {
    const htmlFile = candidate + '.html'
    if (fs.existsSync(htmlFile) && fs.statSync(htmlFile).isFile()) {
      return htmlFile
    }
  }
  return null
}

const server = http.createServer((req, res) => {
  const reqUrl = req.url || '/'
  const filePath = resolveFile(reqUrl)

  if (!filePath) {
    const custom404 = reqUrl.startsWith('/game/')
      ? path.join(distDir, 'game', '404.html')
      : path.join(distDir, '404.html')
    if (fs.existsSync(custom404)) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
      fs.createReadStream(custom404).pipe(res)
      return
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('404 Not Found')
    return
  }

  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, {
    'Content-Type': mimeTypes[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  })
  fs.createReadStream(filePath).pipe(res)
})

server.listen(port, host, () => {
  console.log(`\nPreview server running at http://${host}:${port}/`)
  console.log(`  - Blog:    http://${host}:${port}/`)
  console.log(`  - About:   http://${host}:${port}/about/`)
  console.log(`  - Game:    http://${host}:${port}/game/`)
  console.log(`  - Privacy: http://${host}:${port}/privacy/mathplanet/`)
  console.log('\nPress Ctrl+C to stop.\n')
})
