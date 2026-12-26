'use strict'

hexo.extend.filter.register('after_render:html', (html) => {
  return html
    .replaceAll(
      'https://github.com/jerryc127/hexo-theme-butterfly',
      'https://github.com/Chengeeker/hexo-theme-butterfly'
    )
    .replaceAll('Butterfly 5.7.3', 'Butterfly 5.7.3-cm.1')
})
