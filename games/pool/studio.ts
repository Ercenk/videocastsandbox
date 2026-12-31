import type { Entry, GameRoom } from '../../src/protocol.ts'

export default function seed(room: GameRoom, now: number) {
  const comment = (name: string, text: string): Entry => ({ type: 'comment', name, text })
  const gift = (name: string, coins: number): Entry =>
    ({ type: 'gift', name, coins, final: true, streakId: `seed-${now}-${name}` })
  const history = [
    comment('coral', 'First one in!'), gift('mango', 12), gift('indigo', 120),
    comment('lilac', 'Love this track'), gift('papaya', 3), gift('bluejay', 48),
    comment('saffron', 'Save me a float'), gift('peach', 24), gift('coral', 75),
    comment('lime', 'Sunset swim!'), gift('lilac', 15), comment('indigo', 'Turn it up!'),
  ]
  history.forEach((entry, i) => room.receive(entry, now - 86_000 + i * 4_000))
}
