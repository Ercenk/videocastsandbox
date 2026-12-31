import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  plugins: mode === 'hosted' ? [{
    name: 'capture-only',
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replace(/<template id="studio">[\s\S]*?<\/template>/, ''),
    },
  }] : [],
}))
