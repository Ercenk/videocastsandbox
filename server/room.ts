import { capacity } from '../src/protocol.ts'
import { parseCommand } from './adapter.ts'
import { Room as SceneRoom } from './scene.ts'

export class Room {
  private scene = new SceneRoom()

  receive(input: unknown, now: number): boolean {
    const entry = parseCommand(input)
    switch (entry.type) {
      case 'reset':
        if (!this.scene.size) return false
        this.scene = new SceneRoom()
        return true
      case 'fill':
        if (this.scene.size === capacity) return false
        for (let i = 1; this.scene.size < capacity; i++) this.scene.join(`sun${i}`, now)
        return true
      default:
        return this.scene.receive(entry, now)
    }
  }

  expire(now: number) { return this.scene.expire(now) }
  snapshot(now: number) { return this.scene.snapshot(now) }
}

export function seededRoom(now: number): Room {
  const room = new Room()
  let at = now - 86_000
  function comment(name: string, text: string) {
    room.receive({ type: 'comment', name, text }, at)
    at += 4_000
  }
  function gift(name: string, coins: number) {
    room.receive({ type: 'gift', name, coins, final: true, streakId: `seed-${at}` }, at)
    at += 4_000
  }
  comment('coral', 'First one in!')
  gift('mango', 12)
  gift('indigo', 120)
  comment('lilac', 'Love this track')
  gift('papaya', 3)
  gift('bluejay', 48)
  comment('saffron', 'Save me a float')
  gift('peach', 24)
  gift('coral', 75)
  comment('lime', 'Sunset swim!')
  gift('lilac', 15)
  comment('indigo', 'Turn it up!')
  room.expire(now)
  return room
}
