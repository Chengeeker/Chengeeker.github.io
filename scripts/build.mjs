import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')
const blogDir = path.join(rootDir, 'sites', 'blog')
const gameDir = path.join(rootDir, 'sites', 'game')

const target = process.argv[2] || 'all'

function runHexo(cwd, label) {
  console.log(`\n==> [${label}] hexo clean && hexo generate`)
  execSync('npx hexo clean && npx hexo generate', {
    cwd,
    stdio: 'inherit',
    env: { ...process.env }
  })
}

function copyDir(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.cpSync(src, dest, { recursive: true })
}

if (target === 'all') {
  fs.rmSync(distDir, { recursive: true, force: true })
  fs.mkdirSync(distDir, { recursive: true })
}

if (target === 'all' || target === 'blog') {
  runHexo(blogDir, 'blog -> /')
  const blogPublic = path.join(blogDir, 'public')
  if (target === 'blog') {
    // Preserve dist/game if rebuilding only blog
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

// Required for GitHub Pages to serve dotfiles/folders without Jekyll processing
fs.writeFileSync(path.join(distDir, '.nojekyll'), '')

console.log('\n==> Build complete:', distDir)
