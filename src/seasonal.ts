import type { Snapshot } from './protocol.ts'
import type { RecordBoards } from './seasonal-records.ts'

export type Kind = 'bayram' | 'sila' | 'iftar'
export type BotLevel = 'acemi' | 'orta' | 'usta'
export interface Stove { dish: number; ready: number }
export interface Visitor {
  name: string
  bot: boolean
  score: number
  tokens: number
  freeBoosts: number
  finished: number
  boosts: string[]
  spent: number
  freeSpent: number
  reservation: { boosts: string[]; spent: number; freeSpent: number }
  disconnected: number
  ready: boolean
  paused: boolean
  acted: boolean
  listing: boolean
  outfit: string
  visits: number[]
  sweets: number
  last: number
  home: number
  walkingUntil: number
  greetingUntil: number
  gestures: string[]
  tea: boolean
  lane: number
  city: string
  family: string
  trunk: number[]
  seen: number[]
  penalties: number
  arrivedAt: number
  stoves: (Stove | null)[]
  dishes: number[]
  courses: number[]
  guests: number[]
  parts: { dishes: number; sets: number; guests: number; favourites: number; presents: number; wishes: number; arrival: number }
  notice?: { item: number; message: string; at: number }
}
export interface SeasonalState extends Snapshot {
  kind: Kind
  phase: 'waiting' | 'playing' | 'results' | 'cancelled'
  starts: number
  ends: number
  next: number
  resultsAt: number
  round: number
  players: Visitor[]
  queue: Visitor[]
  room?: string
  privateRoom?: boolean
  botLevel?: BotLevel
  totals: Record<string, number>
  street: number
  records?: RecordBoards
}

export const greetingMessages = ['Bayramın kutlu olsun!', 'Nice güzel bayramlara!', 'Uzakta olsak da gönlümüz bir.']
export const familyNames = ['anne', 'baba', 'nine', 'dede', 'kardeşler', 'komşular']
export const outfits = ['Lale', 'Deniz', 'Güneş']

export function seasonalPlayer(name: string, bot = false): Visitor {
  return { name, bot, score: 0, tokens: 10, freeBoosts: 0, finished: 0, boosts: [], spent: 0, freeSpent: 0,
    reservation: { boosts: [], spent: 0, freeSpent: 0 },
    disconnected: 0, ready: false, paused: false, acted: false, listing: false, outfit: outfits[0], visits: [], sweets: 0, last: 0, home: -1, walkingUntil: 0,
    greetingUntil: 0, gestures: [], tea: false, lane: 1, city: 'İstanbul', family: 'komşular', trunk: [],
    seen: [], penalties: 0, arrivedAt: 0, stoves: [null, null], dishes: [], courses: [0, 0, 0, 0], guests: [],
    notice: undefined,
    parts: { dishes: 0, sets: 0, guests: 0, favourites: 0, presents: 0, wishes: 0, arrival: 0 } }
}
