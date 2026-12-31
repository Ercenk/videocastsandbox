import { randomUUID } from 'node:crypto'
import { capacity, type Action, type Activity, type Entry, type Guest, type Party } from '../src/protocol.ts'
import { InputError } from './input.ts'

const djDuration = 15_000
const descriptions: Record<Action, string> = {
  splash: 'Made a splash',
  vip: 'Went VIP',
  pop: 'Confetti pop',
  dj: 'DJ pass',
}

export class Room {
  private guests = new Map<string, Guest>()
  private completed = new Set<string>()
  private feed: Activity[] = []
  private queue: string[] = []
  private dj: Party['dj'] = null

  get size() { return this.guests.size }

  has(name: string) { return this.guests.has(name.toLowerCase()) }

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
        const guest = this.join(entry.name, now)
        this.completed.add(key)
        const { coins } = entry
        guest.coins += coins
        const action = coins < 5 ? 'splash' : coins < 30 ? 'vip' : coins < 100 ? 'pop' : 'dj'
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
      type: 'state', now, guests, hosts, dj: this.dj, queue: [...this.queue], feed: [...this.feed],
    }
  }
}

export function roomClock(room: Pick<Room, 'snapshot' | 'expire'>, publish: (state: Party) => void) {
  let timer: NodeJS.Timeout | undefined

  function broadcast(now: number) {
    const state = room.snapshot(now)
    publish(state)
    clearTimeout(timer)
    const deadlines = state.guests.flatMap(g => [g.splashUntil, g.vipUntil]).filter(Boolean)
    if (state.dj) deadlines.push(state.dj.until)
    if (deadlines.length) schedule(Math.min(...deadlines))
  }

  function schedule(deadline: number) {
    timer = setTimeout(() => {
      const now = Date.now()
      if (now < deadline) schedule(deadline)
      else if (room.expire(now)) broadcast(now)
    }, deadline - Date.now())
  }

  return { broadcast, stop: () => clearTimeout(timer) }
}
