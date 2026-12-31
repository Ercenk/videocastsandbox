import { createServer, preview } from 'vite'
import { attachParty } from './server/transport.ts'

const options = { host: '127.0.0.1', port: Number(process.env.PORT ?? 5173), strictPort: true }
const app = process.argv.includes('--preview')
  ? await preview({ preview: options })
  : await (await createServer({ server: options })).listen()

if (!app.httpServer) throw new Error('Party requires an HTTP server.')
attachParty(app.httpServer)
app.printUrls()
