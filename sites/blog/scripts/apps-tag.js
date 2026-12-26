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
  const updated = escapeHtml(app.updated || '')
  const stars = Number.isFinite(Number(app.stars)) ? Number(app.stars) : 0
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
    platform ? `<span class="app-badge app-platform">${platform}</span>` : '',
    updated ? `<span class="app-badge app-updated" title="最近更新">${updated}</span>` : '',
    stars > 0 ? `<span class="app-badge app-stars" title="GitHub Stars">★ ${stars}</span>` : ''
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

  return `<div class="app-card" data-name="${name}" data-updated="${updated}" data-stars="${stars}">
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
    // Default static order: most recently updated first, then name A-Z
    const sorted = [...items].sort((a, b) => {
      const da = String(a.updated || '')
      const db = String(b.updated || '')
      if (da !== db) return db.localeCompare(da)
      return String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN', { sensitivity: 'base' })
    })
    const cardsHtml = sorted.map(renderCard).join('\n')
    sections.push(`<details class="app-group" open>
  <summary class="app-group-summary">
    <span class="app-group-title">${escapeHtml(cat)}</span>
    <span class="app-group-count">${sorted.length}</span>
    <i class="fa-solid fa-chevron-down app-group-chevron" aria-hidden="true"></i>
  </summary>
  <div class="apps-grid">
${cardsHtml}
  </div>
</details>`)
  }

  const toolbar = `<div class="apps-toolbar" role="toolbar" aria-label="应用排序与折叠">
  <div class="apps-sort-group">
    <span class="apps-sort-label"><i class="fa-solid fa-arrow-down-wide-short" aria-hidden="true"></i> 排序</span>
    <button type="button" class="apps-sort-btn is-active" data-sort="updated">最近更新</button>
    <button type="button" class="apps-sort-btn" data-sort="name-asc">名称 A–Z</button>
    <button type="button" class="apps-sort-btn" data-sort="name-desc">名称 Z–A</button>
    <button type="button" class="apps-sort-btn" data-sort="stars">最多 Star</button>
  </div>
  <button type="button" class="apps-toggle-all" id="apps-toggle-all">折叠全部</button>
</div>`

  const script = `<script data-pjax>
(() => {
  const root = document.querySelector('.apps-center-wrap');
  if (!root) return;
  const KEY = 'apps_center_sort_v1';
  const buttons = Array.from(root.querySelectorAll('.apps-sort-btn'));
  const toggleBtn = root.querySelector('#apps-toggle-all');
  const groups = Array.from(root.querySelectorAll('.app-group'));

  function cmpName(a, b) {
    return (a.dataset.name || '').localeCompare(b.dataset.name || '', 'zh-Hans-CN', { sensitivity: 'base' });
  }

  function applySort(mode, persist) {
    buttons.forEach(btn => btn.classList.toggle('is-active', btn.dataset.sort === mode));
    root.querySelectorAll('.apps-grid').forEach(grid => {
      const cards = Array.from(grid.children);
      cards.sort((a, b) => {
        if (mode === 'name-asc') return cmpName(a, b);
        if (mode === 'name-desc') return cmpName(b, a);
        if (mode === 'stars') {
          const ds = (Number(b.dataset.stars) || 0) - (Number(a.dataset.stars) || 0);
          return ds !== 0 ? ds : cmpName(a, b);
        }
        const da = a.dataset.updated || '';
        const db = b.dataset.updated || '';
        if (da !== db) return db.localeCompare(da);
        return cmpName(a, b);
      });
      cards.forEach(c => grid.appendChild(c));
    });
    if (persist) {
      try { localStorage.setItem(KEY, mode); } catch {}
    }
  }

  function syncToggleLabel() {
    if (!toggleBtn) return;
    const anyOpen = groups.some(g => g.open);
    toggleBtn.textContent = anyOpen ? '折叠全部' : '展开全部';
  }

  buttons.forEach(btn => btn.addEventListener('click', () => applySort(btn.dataset.sort, true)));
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const anyOpen = groups.some(g => g.open);
      groups.forEach(g => { g.open = !anyOpen; });
      syncToggleLabel();
    });
  }
  groups.forEach(g => g.addEventListener('toggle', syncToggleLabel));

  let saved = 'updated';
  try {
    const raw = localStorage.getItem(KEY);
    if (raw && ['updated', 'name-asc', 'name-desc', 'stars'].includes(raw)) saved = raw;
  } catch {}
  applySort(saved, false);
  syncToggleLabel();
})();
</script>`

  return `<div class="apps-center-wrap">\n${toolbar}\n<div class="apps-groups">\n${sections.join('\n')}\n</div>\n</div>\n${script}`
})
