import { execSync } from 'node:child_process'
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

function copyDir(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.cpSync(src, dest, { recursive: true })
}

function syncShared(siteDir, label) {
  console.log(`\n==> [${label}] syncing shared modules`)
  const glassSrc = path.join(sharedDir, 'butterfly-glass')
  if (fs.existsSync(glassSrc)) {
    copyDir(glassSrc, path.join(siteDir, 'source', 'butterfly-glass'))
  }
  const mobileUiSrc = path.join(sharedDir, 'mobile-ui')
  if (fs.existsSync(mobileUiSrc)) {
    copyDir(mobileUiSrc, path.join(siteDir, 'source', 'mobile-ui'))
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

console.log('\n==> Build complete:', distDir)
