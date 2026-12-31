export const capacity = 80

export type Entry =
  | { type: 'comment'; name: string; text: string }
  | { type: 'gift'; name: string; streakId: string; coins: number; final: boolean }

export type Command = Entry | { type: 'fill' | 'reset' }
export type PlayCommand =
  | { type: 'join'; name: string; text: string }
  | { type: 'comment'; text: string }
  | { type: 'gift'; streakId: string; coins: number }

export type Action = 'splash' | 'vip' | 'pop' | 'dj'

export interface Guest {
  name: string
  coins: number
  joinedAt: number
  vipUntil: number
  splashUntil: number
}

export interface Activity {
  id: string
  at: number
  name: string
  action: Action | 'comment'
  text: string
  coins: number
}

export interface Party {
  type: 'state'
  now: number
  guests: Guest[]
  hosts: Guest[]
  dj: { name: string; until: number } | null
  queue: string[]
  feed: Activity[]
}

export type Message = (Party & { self?: string | null }) | { type: 'error'; message: string }
