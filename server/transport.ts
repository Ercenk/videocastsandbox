import type { HttpServer } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'
import type { Message } from '../src/protocol.ts'
import { InputError } from './adapter.ts'
import { seededRoom } from './room.ts'
import { roomClock } from './scene.ts'

export function attachParty(server: HttpServer) {
  const room = seededRoom(Date.now())
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8192 })
  const { broadcast, stop } = roomClock(room, state => {
    const data = JSON.stringify(state)
    for (const client of sockets.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(data)
    }
  })

  server.once('close', () => {
    stop()
    sockets.close()
  })
  server.on('upgrade', (request, socket, head) => {
    const url = URL.parse(request.url ?? '/', 'http://127.0.0.1')
    if (url?.pathname !== '/party') {
      const protocol = request.headers['sec-websocket-protocol']
      if (url?.pathname === '/' && (protocol === 'vite-hmr' || protocol === 'vite-ping')) return
      socket.destroy()
      return
    }
    const { host, origin } = request.headers
    const port = request.socket.localPort
    if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || origin !== `http://${host}`) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    const capture = url.searchParams.has('capture')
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
