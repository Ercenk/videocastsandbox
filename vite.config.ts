import { existsSync } from 'node:fs'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import { slugs } from './games/registry.ts'

for (const slug of slugs) {
  for (const file of ['client.ts', 'server.ts', 'shared.ts']) {
    if (!existsSync(`games/${slug}/${file}`)) throw new Error(`Missing games/${slug}/${file}`)
  }
}

function localRoutes(server: ViteDevServer | PreviewServer) {
  const routes = new Set(slugs.flatMap(slug => [`/${slug}`, `/${slug}/studio`, `/${slug}/play`]))
  server.middlewares.use((req, res, next) => {
    const path = req.url?.split('?', 1)[0]
    if (path === '/play') {
      res.writeHead(302, { Location: `/${slugs[0]}/play` + req.url!.slice(path.length) }).end()
      return
    }
    if (path === '/') req.url = '/home.html'
    else if (path === '/home.html') { res.writeHead(404).end(); return }
    else if (path && routes.has(path)) req.url = '/index.html'
    next()
  })
}

export default defineConfig(({ mode }) => ({
  appType: 'mpa',
  build: { rollupOptions: { input: { scene: 'index.html', home: 'home.html' } } },
  plugins: mode === 'hosted' ? [{
    name: 'exclude-studio',
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replace(/<template id="studio">[\s\S]*?<\/template>/, ''),
    },
  }] : [{ name: 'local-game-pages', configureServer: localRoutes, configurePreviewServer: localRoutes }],
}))
