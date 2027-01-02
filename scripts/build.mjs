import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')
const sharedDir = path.join(rootDir, 'shared')
const blogDir = path.join(rootDir, 'sites', 'blog')
const gameDir = path.join(rootDir, 'sites', 'game')

const target = process.argv[2] || 'all'

const STAMP_ASSETS = [
  '/butterfly-glass/css/glass-customizer.css',
  '/butterfly-glass/js/glass-customizer.js',
  '/css/custom/mobile-ui.css',
  '/js/custom/mobile-ui.js',
  '/css/custom/apps-center.css',
  '/game/butterfly-glass/css/glass-customizer.css',
  '/game/butterfly-glass/js/glass-customizer.js',
  '/game/css/custom/mobile-ui.css',
  '/game/js/custom/mobile-ui.js',
  '/game/css/game-link-icons.css'
]

const CHECK_PAGES = [
  'index.html',
  'apps/index.html',
  'archives/index.html',
  'game/index.html',
  'game/archives/index.html'
]

const ASSET_EXT_RE = /\.(?:css|js|mjs|woff2?|ttf|eot|svg|png|jpe?g|gif|webp|ico|xml|json)$/i

function copyDir(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.cpSync(src, dest, { recursive: true })
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
}

function syncShared(siteDir, label) {
  console.log(`\n==> [${label}] syncing shared modules`)
  const glassSrc = path.join(sharedDir, 'butterfly-glass')
  const glassDest = path.join(siteDir, 'source', 'butterfly-glass')
  fs.rmSync(glassDest, { recursive: true, force: true })
  for (const rel of ['css/glass-customizer.css', 'js/glass-customizer.js']) {
    const srcFile = path.join(glassSrc, rel)
    if (fs.existsSync(srcFile)) {
      copyFile(srcFile, path.join(glassDest, rel))
    }
  }
  const swRefreshSrc = path.join(sharedDir, 'cache-refresh', 'workbox-refresh-once.js')
  if (fs.existsSync(swRefreshSrc)) {
    fs.copyFileSync(swRefreshSrc, path.join(siteDir, 'source', 'workbox-refresh-once.js'))
  }
}

function runHexo(cwd, label) {
  syncShared(cwd, label)
  console.log(`==> [${label}] hexo clean && hexo generate`)
  execSync('npx hexo clean && npx hexo generate', {
    cwd,
    stdio: 'inherit',
    env: { ...process.env }
  })
}

function walkHtmlFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkHtmlFiles(full, out)
    else if (entry.name.endsWith('.html')) out.push(full)
  }
  return out
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stampAssetVersions(rootDist) {
  const hashes = new Map()
  for (const urlPath of STAMP_ASSETS) {
    const diskPath = path.join(rootDist, urlPath.slice(1))
    if (!fs.existsSync(diskPath)) continue
    const hash = crypto.createHash('sha256').update(fs.readFileSync(diskPath)).digest('hex').slice(0, 8)
    hashes.set(urlPath, hash)
  }
  if (!hashes.size) return

  const patterns = [...hashes.entries()].map(([urlPath, hash]) => ({
    re: new RegExp(`((?:href|src)=["'])${escapeRegExp(urlPath)}(?:\\?v=[a-f0-9]+)?(["'])`, 'g'),
    repl: `$1${urlPath}?v=${hash}$2`
  }))

  let touched = 0
  for (const file of walkHtmlFiles(rootDist)) {
    const orig = fs.readFileSync(file, 'utf8')
    let next = orig
    for (const { re, repl } of patterns) {
      next = next.replace(re, repl)
    }
    if (next !== orig) {
      fs.writeFileSync(file, next, 'utf8')
      touched++
    }
  }
  console.log(`==> Stamped ${hashes.size} asset hashes across ${touched} HTML files`)
}

function verifyLocalAssets(rootDist) {
  const checked = new Set()
  const missing = []
  const attrRe = /(?:href|src)=["']([^"'#?]+)(?:[?#][^"']*)?["']/g

  for (const relPage of CHECK_PAGES) {
    const pagePath = path.join(rootDist, relPage)
    if (!fs.existsSync(pagePath)) continue
    const html = fs.readFileSync(pagePath, 'utf8')
    for (const match of html.matchAll(attrRe)) {
      const urlPath = match[1]
      if (!urlPath.startsWith('/') || urlPath.startsWith('//')) continue
      if (!ASSET_EXT_RE.test(urlPath)) continue
      const key = decodeURIComponent(urlPath.slice(1))
      if (checked.has(key)) continue
      checked.add(key)
      if (!fs.existsSync(path.join(rootDist, key))) {
        missing.push(`${relPage} -> ${urlPath}`)
      }
    }
  }

  if (missing.length) {
    console.error('==> Missing local assets detected:')
    for (const item of missing) console.error('   -', item)
    process.exit(1)
  }
  console.log(`==> Asset check passed (${checked.size} unique local assets verified)`)
}

if (target === 'all') {
  fs.rmSync(distDir, { recursive: true, force: true })
  fs.mkdirSync(distDir, { recursive: true })
}

if (target === 'all' || target === 'blog') {
  runHexo(blogDir, 'blog -> /')
  const blogPublic = path.join(blogDir, 'public')
  if (target === 'blog') {
    const gameBackup = path.join(distDir, 'game')
    const hasGame = fs.existsSync(gameBackup)
    const tmpGame = path.join(rootDir, '.tmp-game-dist')
    if (hasGame) copyDir(gameBackup, tmpGame)
    copyDir(blogPublic, distDir)
    if (hasGame) {
      copyDir(tmpGame, gameBackup)
      fs.rmSync(tmpGame, { recursive: true, force: true })
    }
  } else {
    copyDir(blogPublic, distDir)
  }
}

if (target === 'all' || target === 'game') {
  runHexo(gameDir, 'game -> /game/')
  copyDir(path.join(gameDir, 'public'), path.join(distDir, 'game'))
}

// Copy same-origin vendor assets (eliminates external jsDelivr TLS handshakes)
const vendorSrc = path.join(sharedDir, 'vendor')
if (fs.existsSync(vendorSrc)) {
  copyDir(vendorSrc, path.join(distDir, 'vendor'))
  // Game stack has root: /game/, so Butterfly prefixes /vendor/* to /game/vendor/*
  if (fs.existsSync(path.join(distDir, 'game'))) {
    copyDir(vendorSrc, path.join(distDir, 'game', 'vendor'))
  }
}

// Copy Cloudflare Pages headers config (static asset caching)
const headersSrc = path.join(sharedDir, '_headers')
if (fs.existsSync(headersSrc)) {
  fs.copyFileSync(headersSrc, path.join(distDir, '_headers'))
}

// Required for GitHub Pages to serve dotfiles/folders without Jekyll processing
fs.writeFileSync(path.join(distDir, '.nojekyll'), '')

stampAssetVersions(distDir)
verifyLocalAssets(distDir)

console.log('\n==> Build complete:', distDir)
