import type { GameDefinition, GameMeta, GameRoom, PlayCommand, Snapshot } from '../src/protocol.ts'
import { InputError, parseComment, parseHandle } from './input.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function parsePlay(data: string | null, meta: GameMeta): PlayCommand {
  if (data === null) throw new InputError('Expected a JSON text command.')
  const input: unknown = JSON.parse(data)
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Invalid command.')
  const { type, name, text, coins, streakId } = input as Record<string, unknown>
  const fields = Object.keys(input).length
  if (type === 'join' && fields === 3) {
    if (typeof text !== 'string' || text.trim().toLowerCase() !== meta.join.word.toLowerCase()) {
      throw new InputError(`Type ${meta.join.word} to enter.`)
    }
    return { type, name: parseHandle(name), text: text.trim() }
  }
  if (type === 'comment' && fields === 2) return { type, text: parseComment(text) }
  if (type === 'gift' && fields === 3 && typeof coins === 'number' && meta.gifts.some(gift => gift.coins === coins)
    && typeof streakId === 'string' && uuid.test(streakId)) {
    return { type, coins, streakId }
  }
  throw new InputError('Invalid play command.')
}

interface Player {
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

  constructor(game: GameDefinition<S>) {
    this.meta = game.meta
    this.room = game.createRoom('hosted')
  }

  self(id: string) { return this.players.get(id)?.name ?? null }

  private consume(id: string, now: number) {
    let player = this.players.get(id)
    if (!player) {
      const { capacity } = this.meta
      if (this.players.size >= capacity * 2) {
        for (const [key, pending] of this.players) {
          if (!pending.name && now - pending.at >= burst * 1000) this.players.delete(key)
        }
        if (this.players.size >= capacity * 2) throw new InputError('Too many join attempts. Try again later.')
      }
      player = { name: null, gifts: 0, tokens: burst, at: now }
      this.players.set(id, player)
    }
    player.tokens = Math.min(burst, player.tokens + (now - player.at) / 1000)
    player.at = now
    if (player.tokens < 1) throw new InputError('Slow down. Try again in a second.')
    player.tokens--
    return player
  }

  receive(id: string, data: string | null, now: number): boolean {
    const player = this.consume(id, now)
    const command = parsePlay(data, this.meta)
    if (command.type === 'join') {
      if (player.name) throw new InputError('You already joined this party.')
      if (this.room.has(command.name)) throw new InputError('That handle is taken.')
      if (!this.room.receive({ ...command, type: 'comment' }, now)) return false
      player.name = command.name
      return true
    }
    const name = player.name
    if (!name) throw new InputError('Choose a handle and join first.')
    if (command.type === 'comment') return this.room.receive({ ...command, name }, now)
    if (player.gifts >= 1024) throw new InputError('Gift limit reached for this party.')
    const accepted = this.room.receive({ ...command, name, final: true }, now)
    if (accepted) player.gifts++
    return accepted
  }
}
