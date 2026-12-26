'use strict'

function escapeHtml (str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

hexo.extend.tag.register('apps_center', () => {
  const apps = hexo.locals.get('data').apps || []
  if (!Array.isArray(apps) || apps.length === 0) {
    return '<p>暂无收录应用。</p>'
  }

  const cards = apps.map(app => {
    const name = escapeHtml(app.name)
    const desc = escapeHtml(app.desc)
    const version = escapeHtml(app.version)
    const platform = escapeHtml(app.platform)
    const repo = escapeHtml(app.repo)
    const release = escapeHtml(app.release || (app.repo ? `${app.repo.replace(/\/$/, '')}/releases/latest` : '#'))
    const color = /^#[0-9a-fA-F]{3,8}$/.test(app.color || '') ? app.color : '#49b1f5'
    const iconClass = escapeHtml(app.icon || 'fa-solid fa-cubes')
    const iconHtml = app.icon_url
      ? `<img class="no-lightbox" src="${escapeHtml(app.icon_url)}" alt="${name}" loading="lazy">`
      : `<i class="${iconClass}" aria-hidden="true"></i>`

    const metaHtml = [
      version ? `<span class="app-badge app-version">${version}</span>` : '',
      platform ? `<span class="app-badge app-platform">${platform}</span>` : ''
    ].filter(Boolean).join('')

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
    <a class="app-btn app-btn-download" href="${release}" target="_blank" rel="noopener noreferrer">
      <i class="fa-solid fa-download" aria-hidden="true"></i>
      <span>下载</span>
    </a>
  </div>
</div>`
  }).join('\n')

  return `<div class="apps-grid">\n${cards}\n</div>`
})
