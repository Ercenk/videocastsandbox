import type { GameMeta, Snapshot } from '../../src/protocol.ts'

export const meta = {
  title: 'Light up the meter',
  brand: 'Signal',
  capacity: 12,
  join: { word: 'light', title: 'Light up the meter', button: 'Join team', chat: 'Team chat' },
  gifts: [
    { label: 'Spark', coins: 3, hint: 'Add one unit', tint: '#56eac6' },
    { label: 'Bolt', coins: 12, hint: 'Add five units', tint: '#ffe477' },
  ],
} satisfies GameMeta

export interface MeterState extends Snapshot {
  total: number
  litUntil: number
  scores: Record<string, number>
}
