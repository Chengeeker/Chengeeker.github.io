import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const appsFile = path.join(rootDir, 'sites', 'blog', 'source', '_data', 'apps.yml')

const token = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim()
const headers = {
  'Accept': 'application/vnd.github+json',
  'User-Agent': 'infinitycm-site-sync-apps',
  'X-GitHub-Api-Version': '2022-11-28'
}
if (token) {
  headers.Authorization = `Bearer ${token}`
}

const dateFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})

function formatDate (iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return dateFormatter.format(d)
}

async function fetchJson (url) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(12000) })
  if (res.status === 404) return { ok: false, status: 404, data: null }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`)
  }
  return { ok: true, status: res.status, data: await res.json() }
}

function parseRepo (repoUrl) {
  const m = String(repoUrl || '').match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?\/?$/i)
  return m ? { owner: m[1], repo: m[2] } : null
}

function upsertField (lines, key, formattedValue, afterKey = 'repo') {
  const re = new RegExp(`^(\\s*)${key}:.*$`)
  const idx = lines.findIndex(line => re.test(line))
  if (idx >= 0) {
    const indent = lines[idx].match(/^(\s*)/)[1]
    lines[idx] = `${indent}${key}: ${formattedValue}`
    return
  }
  const afterRe = new RegExp(`^(\\s*)${afterKey}:.*$`)
  const afterIdx = lines.findIndex(line => afterRe.test(line))
  if (afterIdx >= 0) {
    const indent = lines[afterIdx].match(/^(\s*)/)[1]
    lines.splice(afterIdx + 1, 0, `${indent}${key}: ${formattedValue}`)
  }
}

async function fetchRepoMeta ({ owner, repo }) {
  const base = `https://api.github.com/repos/${owner}/${repo}`
  const [repoRes, relRes] = await Promise.all([
    fetchJson(base),
    fetchJson(`${base}/releases/latest`)
  ])
  if (!repoRes.ok || !repoRes.data) {
    throw new Error(`repo not found: ${owner}/${repo}`)
  }
  const stars = Number.isFinite(Number(repoRes.data.stargazers_count))
    ? Number(repoRes.data.stargazers_count)
    : null
  const pushedDate = formatDate(repoRes.data.pushed_at)

  let releaseDate = ''
  let releaseTag = ''
  if (relRes.ok && relRes.data) {
    releaseDate = formatDate(relRes.data.published_at || relRes.data.created_at)
    releaseTag = String(relRes.data.tag_name || '').trim()
  }

  return {
    owner,
    repo,
    stars,
    updated: releaseDate || pushedDate,
    source: releaseDate ? 'release' : 'push',
    version: releaseTag
  }
}

async function main () {
  if (!fs.existsSync(appsFile)) {
    console.warn(`[sync-apps] skipped: ${appsFile} not found`)
    return
  }

  const raw = fs.readFileSync(appsFile, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw.split(/\r?\n/)

  // Split into list-item blocks while preserving comments/blank lines
  const blocks = []
  let current = []
  for (const line of lines) {
    if (/^- /.test(line) && current.length > 0) {
      blocks.push(current)
      current = [line]
    } else {
      current.push(line)
    }
  }
  if (current.length > 0) blocks.push(current)

  const targets = []
  for (let i = 0; i < blocks.length; i++) {
    const repoLine = blocks[i].find(l => /^\s*repo:\s*/.test(l))
    if (!repoLine) continue
    const repoUrl = repoLine.replace(/^\s*repo:\s*/, '').trim().replace(/^['"]|['"]$/g, '')
    const parsed = parseRepo(repoUrl)
    if (parsed) targets.push({ index: i, ...parsed })
  }

  if (targets.length === 0) {
    console.log('[sync-apps] no GitHub repo entries found')
    return
  }

  console.log(`[sync-apps] syncing ${targets.length} repos (${token ? 'authenticated' : 'unauthenticated'})...`)

  let updatedCount = 0
  let failedCount = 0
  const concurrency = 5

  for (let i = 0; i < targets.length; i += concurrency) {
    const batch = targets.slice(i, i + concurrency)
    await Promise.all(batch.map(async (item) => {
      try {
        const meta = await fetchRepoMeta(item)
        const block = blocks[item.index]
        if (meta.updated) {
          upsertField(block, 'updated', `"${meta.updated}"`, 'repo')
        }
        if (meta.stars !== null) {
          upsertField(block, 'stars', String(meta.stars), meta.updated ? 'updated' : 'repo')
        }
        if (meta.version) {
          upsertField(block, 'version', meta.version, 'name')
        }
        updatedCount++
        console.log(`  ✓ ${meta.owner}/${meta.repo} -> ${meta.updated} (${meta.source}), ★${meta.stars}${meta.version ? `, ${meta.version}` : ''}`)
      } catch (err) {
        failedCount++
        console.warn(`  ! ${item.owner}/${item.repo} skipped: ${err.message}`)
      }
    }))
  }

  if (updatedCount > 0) {
    const next = blocks.map(b => b.join(eol)).join(eol)
    fs.writeFileSync(appsFile, next, 'utf8')
    console.log(`[sync-apps] done: ${updatedCount} synced, ${failedCount} skipped`)
  } else {
    console.warn(`[sync-apps] no entries updated (${failedCount} failed); keeping existing apps.yml`)
  }
}

main().catch(err => {
  console.warn(`[sync-apps] unexpected error: ${err.message}`)
})
