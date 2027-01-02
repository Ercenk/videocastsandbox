import type { RecordsPort } from './seasonal-records.ts'

export type Entry =
  | { type: 'comment'; name: string; text: string }
  | { type: 'gift'; name: string; streakId: string; coins: number; final: boolean }

export type Command = Entry | { type: 'fill' | 'reset' }
export type PlayCommand =
  | { type: 'join'; name: string; text: string; listing?: boolean }
  | { type: 'action'; action: Record<string, unknown> }
  | { type: 'comment'; text: string }
  | { type: 'gift'; streakId: string; coins: number }

export interface Activity {
  id: string
  at: number
  name: string
  action: string
  text: string
  coins: number
}

export interface Snapshot {
  type: 'state'
  now: number
  count: number
  feed: Activity[]
}

export type Message<S extends Snapshot = Snapshot> = (S & { self?: string | null }) | { type: 'error'; message: string; code?: 'quota-full' }

export interface GameAvailability {
  slug: string
  quota: number
  taken: number
}

export interface GameAvailabilitySnapshot {
  games: GameAvailability[]
}

export interface GameMeta {
  direct?: boolean
  title: string
  brand: string
  capacity: number
  join: { word: string; title: string; button: string; chat: string }
  gifts: readonly { label: string; coins: number; hint: string; tint: string }[]
}

export interface GameRoom<S extends Snapshot = Snapshot> {
  setRecords?(records: RecordsPort): void
  admission?(name?: string): { open: boolean; phase: string; humans: number; starts: number; next: number; queued: boolean }
  transfer?(name: string, destination: GameRoom, now: number): void
  act?(name: string, action: Record<string, unknown>, now: number): boolean
  connection?(name: string, connected: boolean, now: number): void
  remove?(name: string, now: number): void
  abort?(): void
  participant?(name: string): object | undefined
  observe?(event: 'visits'): void
  readonly size: number
  has(name: string): boolean
  join(name: string, now: number): void
  receive(entry: Entry, now: number): boolean
  expire(now: number): boolean
  nextDeadline(): number | undefined
  snapshot(now: number): S
}

export interface GameDefinition<S extends Snapshot = Snapshot> {
  meta: GameMeta
  createRoom(mode: 'studio' | 'hosted'): GameRoom<S>
}

export interface GameClient<S extends Snapshot = Snapshot> {
  meta: GameMeta
  icon: string
  giftIcon(index: number): string
  score(state: S, name: string): number
  mount(root: HTMLElement, controls?: GameControls): (state: S, initial: boolean) => void
  toggleSound?(): Promise<boolean>
}

export interface GameControls {
  send(action: Record<string, unknown>): void
  self(): string | null
  capture: boolean
}
