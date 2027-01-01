import bayram from '../games/bayram-ziyareti/server.ts'
import sila from '../games/sila-yolu/server.ts'
import iftar from '../games/iftar-sofrasi/server.ts'
import { roadEvents } from '../games/sila-yolu/shared.ts'
import { dishes, guests } from '../games/iftar-sofrasi/shared.ts'
import type { Kind, Visitor } from '../src/seasonal.ts'

export const seasonalGames = { bayram, sila, iftar }
export function skilledActions(kind: Kind, p: Visitor, elapsed: number, boost = false) {
  const actions: Record<string, unknown>[] = []
  const act = (action: Record<string, unknown>) => { actions.push(action) }
  if (kind === 'bayram') {
    const route = [0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11, 15, 14]
    if (p.home === -1 && p.visits.length < route.length) act({ kind: 'visit', home: route[p.visits.length] })
    else if (p.home !== -1 && elapsed >= p.walkingUntil) {
      if (!p.gestures.length || p.gestures.length === 1 && elapsed >= p.seen[0] + 4000) act({ kind: 'greet', gesture: 'tap' })
      else if (p.gestures.length === 2 && elapsed >= p.greetingUntil) act({ kind: 'complete' })
    }
  } else if (kind === 'sila' && !p.arrivedAt) {
    const upcoming = roadEvents.find(e => e.kind === 'present' && e.at - 1000 <= elapsed && elapsed < e.at + 1000)
    const wanted = upcoming && [8000, 12000, 16000, 28000, 36000].includes(upcoming.at) ? upcoming : undefined
    const hazard = roadEvents.find(e => e.kind === 'roadworks' && elapsed >= e.at && elapsed < e.at + 1000)
    let lane = wanted?.lane ?? p.lane
    if (upcoming && !wanted && lane === upcoming.lane) lane = (lane + 1) % 3
    if (hazard && lane === hazard.lane) lane = (lane + 1) % 3
    if (lane !== p.lane && elapsed >= p.last) act({ kind: 'lane', lane: p.lane + Math.sign(lane - p.lane) })
  } else if (kind === 'iftar') {
    for (let stove = 0; stove < (boost ? 3 : 2); stove++) {
      const pot = p.stoves[stove]
      if (pot && elapsed >= pot.ready + 750) {
        act({ kind: 'serve', stove }); p.dishes.push(pot.dish); p.courses[dishes[pot.dish].course]++; p.stoves[stove] = null
      }
      if (!p.stoves[stove]) {
        const dish = [0, 2, 4, 6][(p.dishes.length + p.stoves.filter(Boolean).length) % 4]
        if (elapsed + dishes[dish].seconds * 1000 <= (stove === 2 ? 75_000 : 150_000)) {
          act({ kind: 'cook', dish, stove }); p.stoves[stove] = { dish, ready: elapsed + dishes[dish].seconds * 1000 }
        }
      }
    }
    for (const [guest, g] of guests.entries()) {
      if (elapsed >= g.at && elapsed < g.until && !p.guests.includes(guest)
        && p.guests.length < Math.min(8, Math.min(...p.courses) * 2)) {
        act({ kind: 'seat', guest }); p.guests.push(guest)
      }
    }
  }
  return actions
}

export function skilledRun(kind: Kind, boost = false) {
  const room = seasonalGames[kind].createRoom('studio')
  room.join('Ayşe', 0)
  if (boost) room.act!('Ayşe', { kind: 'boost', item: 'stove' }, 0)
  room.expire(10_000)
  for (let elapsed = 250; elapsed < (kind === 'sila' ? 240_000 : 180_000); elapsed += 250) {
    const now = 10_000 + elapsed
    room.expire(now)
    const p = room.snapshot(now).players.find(p => !p.bot)!
    for (const action of skilledActions(kind, p, elapsed, boost)) room.act!('Ayşe', action, now)
  }
  room.expire(250_000)
  return room.snapshot(250_000)
}
