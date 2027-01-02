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
import { RoomDirectory, roomKey } from './sessions.ts'
import { seasonalSocket } from './seasonal-socket.ts'
import { RecordStore } from './records.ts'
import { GameHost, hostCsp, hostPage } from './host.ts'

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
      if (dir === '/' && !['index.html', 'home.html'].includes(file.name) && !file.name.endsWith('.svg')) continue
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
  return { party, viewers, idleAt: Date.now(), ...clock }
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
  const parties = new Map(Array.from(registry).filter(([, game]) => !game.meta.direct).map(([slug, game]) => [`/${slug}`, hostedParty(game)]))
  const records = new RecordStore(env.SUNDOWN_RECORDS_FILE)
  const seasonal = new RoomDirectory(registry, undefined, records)
  const gameHost = new GameHost(env.GAME_HOST_EMAILS)
  function resolveParty(path: string, value: string | null) {
    const room = roomKey(value)
    const game = registry.get(path.slice(1))
    if (!game || room !== '' || game.meta.direct) return
    return parties.get(path)
  }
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
      const { sub, email } = payload
      if (!play) {
        if (gameHost.enabled && typeof sub === 'string' && sub.trim() && typeof email === 'string' && email.trim()) {
          return { until, id: null, viewerId: createHmac('sha256', sessionKey).update(sub).digest('hex'), email }
        }
        return { until, id: null }
      }
      if (typeof sub !== 'string' || !sub.trim() || typeof email !== 'string' || !email.trim()) return
      // Only the opaque key enters game state; email stays in the private host roster.
      return { until, id: createHmac('sha256', sessionKey).update(sub).digest('hex'), email }
    } catch {
      return
    }
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const url = req.url ?? ''
    const path = url.split('?', 1)[0]
    if (path === '/host' || path.startsWith('/host/')) {
      const access = gameHost.enabled ? await authorize(req, true) : undefined
      if (!access?.id || !access.email || !gameHost.allows(access.email)) return res.writeHead(404).end()
      if (req.headers.origin !== undefined && req.headers.origin !== `https://${host}` ||
        req.headers['sec-fetch-site'] === 'cross-site') return res.writeHead(403).end()
      if (path === '/host/remove') {
        if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }).end()
        if (req.headers.origin !== `https://${host}`) return res.writeHead(403).end()
        const params = new URL(url, `https://${host}`).searchParams
        if (params.size !== 1 || !params.has('target')) return res.writeHead(400).end()
        return res.writeHead(gameHost.remove(params.get('target')!, access.id) ? 204 : 403).end()
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      let data: Buffer
      if (path === '/host') {
        res.setHeader('Content-Security-Policy', hostCsp)
        res.setHeader('Referrer-Policy', 'no-referrer')
        data = hostPage
      } else if (path === '/host/data') {
        seasonal.availability()
        data = Buffer.from(JSON.stringify(gameHost.data()))
      } else return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': path === '/host' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8', 'Content-Length': data.length })
      return res.end(req.method === 'HEAD' ? undefined : data)
    }
    const play = enabled && (path === '/play' || (path.endsWith('/play') && registry.has(path.slice(1, -5))))
    if (!await authorize(req, play)) return res.writeHead(403).end()
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    if (path === '/availability') {
      const data = Buffer.from(JSON.stringify(seasonal.availability()))
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length })
      return res.end(req.method === 'HEAD' ? undefined : data)
    }
    if (path === '/play') {
      return res.writeHead(302, { Location: `/${first}/play` + url.slice(path.length) }).end()
    }
    if (path === '/index.html' || path === '/home.html') return res.writeHead(404).end()
    const name = path === '/' ? '/home.html' : registry.has(path.slice(1)) || play ? '/index.html' : path
    let data = assets.get(name)
    const type = mime.get(extname(name))
    if (!data || !type) return res.writeHead(404).end()
    if (name === '/index.html' && gameHost.enabled && play) {
      const meta = '<meta name="game-host-enabled" content="true">'
      const html = data.toString()
      data = Buffer.from(html.includes('</head>') ? html.replace('</head>', meta + '</head>') : meta + html)
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length })
    res.end(data)
  })

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8192 })
  server.once('close', () => {
    seasonal.stop()
    gameHost.stop()
    records.stop()
    for (const session of parties.values()) session.stop()
    sockets.close()
  })
  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    const parsed = new URL(req.url ?? '/', 'http://localhost')
    const route = /^(\/[^/?]+)\/party$/.exec(parsed.pathname)
    const mode = parsed.searchParams.has('play') ? 'play' : parsed.searchParams.has('capture') ? 'capture' : ''
    const valid = [...parsed.searchParams.keys()].every(key => ['play', 'capture', 'room'].includes(key))
      && !(parsed.searchParams.has('play') && parsed.searchParams.has('capture'))
    const gamePath = route?.[1]
    // Authorize before allocating a requested private room.
    const candidate = gamePath && registry.has(gamePath.slice(1)) && valid
    const play = enabled && mode === 'play'
    const access = await authorize(req, play && !!candidate)
    if (!route || !access || (!play && mode !== 'capture') || !valid || req.headers.origin !== `https://${host}`) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    if (candidate && registry.get(gamePath!.slice(1))?.meta.direct) {
      const scope = roomKey(parsed.searchParams.get('room'))
      if (scope === null) { socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); return }
      sockets.handleUpgrade(req, socket, head, client => {
        seasonalSocket(client, seasonal, { slug: gamePath!.slice(1), scope, id: access.id,
          until: access.until, closeReadOnly: true,
          connected: connection => {
            const id = access.id ?? access.viewerId
            if (!id || !access.email) return
            const slug = gamePath!.slice(1)
            gameHost.track(slug, id, access.email, { client,
              handle: () => connection.current.party.self(id),
              status: () => access.id === null && client.readyState === WebSocket.OPEN ? 'watching'
                : connection.current.party.status(id, Date.now()),
              remove: () => seasonal.remove(slug, id, Date.now()) })
          } })
      })
      return
    }
    const session = candidate ? resolveParty(gamePath!, parsed.searchParams.get('room')) : undefined
    if (!session) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
      return
    }
    const { party, viewers, broadcast } = session
    const { room } = party
    sockets.handleUpgrade(req, socket, head, client => {
      const { id, until } = access
      if (id !== null) party.attach(id, Date.now())
      const hostId = id ?? access.viewerId
      if (hostId && access.email) gameHost.track(gamePath!.slice(1), hostId, access.email, { client,
        handle: () => party.self(hostId),
        status: () => id === null && client.readyState === WebSocket.OPEN ? 'watching' : party.status(hostId, Date.now()),
        remove: () => { party.remove(hostId, Date.now()); broadcast(Date.now()); seasonal.availability() } })
      session.idleAt = 0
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
        if (!viewers.size) session.idleAt = Date.now()
        if (id !== null) { party.detach(id, Date.now()); broadcast(Date.now()) }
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
          const command = party.command(id, binary ? null : data.toString(), at)
          if (seasonal.receive(gamePath!.slice(1), party, id, command, at)) broadcast(at)
        } catch (error) {
          if (!(error instanceof SyntaxError || error instanceof InputError)) {
            if (!room.abort) throw error
            console.error('Seasonal action failed; cancelling round.', error)
            room.abort()
            broadcast(at)
            send({ type: 'error', message: 'Tur bir sunucu hatası nedeniyle durduruldu. Destekler iade edildi.' })
            return
          }
          const direct = !!registry.get(gamePath!.slice(1))?.meta.direct
          send({ type: 'error', message: error instanceof InputError ? error.message : direct ? 'Geçersiz veri.' : 'Invalid JSON.',
            ...(error instanceof InputError && error.code ? { code: error.code } : {}) })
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
