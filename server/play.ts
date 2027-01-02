import type { GameDefinition, GameMeta, GameRoom, PlayCommand, Snapshot } from '../src/protocol.ts'
import { InputError, parseComment, parseHandle } from './input.ts'
import { nameParts, rudeName } from './name-filter.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function parsePlay(data: string | null, meta: GameMeta): PlayCommand {
  if (data === null) throw new InputError(meta.direct ? 'JSON biçiminde metin bekleniyor.' : 'Expected a JSON text command.')
  const input: unknown = JSON.parse(data)
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError(meta.direct ? 'Geçersiz işlem.' : 'Invalid command.')
  const { type, name, text, coins, streakId } = input as Record<string, unknown>
  const fields = Object.keys(input).length
  const listing = (input as Record<string, unknown>).listing
  if (type === 'join' && (fields === 3 || meta.direct && fields === 4 && typeof listing === 'boolean')) {
    if (typeof text !== 'string' || text.trim().toLowerCase() !== meta.join.word.toLowerCase()) {
      throw new InputError(meta.direct ? 'Katıl düğmesini kullanın.' : `Type ${meta.join.word} to enter.`)
    }
    return { type, name: meta.direct ? parseSeasonalName(name) : parseHandle(name), text: text.trim(),
      ...(meta.direct && typeof listing === 'boolean' ? { listing } : {}) }
  }
  if (meta.direct && type === 'action' && fields === 2) {
    const action = (input as Record<string, unknown>).action
    if (action && typeof action === 'object' && !Array.isArray(action)) return { type, action: action as Record<string, unknown> }
  }
  if (type === 'comment' && fields === 2) return { type, text: parseComment(text) }
  if (type === 'gift' && fields === 3 && typeof coins === 'number' && meta.gifts.some(gift => gift.coins === coins)
    && typeof streakId === 'string' && uuid.test(streakId)) {
    return { type, coins, streakId }
  }

  throw new InputError(meta.direct ? 'Geçersiz oyun işlemi.' : 'Invalid play command.')
}

export function parseTurkishName(input: unknown) {
  const name = typeof input === 'string' ? input.trim().normalize('NFC') : ''
  if (!/^[\p{L}\p{N}_. ]{1,18}$/u.test(name)) throw new InputError('Adınız 1–18 harf veya rakam içermeli.')
  const simple = name.toLocaleLowerCase('tr').replace(/[013457]/g, value => ({ '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' })[value]!)
    .replace(/[ıİ]/g, 'i').replace(/[şŞ]/g, 's').replace(/[çÇ]/g, 'c')
    .replace(/[öÖ]/g, 'o').replace(/[üÜ]/g, 'u').replace(/[ğĞ]/g, 'g').replace(/[^a-z]/g, '')
  if (['aptal', 'salak', 'orospu', 'siktir', 'yarrak', 'amk', 'fuck', 'nigger', 'bilgisayar'].some(word => simple.includes(word))) {
    throw new InputError('Lütfen başka bir ad seçin.')
  }
  return name
}

// New joins share moderation; saved records validate structure independently.
export function parseSeasonalName(input: unknown) {
  const name = typeof input === 'string' ? input.trim().normalize('NFC') : ''
  if (!/^[\p{L}\p{N}_. ]{1,18}$/u.test(name)) throw new InputError('Adınız 1–18 harf veya rakam içermeli.')
  if (rudeName(name) || nameParts(name).some(part => part.includes('bilgisayar'))) {
    throw new InputError('Lütfen başka bir ad seçin.')
  }
  return name
}

interface Player {
  participant?: object
  name: string | null
  gifts: number
  tokens: number
  at: number
}

const burst = 10

export class Playtest<S extends Snapshot> {
  readonly room: GameRoom<S>
  private readonly meta: GameMeta
  private players = new Map<string, Player>()
  private connections = new Map<string, number>()

  constructor(game: GameDefinition<S>) {
    this.meta = game.meta
    this.room = game.createRoom('hosted')
  }

  self(id: string) {
    const player = this.players.get(id)
    if (this.meta.direct && player?.name && this.room.participant?.(player.name) !== player.participant) player.name = null
    return player?.name ?? null
  }

  attach(id: string, now: number) {
    if (!this.connections.has(id)) this.room.observe?.('visits')
    this.connections.set(id, (this.connections.get(id) ?? 0) + 1)
    const name = this.self(id)
    if (name) this.room.connection?.(name, true, now)
  }

  detach(id: string, now: number) {
    const count = (this.connections.get(id) ?? 1) - 1
    if (count > 0) this.connections.set(id, count)
    else {
      this.connections.delete(id)
      const name = this.self(id)
      if (name) this.room.connection?.(name, false, now)
    }
  }

  remove(id: string, now: number) {
    const name = this.self(id)
    if (name) this.room.remove?.(name, now)
    this.players.delete(id)
  }

  status(id: string, now: number) {
    const name = this.self(id)
    if (!name) return null
    if (!this.connections.has(id)) return 'disconnected'
    const state = this.room.snapshot(now) as Snapshot & {
      players?: { name: string; paused?: boolean }[]; queue?: { name: string; paused?: boolean }[]
    }
    const person = [...state.players ?? [], ...state.queue ?? []].find(p => p.name === name)
    if (person?.paused) return 'break'
    return state.queue?.some(p => p.name === name) ? 'watching' : 'playing'
  }

  private consume(id: string, now: number) {
    let player = this.players.get(id)
    if (!player) {
      const { capacity } = this.meta
      if (this.players.size >= capacity * 2) {
        for (const [key, pending] of this.players) {
          if (this.meta.direct) this.self(key)
          if (!pending.name && now - pending.at >= burst * 1000) this.players.delete(key)
        }
        if (this.players.size >= capacity * 2) throw new InputError(this.meta.direct ? 'Çok fazla katılım isteği var. Daha sonra tekrar deneyin.' : 'Too many join attempts. Try again later.')
      }
      player = { name: null, gifts: 0, tokens: burst, at: now }
      this.players.set(id, player)
    }
    player.tokens = Math.min(burst, player.tokens + (now - player.at) / 1000)
    player.at = now
    if (player.tokens < 1) throw new InputError(this.meta.direct ? 'Biraz yavaşlayın. Bir saniye sonra tekrar deneyin.' : 'Slow down. Try again in a second.')
    player.tokens--
    return player
  }

  receive(id: string, data: string | null, now: number): boolean {
    return this.receiveCommand(id, this.command(id, data, now), now)
  }

  command(id: string, data: string | null, now: number) {
    this.consume(id, now)
    return parsePlay(data, this.meta)
  }

  movePending(id: string, destination: Playtest<Snapshot>) {
    const player = this.players.get(id)
    if (!player || this.self(id)) return
    if (!destination.self(id)) {
      const pending = destination.players.get(id)
      destination.players.set(id, { ...player, tokens: Math.min(player.tokens, pending?.tokens ?? burst),
        at: Math.max(player.at, pending?.at ?? player.at) })
    }
    this.players.delete(id)
  }

  transfer(id: string, destination: Playtest<Snapshot>, now: number) {
    const name = this.self(id)
    const current = this.players.get(id)
    if (!name || !current || !this.room.transfer) throw new InputError('Oda değiştirilemedi. Lütfen yeniden dene.')
    const reserved = destination.consume(id, now)
    this.room.transfer(name, destination.room, now)
    destination.players.set(id, { ...current, tokens: Math.min(current.tokens, reserved.tokens),
      participant: destination.room.participant?.(name) })
    current.name = null
    current.participant = undefined
  }

  receiveCommand(id: string, command: PlayCommand, now: number): boolean {
    const player = this.players.get(id) ?? this.consume(id, now)
    if (command.type === 'join') {
      if (this.self(id)) throw new InputError(this.meta.direct ? 'Bu odaya zaten katıldınız.' : 'You already joined this party.')
      if (this.room.has(command.name)) throw new InputError(this.meta.direct ? 'Bu ad kullanılıyor. Başka bir ad seçin.' : 'That handle is taken.')
      if (this.meta.direct) this.room.join(command.name, now)
      else if (!this.room.receive({ ...command, type: 'comment' }, now)) return false
      if (this.meta.direct && command.listing) this.room.act!(command.name, { kind: 'listing', enabled: true }, now)
      player.name = command.name
      player.participant = this.room.participant?.(command.name)
      return true
    }
    const name = this.self(id)
    if (!name) throw new InputError(this.meta.direct ? 'Önce adınızı seçip katılın.' : 'Choose a handle and join first.')
    if (command.type === 'action') {
      if (!this.room.act) throw new InputError('Bu oyun bu işlemi desteklemiyor.')
      return this.room.act(name, command.action, now)
    }
    if (this.meta.direct) throw new InputError('Yalnızca oyun düğmelerini kullanın.')
    if (command.type === 'comment') return this.room.receive({ ...command, name }, now)
    if (player.gifts >= 1024) throw new InputError('Gift limit reached for this party.')
    const accepted = this.room.receive({ ...command, name, final: true }, now)
    if (accepted) player.gifts++
    return accepted
  }
}
