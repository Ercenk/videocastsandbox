import { existsSync } from 'node:fs'
import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import type { GameDefinition, Message } from '../src/protocol.ts'
import { InputError } from './adapter.ts'
import { games } from './games.ts'
import { Room, type Seed } from './room.ts'
import { roomClock } from './scene.ts'
import { RoomDirectory, roomKey } from './sessions.ts'
import { seasonalSocket } from './seasonal-socket.ts'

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
  const rooms = new RoomDirectory(registry)
  const players = new WebSocketServer({ noServer: true, maxPayload: 8192 })
  server.once('close', () => {
    rooms.stop()
    players.close()
    for (const session of studios.values()) {
      session.stop()
      session.sockets.close()
    }
  })
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    const direct = /^\/([^/]+)\/party$/.exec(url.pathname)
    const game = direct && registry.get(direct[1])
    if (game?.meta.direct) {
      const { host, origin } = request.headers
      const port = request.socket.localPort
      const roomId = roomKey(url.searchParams.get('room'))
      const mode = url.searchParams.has('play') ? 'play' : url.searchParams.has('capture') ? 'capture' : ''
      const id = url.searchParams.get('session')
      if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || origin !== `http://${host}` ||
        roomId === null || !mode || (mode === 'play' && !/^[a-f0-9-]{36}$/.test(id ?? '')) ||
        [...url.searchParams.keys()].some(key => !['play', 'capture', 'room', 'session'].includes(key))) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
        return
      }
      players.handleUpgrade(request, socket, head, client => {
        seasonalSocket(client, rooms, { slug: direct![1], scope: roomId, id: mode === 'play' ? id! : null })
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
