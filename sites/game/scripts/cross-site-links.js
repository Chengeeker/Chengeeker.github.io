// Normalize cross-subsite links generated via url_for('/../...') so rendered HTML
// uses clean root-relative paths ('/' and '/about/') that work identically on
// local preview, Cloudflare Pages, and GitHub Pages without triggering PJAX.
hexo.extend.filter.register('after_render:html', (html) => {
  return html.replace(/href="\/game\/\.\.\/([^"]*)"/g, (_, rest) => `href="/${rest}"`)
})
