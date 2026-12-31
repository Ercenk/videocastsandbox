import type { GameDefinition, GameRoom, Snapshot } from '../src/protocol.ts'
import { parseCommand } from './adapter.ts'

export type Seed = (room: GameRoom, now: number) => void

export class Room<S extends Snapshot> {
  private readonly game: GameDefinition<S>
  private scene: GameRoom<S>

  constructor(game: GameDefinition<S>, seed?: Seed, now = Date.now()) {
    this.game = game
    this.scene = game.createRoom('studio')
    seed?.(this.scene, now)
    this.scene.expire(now)
  }

  receive(input: unknown, now: number): boolean {
    const entry = parseCommand(input)
    switch (entry.type) {
      case 'reset':
        if (!this.scene.size) return false
        this.scene = this.game.createRoom('studio')
        return true
      case 'fill': {
        const { capacity } = this.game.meta
        if (this.scene.size >= capacity) return false
        for (let i = 1; this.scene.size < capacity; i++) this.scene.join(`player${i}`, now)
        return true
      }
      default:
        return this.scene.receive(entry, now)
    }
  }

  expire(now: number) { return this.scene.expire(now) }
  nextDeadline() { return this.scene.nextDeadline() }
  snapshot(now: number) { return this.scene.snapshot(now) }
}
