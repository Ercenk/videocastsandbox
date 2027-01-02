import { randomUUID } from 'node:crypto'
import { InputError } from '../../server/input.ts'
import type { Activity, Entry, GameDefinition, GameRoom } from '../../src/protocol.ts'
import { meta, type Party, type Guest, type Action } from './shared.ts'

const { capacity } = meta
const djDuration = 15_000
const descriptions: Record<Action, string> = {
  splash: 'Made a splash',
  vip: 'Went VIP',
  pop: 'Confetti pop',
  dj: 'DJ pass',
}

class Pool implements GameRoom<Party> {
  private readonly hosted: boolean
  private guests = new Map<string, Guest>()
  private completed = new Set<string>()
  private feed: Activity[] = []
  private queue: string[] = []
  private dj: Party['dj'] = null

  constructor(mode: 'studio' | 'hosted') {
    this.hosted = mode === 'hosted'
  }

  get size() { return this.guests.size }

  has(name: string) { return this.guests.has(name.toLowerCase()) }

  remove(name: string, now: number) {
    this.guests.delete(name.toLowerCase())
    this.queue = this.queue.filter(queued => queued.toLowerCase() !== name.toLowerCase())
    if (this.dj?.name.toLowerCase() === name.toLowerCase()) {
      const next = this.queue.shift()
      this.dj = next ? { name: next, until: now + djDuration } : null
    }
  }

  join(name: string, now: number): Guest {
    const key = name.toLowerCase()
    const existing = this.guests.get(key)
    if (existing) return existing
    if (this.guests.size >= capacity) throw new InputError(`Pool is full (${capacity} guests).`)
    const guest = { name, coins: 0, joinedAt: now, vipUntil: 0, splashUntil: 0 }
    this.guests.set(key, guest)
    return guest
  }

  receive(entry: Entry, now: number): boolean {
    switch (entry.type) {
      case 'comment': {
        const { name } = this.join(entry.name, now)
        this.feed.unshift({ id: randomUUID(), at: now, name, action: 'comment', text: entry.text, coins: 0 })
        break
      }
      case 'gift': {
        const key = `${entry.name.toLowerCase()}:${entry.streakId}`
        if (!entry.final || this.completed.has(key)) return false
        const { coins } = entry
        const action = coins < 5 ? 'splash' : coins < 30 ? 'vip' : coins < 100 ? 'pop' : 'dj'
        if (this.hosted && action === 'dj' && (this.queue.length >= capacity ||
          this.queue.filter(name => name.toLowerCase() === entry.name.toLowerCase()).length >= 3)) {
          throw new InputError('DJ queue full. Try again after a turn.')
        }
        const guest = this.join(entry.name, now)
        this.completed.add(key)
        guest.coins += coins
        if (action === 'splash') guest.splashUntil = now + 3_000
        if (action === 'vip') guest.vipUntil = now + 20_000
        if (action === 'dj') {
          if (this.dj) this.queue.push(guest.name)
          else this.dj = { name: guest.name, until: now + djDuration }
        }
        this.feed.unshift({ id: randomUUID(), at: now, name: guest.name, action, text: descriptions[action], coins })
        break
      }
    }
    this.feed.splice(15)
    return true
  }

  nextDeadline() {
    let next = this.dj?.until ?? Infinity
    for (const guest of this.guests.values()) {
      if (guest.splashUntil) next = Math.min(next, guest.splashUntil)
      if (guest.vipUntil) next = Math.min(next, guest.vipUntil)
    }
    return next === Infinity ? undefined : next
  }

  expire(now: number): boolean {
    let changed = false
    for (const guest of this.guests.values()) {
      for (const field of ['splashUntil', 'vipUntil'] as const) {
        if (guest[field] && guest[field] <= now) {
          guest[field] = 0
          changed = true
        }
      }
    }
    while (this.dj && this.dj.until <= now) {
      const name = this.queue.shift()
      this.dj = name ? { name, until: this.dj.until + djDuration } : null
      changed = true
    }
    return changed
  }

  snapshot(now: number): Party {
    const guests = Array.from(this.guests.values(), guest => ({ ...guest }))
    const hosts = guests.filter(g => g.coins > 0).sort((a, b) => b.coins - a.coins).slice(0, 5)
    return {
      type: 'state', now, count: this.size, guests, hosts, dj: this.dj, queue: [...this.queue], feed: [...this.feed],
    }
  }
}

export default { meta, createRoom: mode => new Pool(mode) } satisfies GameDefinition<Party>
