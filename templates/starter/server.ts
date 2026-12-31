import { randomUUID } from 'node:crypto'
import { InputError } from '../../server/input.ts'
import type { Activity, Entry, GameDefinition, GameRoom } from '../../src/protocol.ts'
import { meta, type MeterState } from './shared.ts'

class Meter implements GameRoom<MeterState> {
  private players = new Map<string, { name: string; points: number }>()
  private completed = new Set<string>()
  private feed: Activity[] = []
  private total = 0
  private litUntil = 0

  get size() { return this.players.size }
  has(name: string) { return this.players.has(name.toLowerCase()) }

  join(name: string) {
    const key = name.toLowerCase()
    const existing = this.players.get(key)
    if (existing) return existing
    if (this.size >= meta.capacity) throw new InputError('The team is full.')
    const player = { name, points: 0 }
    this.players.set(key, player)
    return player
  }

  receive(entry: Entry, now: number) {
    if (entry.type === 'gift') {
      const key = `${entry.name.toLowerCase()}:${entry.streakId}`
      if (!entry.final || this.completed.has(key)) return false
      const player = this.join(entry.name)
      this.completed.add(key)
      const points = entry.coins >= 12 ? 5 : 1
      player.points += points
      this.total += points
      this.litUntil = now + 1000
      this.feed.unshift({ id: randomUUID(), at: now, action: 'pulse', name: player.name,
        coins: entry.coins, text: `Added ${points} to the meter` })
    } else {
      const { name } = this.join(entry.name)
      this.feed.unshift({ id: randomUUID(), at: now, action: 'comment', name, coins: 0, text: entry.text })
    }
    this.feed.splice(15)
    return true
  }

  nextDeadline() { return this.litUntil || undefined }
  expire(now: number) {
    if (!this.litUntil || now < this.litUntil) return false
    this.litUntil = 0
    return true
  }

  snapshot(now: number): MeterState {
    return {
      type: 'state', now, count: this.size, feed: [...this.feed], total: this.total, litUntil: this.litUntil,
      scores: Object.fromEntries([...this.players.values()].map(p => [p.name, p.points])),
    }
  }
}

const game: GameDefinition<MeterState> = { meta, createRoom: () => new Meter() }
export default game
