import type { GameMeta } from '../../src/protocol.ts'
import type { SeasonalState, Visitor } from '../../src/seasonal.ts'

export const meta = {
  direct: true,
  title: 'Sıla Yolu',
  brand: 'Sıla',
  capacity: 20,
  join: { word: 'katıl', title: 'Memlekete birlikte gidelim', button: 'Yola katıl', chat: 'Yol arkadaşları' },
  gifts: [],
} satisfies GameMeta

export const presents = [
  { name: 'Çikolata', slots: 1, points: 10 },
  { name: 'Kahve', slots: 1, points: 10 },
  { name: 'Oyuncak', slots: 2, points: 24 },
  { name: 'Blender', slots: 3, points: 39 },
  { name: 'Bisiklet', slots: 4, points: 56 },
] as const

export const wishes = [0, 2, 4] as const
export const roundDuration = 240_000
export const baseDriveTime = 150_000
export const laneCooldown = 300
export const eventWindow = 2_000
export const stopDuration = 5_000
export const route = [
  { name: 'Münih', at: 0 },
  { name: 'Viyana', at: 30_000 },
  { name: 'Belgrad', at: 60_000 },
  { name: 'Sofya', at: 90_000 },
  { name: 'Kapıkule', at: 120_000 },
  { name: 'Memleket', at: baseDriveTime },
] as const

export type RoadEvent =
  | { id: number; kind: 'present'; at: number; lane: number; present: number }
  | { id: number; kind: 'roadworks'; at: number; lane: number }

// Timings are round-relative and identical for every car, including computer drivers.
export const roadEvents: readonly RoadEvent[] = [
  ...Array.from({ length: 34 }, (_, index) => ({
    kind: 'present' as const, at: 8_000 + index * 4_000,
    lane: (index * 2 + 1) % 3, present: [0, 2, 4, 1, 3][index % 5],
  })),
  ...Array.from({ length: 6 }, (_, index) => ({
    kind: 'roadworks' as const, at: 22_000 + index * 25_000, lane: (index + 1) % 3,
  })),
].sort((a, b) => a.at - b.at).map((event, id) => ({ ...event, id }))

export function elapsedTime(state: SeasonalState) {
  if (state.phase === 'waiting') return 0
  return Math.max(0, Math.min(roundDuration, state.now - state.starts))
}

export function activeEvents(elapsed: number) {
  return roadEvents.filter(e => elapsed >= e.at && elapsed < e.at + eventWindow)
}

export function stopAt(elapsed: number) {
  return route.slice(1, -1).find(stop => elapsed >= stop.at && elapsed < stop.at + stopDuration)
}

export function trunkSlots(p: Pick<Visitor, 'trunk'>) {
  return p.trunk.reduce((sum, item) => sum + presents[item].slots, 0)
}

export function trunkCapacity(p: Pick<Visitor, 'boosts'>) {
  return p.boosts.includes('rack') ? 16 : 12
}

export function driveTime(p: Pick<Visitor, 'trunk' | 'boosts' | 'penalties'>) {
  return Math.min(roundDuration, baseDriveTime + p.penalties
    + Math.max(0, trunkSlots(p) - 8) * 2_000 - (p.boosts.includes('tea') ? 10_000 : 0))
}

export function progress(p: Pick<Visitor, 'trunk' | 'boosts' | 'penalties' | 'arrivedAt'>, elapsed: number) {
  return p.arrivedAt ? 1 : Math.max(0, Math.min(1, elapsed / driveTime(p)))
}

export function arrivalPoints(arrivedAt: number) {
  return Math.max(20, 100 - Math.max(0, (arrivedAt - baseDriveTime) / 1_000))
}

export function scoreBreakdown(p: Pick<Visitor, 'trunk' | 'arrivedAt'>) {
  const counts = presents.map((_, item) => p.trunk.filter(i => i === item).length)
  let fulfilled = 0
  for (const wish of wishes) {
    if (counts[wish] > 0) { counts[wish]--; fulfilled++ }
  }
  return {
    presents: p.trunk.reduce((sum, item) => sum + presents[item].points, 0),
    wishes: fulfilled * 30,
    arrival: p.arrivedAt ? arrivalPoints(p.arrivedAt) : 0,
  }
}

export function projectedScore(p: Pick<Visitor, 'trunk' | 'boosts' | 'penalties' | 'arrivedAt'>) {
  const parts = scoreBreakdown(p)
  return parts.presents + parts.wishes + arrivalPoints(p.arrivedAt || driveTime(p))
}

export function compareStanding(a: Visitor, b: Visitor, projected = false) {
  return (projected ? projectedScore(b) - projectedScore(a) : b.score - a.score)
    || (projected ? (a.arrivedAt || driveTime(a)) - (b.arrivedAt || driveTime(b)) : a.arrivedAt - b.arrivedAt)
    || a.name.localeCompare(b.name, 'tr')
}

export function standings(players: readonly Visitor[]) {
  return [...players].sort((a, b) => compareStanding(a, b, true))
}

// z=18 is the followed car. Smaller z is ahead; ties retain the final tie-break.
export function standingDepth(driver: Visitor, focus: Visitor, field: readonly Visitor[]) {
  const ranks = field.findIndex(p => p.name === driver.name) - field.findIndex(p => p.name === focus.name)
  if (!ranks) return 18
  const points = Math.abs(projectedScore(driver) - projectedScore(focus))
  const gap = .6 + Math.abs(ranks) * .45 + points * .13
  return 18 + Math.sign(ranks) * Math.min(ranks < 0 ? 25 : 12, gap)
}

export function arrivalOrder(players: readonly Visitor[]) {
  return players.filter(p => p.arrivedAt).sort((a, b) => a.arrivedAt - b.arrivedAt || a.name.localeCompare(b.name, 'tr'))
}

export function homecomingAt(players: readonly Visitor[]) {
  return players.length && players.every(p => p.arrivedAt) ? Math.max(...players.map(p => p.arrivedAt)) + 3000 : Infinity
}

export function finishPhase(p: Visitor, players: readonly Visitor[], elapsed: number) {
  return !p.arrivedAt ? 'road' : elapsed < homecomingAt(players) ? 'finish' : 'welcome'
}

export interface RivalEvent { kind: 'overtake' | 'overtaken' | 'wish' | 'present' | 'roadworks' | 'visit' | 'set' | 'guest'; text: string; priority: number }

export function rivalChanges(before: readonly Visitor[], after: readonly Visitor[], focus: string): RivalEvent[] {
  const previous = standings(before), field = standings(after)
  const oldRank = previous.findIndex(p => p.name === focus), rank = field.findIndex(p => p.name === focus)
  if (oldRank < 0 || rank < 0) return []
  const events: RivalEvent[] = []
  for (const [i, rival] of field.entries()) {
    if (rival.name === focus) continue
    const oldIndex = previous.findIndex(p => p.name === rival.name)
    const old = previous[oldIndex]
    if (!old) continue
    if (oldIndex < oldRank && i > rank) events.push({ kind: 'overtake', text: `Öne geçtin: ${rival.name}`, priority: 0 })
    if (oldIndex > oldRank && i < rank) events.push({ kind: 'overtaken', text: `Öne geçti: ${rival.name}`, priority: 0 })
    if (Math.abs(i - rank) > 2 && Math.abs(oldIndex - oldRank) > 2) continue
    const wish = scoreBreakdown(rival).wishes - scoreBreakdown(old).wishes
    if (wish > 0) events.push({ kind: 'wish', text: `Dilek tamamlandı · ${rival.name} · +${wish}`, priority: 1 })
    else {
      const gift = roadEvents.findLast(e => e.kind === 'present' && rival.seen.includes(e.id) && !old.seen.includes(e.id))
      if (gift?.kind === 'present' && presents[gift.present].points >= 24) {
        events.push({ kind: 'present', text: `${rival.name} · ${presents[gift.present].name} aldı · +${presents[gift.present].points}`, priority: 1 })
      }
    }
    if (rival.penalties > old.penalties) events.push({ kind: 'roadworks', text: `Yol çalışmasına takıldı · ${rival.name} · +3 sn`, priority: 2 })
  }
  return events.sort((a, b) => a.priority - b.priority)
}

export function rivalFeed(changes = rivalChanges) {
  let before: readonly Visitor[] = []
  let queue: (RivalEvent & { until: number })[] = []
  let last = -Infinity
  return {
    update(players: readonly Visitor[], focus: string, now: number, busy = false) {
      const fresh = changes(before, players, focus)
      before = players
      queue = [...queue.filter(e => e.until > now), ...fresh.map(e => ({ ...e, until: now + 6000 }))]
        .sort((a, b) => a.priority - b.priority).slice(0, 3)
      if (busy || now - last < 6000 || !queue.length) return
      last = now
      return queue.shift()
    },
  }
}
