import { existsSync } from 'node:fs'
import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import type { GameDefinition, Message, Snapshot } from '../src/protocol.ts'
import { InputError } from './adapter.ts'
import { games } from './games.ts'
import { Room, type Seed } from './room.ts'
import { roomClock } from './scene.ts'
import { RoomDirectory, roomKey, playSession } from './sessions.ts'
import { seasonalSocket } from './seasonal-socket.ts'
import { RecordStore } from './records.ts'

const seeds = new Map<string, Seed>()
for (const slug of games.keys()) {
  const source = new URL(`../games/${slug}/studio.ts`, import.meta.url)
  if (existsSync(source)) seeds.set(slug, (await import(source.href)).default)
}

function studio(slug: string, game: GameDefinition) {
  const room = new Room(game, seeds.get(slug))
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8192 })
  const { broadcast, stop } = roomClock(room, state => {
    const data = JSON.stringify(state)
    for (const client of sockets.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(data)
    }
  })
  return { room, sockets, broadcast, stop }
}

export function attachParty(server: HttpServer, registry: ReadonlyMap<string, GameDefinition> = games) {
  const first = registry.keys().next().value
  if (!first) throw new Error('Register at least one game.')
  const studios = new Map(Array.from(registry, ([slug, game]) => [slug, studio(slug, game)]))
  const records = new RecordStore(process.env.SUNDOWN_RECORDS_FILE)
  const rooms = new RoomDirectory(registry, undefined, records)
  const shared = new Map([...registry].filter(([, game]) => !game.meta.direct)
    .map(([slug, game]) => [slug, playSession(game)]))
  const players = new WebSocketServer({ noServer: true, maxPayload: 8192 })
  const handlers = server.listeners('request') as ((...args: unknown[]) => void)[]
  for (const handler of handlers) server.removeListener('request', handler)
  server.on('request', (request, response) => {
    const path = request.url?.split('?', 1)[0]
    if (path === '/host' || path?.startsWith('/host/')) {
      response.writeHead(404, { 'Cache-Control': 'private, no-store' }).end()
      return
    }
    if (request.url?.split('?', 1)[0] !== '/availability') {
      for (const handler of handlers) Reflect.apply(handler, server, [request, response])
      return
    }
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    const { host, origin } = request.headers
    const port = request.socket.localPort
    if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) ||
      origin !== undefined && origin !== `http://${host}` || request.headers['sec-fetch-site'] === 'cross-site') {
      response.writeHead(403).end()
      return
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const data = Buffer.from(JSON.stringify(rooms.availability()))
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length })
    response.end(request.method === 'HEAD' ? undefined : data)
  })
  server.once('close', () => {
    rooms.stop()
    records.stop()
    players.close()
    for (const session of shared.values()) session.stop()
    for (const session of studios.values()) {
      session.stop()
      session.sockets.close()
    }
  })
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    const direct = /^\/([^/]+)\/party$/.exec(url.pathname)
    const game = direct && registry.get(direct[1])
    if (game && (game.meta.direct || url.searchParams.has('play'))) {
      const { host, origin } = request.headers
      const port = request.socket.localPort
      const roomId = roomKey(url.searchParams.get('room'))
      const mode = url.searchParams.has('play') ? 'play' : url.searchParams.has('capture') ? 'capture' : ''
      const id = url.searchParams.get('session')
      if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || origin !== `http://${host}` ||
        roomId === null || !mode || (!game.meta.direct && roomId !== '') ||
        url.searchParams.has('play') && url.searchParams.has('capture') ||
        (mode === 'play' && !/^[a-f0-9-]{36}$/.test(id ?? '')) ||
        [...url.searchParams.keys()].some(key => !['play', 'capture', 'room', 'session'].includes(key))) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        return
      }
      players.handleUpgrade(request, socket, head, client => {
        if (game.meta.direct) {
          seasonalSocket(client, rooms, { slug: direct![1], scope: roomId, id: mode === 'play' ? id! : null })
          return
        }
        const session = shared.get(direct![1])!
        const { party, viewers, broadcast } = session
        const publish = (state: Snapshot) => {
          if (client.readyState !== WebSocket.OPEN) return
          if (client.bufferedAmount > 256 * 1024) return client.terminate()
          client.send(JSON.stringify({ ...state, self: party.self(id!) }))
        }
        party.attach(id!, Date.now())
        viewers.add(publish)
        publish(party.room.snapshot(Date.now()))
        client.on('error', () => client.terminate())
        client.on('close', () => {
          viewers.delete(publish)
          party.detach(id!, Date.now())
        })
        client.on('message', (data, binary) => {
          const at = Date.now()
          try {
            const command = party.command(id!, binary ? null : data.toString(), at)
            if (rooms.receive(direct![1], party, id!, command, at)) broadcast(at)
          } catch (error) {
            if (!(error instanceof InputError || error instanceof SyntaxError)) throw error
            client.send(JSON.stringify({ type: 'error',
              message: error instanceof InputError ? error.message : 'Invalid JSON.',
              ...(error instanceof InputError && error.code ? { code: error.code } : {}) } satisfies Message))
          }
        })
      })
      return
    }
    const route = /^(?:\/([^/?]+))?\/party(\?capture)?$/.exec(request.url ?? '')
    const session = route && studios.get(route[1] ?? first)
    if (!session) {
      const protocol = request.headers['sec-websocket-protocol']
      if (request.url?.split('?', 1)[0] === '/' && (protocol === 'vite-hmr' || protocol === 'vite-ping')) return
      socket.destroy()
      return
    }
    const { host, origin } = request.headers
    const port = request.socket.localPort
    if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || origin !== `http://${host}`) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    const { room, sockets, broadcast } = session
    const capture = !!route[2]
    sockets.handleUpgrade(request, socket, head, client => {
      client.on('error', () => client.terminate())
      const now = Date.now()
      if (room.expire(now)) broadcast(now)
      else client.send(JSON.stringify(room.snapshot(now)))
      client.on('message', (data, binary) => {
        const at = Date.now()
        if (room.expire(at)) broadcast(at)
        try {
          if (capture) throw new InputError('Capture is read-only.')
          if (binary) throw new InputError('Expected a JSON text command.')
          if (room.receive(JSON.parse(data.toString()), at)) broadcast(at)
        } catch (error) {
          if (!(error instanceof SyntaxError || error instanceof InputError)) throw error
          const message = error instanceof InputError ? error.message : 'Invalid JSON.'
          client.send(JSON.stringify({ type: 'error', message } satisfies Message))
        }
      })
    })
  })
}
