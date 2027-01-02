import { WebSocket } from 'ws'
import type { Message } from '../src/protocol.ts'
import { InputError } from './input.ts'
import type { RoomDirectory } from './sessions.ts'

export function seasonalSocket(client: WebSocket, directory: RoomDirectory, options: {
  slug: string; scope: string; id: string | null; until?: number; closeReadOnly?: boolean
  connected?(connection: ReturnType<RoomDirectory['connect']>): void
}) {
  const until = options.until ?? Infinity
  const expire = () => client.close(1008, 'Access expired')
  client.on('error', () => client.terminate())
  function send(message: Message) {
    if (client.readyState !== WebSocket.OPEN) return
    if (Date.now() >= until) return expire()
    if (client.bufferedAmount > 256 * 1024) return client.terminate()
    client.send(JSON.stringify(message))
  }
  if (Date.now() >= until) return expire()
  let connection: ReturnType<RoomDirectory['connect']>
  try {
    connection = directory.connect(options.slug, options.scope, options.id, send, Date.now())
  } catch (error) {
    if (!(error instanceof InputError)) console.error('Seasonal room allocation failed.', error)
    send({ type: 'error', message: error instanceof InputError ? error.message : 'Oda açılamadı. Lütfen yeniden dene.' })
    client.close(error instanceof InputError ? 1013 : 1011)
    return
  }
  options.connected?.(connection)
  const expiry = Number.isFinite(until) ? setTimeout(expire, Math.min(until - Date.now(), 2_147_483_647)) : undefined
  client.on('close', () => { clearTimeout(expiry); connection.close(Date.now()) })
  client.on('message', (data, binary) => {
    if (client.readyState !== WebSocket.OPEN) return
    if (Date.now() >= until) return expire()
    if (options.id === null && options.closeReadOnly) return client.close(1008, 'Capture is read-only')
    try {
      connection.receive(binary ? null : data.toString(), Date.now())
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof InputError)) {
        console.error('Seasonal action failed; cancelling round.', error)
        const session = connection.current
        session.party.room.abort?.()
        session.broadcast(Date.now())
        send({ type: 'error', message: 'Tur bir sunucu hatası nedeniyle durduruldu. Destekler iade edildi.' })
        return
      }
      send({ type: 'error', message: error instanceof InputError ? error.message : 'Geçersiz veri.',
        ...(error instanceof InputError && error.code ? { code: error.code } : {}) })
    }
  })
}
