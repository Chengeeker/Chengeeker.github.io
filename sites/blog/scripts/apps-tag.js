'use strict'

function escapeHtml (str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderCard (app) {
  const name = escapeHtml(app.name)
  const desc = escapeHtml(app.desc)
  const version = escapeHtml(app.version)
  const platform = escapeHtml(app.platform)
  const repo = escapeHtml(app.repo)
  const hasRelease = Boolean(app.release)
  const release = hasRelease ? escapeHtml(app.release) : ''
  const color = /^#[0-9a-fA-F]{3,8}$/.test(app.color || '') ? app.color : '#49b1f5'
  const iconClass = escapeHtml(app.icon || 'fa-solid fa-cubes')
  const iconHtml = app.icon_url
    ? `<img class="no-lightbox" src="${escapeHtml(app.icon_url)}" alt="${name}" loading="lazy">`
    : `<i class="${iconClass}" aria-hidden="true"></i>`

  const metaHtml = [
    version ? `<span class="app-badge app-version">${version}</span>` : '',
    platform ? `<span class="app-badge app-platform">${platform}</span>` : ''
  ].filter(Boolean).join('')

  const downloadBtn = hasRelease
    ? `<a class="app-btn app-btn-download" href="${release}" target="_blank" rel="noopener noreferrer">
      <i class="fa-solid fa-download" aria-hidden="true"></i>
      <span>下载</span>
    </a>`
    : `<a class="app-btn app-btn-download" href="${repo}" target="_blank" rel="noopener noreferrer">
      <i class="fa-solid fa-code" aria-hidden="true"></i>
      <span>源码</span>
    </a>`

  return `<div class="app-card">
  <div class="app-icon" style="--app-accent: ${color};">
    ${iconHtml}
  </div>
  <div class="app-info">
    <div class="app-title-row">
      <span class="app-name">${name}</span>
      ${metaHtml}
    </div>
    <p class="app-desc">${desc}</p>
  </div>
  <div class="app-actions">
    <a class="app-btn app-btn-detail" href="${repo}" target="_blank" rel="noopener noreferrer">
      <i class="fa-brands fa-github" aria-hidden="true"></i>
      <span>详情</span>
    </a>
    ${downloadBtn}
  </div>
</div>`
}

hexo.extend.tag.register('apps_center', () => {
  const apps = hexo.locals.get('data').apps || []
  if (!Array.isArray(apps) || apps.length === 0) {
    return '<p>暂无收录应用。</p>'
  }

  const groups = new Map()
  for (const app of apps) {
    const cat = app.category || '其他'
    if (!groups.has(cat)) groups.set(cat, [])
    groups.get(cat).push(app)
  }

  const sections = []
  for (const [cat, items] of groups.entries()) {
    const cardsHtml = items.map(renderCard).join('\n')
    sections.push(`<details class="app-group" open>
  <summary class="app-group-summary">
    <span class="app-group-title">${escapeHtml(cat)}</span>
    <span class="app-group-count">${items.length}</span>
    <i class="fa-solid fa-chevron-down app-group-chevron" aria-hidden="true"></i>
  </summary>
  <div class="apps-grid">
${cardsHtml}
  </div>
</details>`)
  }

  return `<div class="apps-groups">\n${sections.join('\n')}\n</div>`
})
