import type { Kind, Visitor } from './seasonal.ts'
import { compareStanding as compareBayram } from '../games/bayram-ziyareti/shared.ts'
import { compareStanding as compareIftar } from '../games/iftar-sofrasi/shared.ts'
import { compareStanding as compareSila, projectedScore, rivalChanges, type RivalEvent } from '../games/sila-yolu/shared.ts'

export function competitionView(kind: Kind, players: readonly Visitor[], focus: string) {
  const compare = kind === 'bayram' ? compareBayram : kind === 'iftar' ? compareIftar
    : (a: Visitor, b: Visitor) => compareSila(a, b, true)
  const field = [...players].sort(compare)
  const index = field.findIndex(p => p.name === focus)
  const key = (p: Visitor) => kind === 'bayram' ? `${p.visits.length}:${p.sweets}` : kind === 'sila' ? projectedScore(p) : p.score
  const subject = field[index]
  return { field, rank: index + 1, ahead: field[index - 1], behind: index >= 0 ? field[index + 1] : undefined,
    neutral: !subject || field.every(p => key(p) === key(subject)) }
}

export function standingGap(kind: Kind, a: Visitor, b: Visitor): { value: number; unit: 'ziyaret' | 'şeker' | 'puan' } {
  if (kind === 'bayram') {
    const visits = Math.abs(a.visits.length - b.visits.length)
    if (visits || a.sweets === b.sweets) return { value: visits, unit: 'ziyaret' }
    return { value: Math.abs(a.sweets - b.sweets), unit: 'şeker' }
  }
  return { value: Math.abs(kind === 'sila' ? projectedScore(a) - projectedScore(b) : a.score - b.score), unit: 'puan' }
}

export function competitionEvents(kind: Kind, before: readonly Visitor[], after: readonly Visitor[], focus: string): RivalEvent[] {
  if (kind === 'sila') return rivalChanges(before, after, focus)
  const previous = competitionView(kind, before, focus), current = competitionView(kind, after, focus)
  if (!previous.rank || !current.rank) return []
  const events: RivalEvent[] = []
  for (const [index, rival] of current.field.entries()) {
    if (rival.name === focus) continue
    const oldIndex = previous.field.findIndex(p => p.name === rival.name)
    const old = previous.field[oldIndex]
    if (!old) continue
    const rank = index + 1, oldRank = oldIndex + 1
    if (oldRank < previous.rank && rank > current.rank) events.push({ kind: 'overtake', text: `Öne geçtin: ${rival.name}`, priority: 0 })
    if (oldRank > previous.rank && rank < current.rank) events.push({ kind: 'overtaken', text: `Öne geçti: ${rival.name}`, priority: 0 })
    if (Math.abs(rank - current.rank) > 2 && Math.abs(oldRank - previous.rank) > 2) continue
    if (kind === 'bayram' && rival.visits.length > old.visits.length) {
      events.push({ kind: 'visit', text: `Ziyaret tamamlandı · ${rival.name} · ${rival.visits.length} ziyaret`, priority: 1 })
    } else if (kind === 'iftar') {
      if (rival.guests.length > old.guests.length) events.push({ kind: 'guest', text: `Sofrada ${rival.guests.length} konuk · ${rival.name}`, priority: 1 })
      else if (Math.min(...rival.courses) > Math.min(...old.courses)) {
        events.push({ kind: 'set', text: `Takım tamamlandı · ${rival.name} · ${Math.min(...rival.courses)} takım`, priority: 1 })
      }
    }
  }
  return events.sort((a, b) => a.priority - b.priority)
}
