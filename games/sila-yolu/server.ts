import type { GameDefinition } from '../../src/protocol.ts'
import type { BotLevel, SeasonalState, Visitor } from '../../src/seasonal.ts'
import { familyNames } from '../../src/seasonal.ts'
import { InputError } from '../../server/input.ts'
import { integer, seasonalRoom, type Rules } from '../../server/seasonal.ts'
import {
  driveTime, eventWindow, laneCooldown, meta, presents, roadEvents, roundDuration,
  scoreBreakdown, stopAt, trunkCapacity, trunkSlots, compareStanding,
} from './shared.ts'

function updateScore(p: Visitor) {
  Object.assign(p.parts, scoreBreakdown(p))
  p.score = p.parts.presents + p.parts.wishes + p.parts.arrival
}

function move(p: Visitor, lane: unknown, elapsed: number) {
  const next = integer(lane, 0, 2)
  if (Math.abs(next - p.lane) !== 1) throw new InputError('Bir seferde yalnızca yan şeride geçin.')
  if (elapsed < p.last) throw new InputError('Şerit değiştirmek için kısa bir süre bekleyin.')
  p.lane = next
  p.last = elapsed + laneCooldown
}

function pickup(p: Visitor, event: Extract<typeof roadEvents[number], { kind: 'present' }>, at: number) {
  if (trunkSlots(p) + presents[event.present].slots > trunkCapacity(p)) {
    p.notice = { item: event.id, message: `${presents[event.present].name} bagaja sığmadı · Molada yer aç`, at }
    return
  }
  p.trunk.push(event.present)
  p.seen.push(event.id)
}

function botDrive(p: Visitor, elapsed: number, level?: BotLevel) {
  const style = Number(p.name.match(/\d+$/)?.[0] ?? 0)
  const plan = Math.max(0, style - 1) % 7
  const slots = [6, 7, 8, 9, 10, 9, 8][plan]
  const budget = [60, 75, 90, 105, 115, 85, 100][plan] * (level === 'acemi' ? .75 : level === 'orta' ? .9 : 1)
  const cargo = p.trunk.reduce((sum, item) => sum + presents[item].points, 0)
  const fitsPlan = (item: number) => trunkSlots(p) + presents[item].slots <= slots && cargo + presents[item].points <= budget
  const hazard = roadEvents.find(e => e.kind === 'roadworks'
    && e.at + eventWindow / 2 > elapsed && e.at + eventWindow / 2 <= elapsed + 1_000)
  const upcoming = roadEvents.find(e => e.kind === 'present'
    && e.at <= elapsed + 1_000 && e.at + eventWindow / 2 > elapsed)
  const wanted = upcoming?.kind === 'present' && upcoming.id % 4 !== style % 4 && fitsPlan(upcoming.present)
  let lane = wanted ? upcoming.lane : p.lane
  if (upcoming && !wanted && lane === upcoming.lane) lane = (lane + (style % 2 ? 1 : 2)) % 3
  if (hazard && lane === hazard.lane) lane = (hazard.lane + (style % 2 ? 1 : 2)) % 3
  if (lane !== p.lane && elapsed >= p.last) move(p, p.lane + Math.sign(lane - p.lane), elapsed)
}

export const rules: Rules = {
  kind: 'sila',
  duration: roundDuration,
  bots: 8,
  boosts: ['rack', 'tea'],
  act(p, action, elapsed) {
    if (action.kind === 'profile') {
      const city = typeof action.city === 'string' ? action.city.trim().normalize('NFC') : ''
      if (city.length < 2 || city.length > 32
        || !/^[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+(?:[ '-][A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+)*$/u.test(city)) {
        throw new InputError('Şehir adı için 2–32 Türkçe harf kullanın.')
      }
      if (typeof action.family !== 'string' || !familyNames.includes(action.family)) {
        throw new InputError('Sizi karşılayacak kişileri listeden seçin.')
      }
      p.city = city
      p.family = action.family
      return
    }
    if (p.arrivedAt) throw new InputError('Memlekete vardınız. Sonuçları bekleyin.')
    switch (action.kind) {
      case 'lane':
        move(p, action.lane, elapsed)
        break
      case 'collect': {
        const event = roadEvents[integer(action.item, 0, roadEvents.length - 1)]
        // Legacy taps only acknowledge an authoritative pickup; they never create cargo.
        if (event.kind !== 'present' || elapsed !== event.at + eventWindow / 2
          || p.lane !== event.lane || !p.seen.includes(event.id)) {
          throw new InputError('Hediye için geçiş anında aynı şeritte olun; hediyeler kendiliğinden alınır.')
        }
        break
      }
      case 'drop': {
        if (!stopAt(elapsed)) throw new InputError('Hediye yalnızca mola yerinde bırakılır.')
        const index = integer(action.index, 0, p.trunk.length - 1)
        p.trunk.splice(index, 1)
        break
      }
      default:
        throw new InputError('Geçersiz yol işlemi.')
    }
    updateScore(p)
  },
  tick(p, elapsed, previous, state) {
    if (p.arrivedAt) return
    for (const event of roadEvents) {
      // Gifts travel from z=3 to z=33; at the midpoint they meet the car at z=18.
      const at = event.at + eventWindow / 2
      if (at <= previous || at > elapsed || at > driveTime(p) || p.seen.includes(event.id)) continue
      if (event.kind === 'present') {
        if (p.lane === event.lane) pickup(p, event, at)
      } else {
        p.seen.push(event.id)
        if (p.lane === event.lane) p.penalties += 3_000
      }
    }
    if (elapsed >= driveTime(p)) p.arrivedAt = driveTime(p)
    else if (p.bot) botDrive(p, elapsed, state.botLevel)
    updateScore(p)
  },
  rank: (a, b) => compareStanding(a, b),
}

export default { meta, createRoom: (_mode: 'studio' | 'hosted') => seasonalRoom(meta, rules) } satisfies GameDefinition<SeasonalState>
