import type { GameMeta, Snapshot } from '../../src/protocol.ts'

export const meta = {
  title: 'Rooftop Pool Party',
  brand: 'Sundown',
  capacity: 80,
  join: { word: 'join', title: 'Join the party', button: 'Join party', chat: 'Pool chat' },
  gifts: [
    { label: 'Splash', coins: 3, hint: '1–4 · Splash water', tint: '#39cfff' },
    { label: 'VIP float', coins: 25, hint: '5–29 · VIP float for 20 seconds', tint: '#ff628c' },
    { label: 'Champagne', coins: 50, hint: '30–99 · Champagne & confetti', tint: '#ffbd52' },
    { label: 'DJ booth', coins: 100, hint: '100+ · Take the booth for 15 seconds', tint: '#a17bff' },
  ],
} satisfies GameMeta

export type Action = 'splash' | 'vip' | 'pop' | 'dj'
export interface Guest {
  name: string
  coins: number
  joinedAt: number
  vipUntil: number
  splashUntil: number
}

export interface Party extends Snapshot {
  guests: Guest[]
  hosts: Guest[]
  dj: { name: string; until: number } | null
  queue: string[]
}
