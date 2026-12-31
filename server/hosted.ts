import { createHmac, randomBytes } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import { extname, join } from 'node:path'
import { createRemoteJWKSet, customFetch, jwtVerify, type FetchImplementation } from 'jose'
import { WebSocket, WebSocketServer } from 'ws'
import type { GameDefinition, Message, Snapshot } from '../src/protocol.ts'
import { games } from './games.ts'
import { InputError } from './input.ts'
import { Playtest } from './play.ts'
import { roomClock } from './scene.ts'

const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.woff2', 'font/woff2'], ['.woff', 'font/woff'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.webp', 'image/webp'],
])

function readScene() {
  const assets = new Map<string, Buffer>()
  for (const dir of ['/', '/assets/']) {
    const root = join('dist-hosted', dir)
    for (const file of readdirSync(root, { withFileTypes: true })) {
      if (!file.isFile() || !mime.has(extname(file.name))) continue
      if (dir === '/' && file.name !== 'index.html' && !file.name.endsWith('.svg')) continue
      assets.set(dir + file.name, readFileSync(join(root, file.name)))
    }
  }
  return assets
}

function hostedParty(game: GameDefinition) {
  const party = new Playtest(game)
  const viewers = new Set<(state: Snapshot) => void>()
  const clock = roomClock(party.room, state => {
    for (const publish of viewers) publish(state)
  })
  return { party, viewers, ...clock }
}

export function createHostedServer(
  env: NodeJS.ProcessEnv, assets: ReadonlyMap<string, Buffer>, fetchKeys?: FetchImplementation,
  registry: ReadonlyMap<string, GameDefinition> = games,
) {
  const host = env.SUNDOWN_HOSTNAME
  const team = env.SUNDOWN_ACCESS_TEAM_DOMAIN
  const audience = env.SUNDOWN_ACCESS_AUD
  if (!host || host.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) {
    throw new Error('Set SUNDOWN_HOSTNAME to a single lowercase DNS hostname.')
  }
  if (!team || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/.test(team)) {
    throw new Error('Set SUNDOWN_ACCESS_TEAM_DOMAIN to the Access team domain without https://.')
  }
  if (!audience || /\s/.test(audience)) throw new Error('Set SUNDOWN_ACCESS_AUD to the application AUD.')
  if (!assets.has('/index.html')) throw new Error('Missing hosted scene. Run npm run build:hosted.')

  const first = registry.keys().next().value
  if (!first) throw new Error('Register at least one game.')
  const parties = new Map(Array.from(registry, ([slug, game]) => [`/${slug}`, hostedParty(game)]))
  const issuer = `https://${team}`
  const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), { [customFetch]: fetchKeys })
  const enabled = env.SUNDOWN_PLAYTEST === 'true'
  const sessionKey = randomBytes(32)
  async function authorize(req: IncomingMessage, play: boolean) {
    const token = req.headers['cf-access-jwt-assertion']
    if (req.headers.host !== host || typeof token !== 'string') return
    try {
      const { payload } = await jwtVerify(token, keys, {
        algorithms: ['RS256'], issuer, audience, requiredClaims: ['exp'],
      })
      const until = (payload.exp ?? 0) * 1_000
      if (until <= Date.now()) return
      if (!play) return { until, id: null }
      const { sub, email } = payload
      if (typeof sub !== 'string' || !sub.trim() || typeof email !== 'string' || !email.trim()) return
      // Keep only a per-run opaque key, not the Access subject or email.
      return { until, id: createHmac('sha256', sessionKey).update(sub).digest('hex') }
    } catch {
      return
    }
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const url = req.url ?? ''
    const path = url.split('?', 1)[0]
    const play = enabled && (path === '/play' || (path.endsWith('/play') && parties.has(path.slice(0, -5))))
    if (!await authorize(req, play)) return res.writeHead(403).end()
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    if (path === '/' || path === '/play') {
      const target = path === '/' ? `/${first}` : `/${first}/play`
      return res.writeHead(302, { Location: target + url.slice(path.length) }).end()
    }
    if (path === '/index.html') return res.writeHead(404).end()
    const name = parties.has(path) || play ? '/index.html' : path
    const data = assets.get(name)
    const type = mime.get(extname(name))
    if (!data || !type) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length })
    res.end(data)
  })

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8192 })
  server.once('close', () => {
    for (const session of parties.values()) session.stop()
    sockets.close()
  })
  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    const route = /^(\/[^/?]+)\/party\?(play|capture)$/.exec(req.url ?? '')
    const session = route && parties.get(route[1])
    const play = enabled && route?.[2] === 'play'
    const access = await authorize(req, play && !!session)
    if (!access || (!play && route?.[2] !== 'capture') || req.headers.origin !== `https://${host}`) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    if (!session) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      return
    }
    const { party, viewers, broadcast } = session
    const { room } = party
    sockets.handleUpgrade(req, socket, head, client => {
      const { id, until } = access
      client.on('error', () => client.terminate())
      const expire = () => client.close(1008, 'Access expired')
      const expiry = setTimeout(expire, Math.min(until - Date.now(), 2_147_483_647))
      function send(message: Message) {
        if (client.readyState !== WebSocket.OPEN) return
        if (Date.now() >= until) return expire()
        if (client.bufferedAmount > 256 * 1024) return client.terminate()
        client.send(JSON.stringify(message))
      }
      const publish = (state: Snapshot) => send(id === null ? state : { ...state, self: party.self(id) })
      viewers.add(publish)
      client.on('close', () => {
        clearTimeout(expiry)
        viewers.delete(publish)
      })
      const now = Date.now()
      if (room.expire(now)) broadcast(now)
      else publish(room.snapshot(now))
      client.on('message', (data, binary) => {
        if (client.readyState !== WebSocket.OPEN) return
        if (id === null) return client.close(1008, 'Capture is read-only')
        const at = Date.now()
        if (at >= until) return expire()
        if (room.expire(at)) broadcast(at)
        try {
          if (party.receive(id, binary ? null : data.toString(), at)) broadcast(at)
        } catch (error) {
          if (!(error instanceof SyntaxError || error instanceof InputError)) throw error
          send({ type: 'error', message: error instanceof InputError ? error.message : 'Invalid JSON.' })
        }
      })
    })
  })
  return server
}

if (import.meta.main) {
  const server = createHostedServer(process.env, readScene())
  server.listen(8080, '0.0.0.0', () => {
    createServer((req, res) => {
      res.writeHead(req.method === 'GET' && req.url === '/healthz' && server.listening ? 204 : 404).end()
    }).listen(8081, '127.0.0.1')
  })
}
