export type Entry =
  | { type: 'comment'; name: string; text: string }
  | { type: 'gift'; name: string; streakId: string; coins: number; final: boolean }

export type Command = Entry | { type: 'fill' | 'reset' }
export type PlayCommand =
  | { type: 'join'; name: string; text: string }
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

export type Message<S extends Snapshot = Snapshot> = (S & { self?: string | null }) | { type: 'error'; message: string }

export interface GameMeta {
  title: string
  brand: string
  capacity: number
  join: { word: string; title: string; button: string; chat: string }
  gifts: readonly { label: string; coins: number; hint: string; tint: string }[]
}

export interface GameRoom<S extends Snapshot = Snapshot> {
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
  mount(root: HTMLElement): (state: S, initial: boolean) => void
  toggleSound?(): Promise<boolean>
}
