import type { GameDefinition } from '../../src/protocol.ts'
import type { SeasonalState, Visitor } from '../../src/seasonal.ts'
import { InputError } from '../../server/input.ts'
import { integer, seasonalRoom } from '../../server/seasonal.ts'
import type { Rules } from '../../server/seasonal.ts'
import { compareStanding, greetingMs, homes, meta, rideSavingMs, square, teaMs, walkMs, walkingTime } from './shared.ts'

const duration = 180_000

function act(p: Visitor, a: Record<string, unknown>, elapsed: number, _state: SeasonalState): void {
  if (!Number.isFinite(elapsed) || elapsed < p.arrivedAt || elapsed < 0 || elapsed >= duration) {
    throw new InputError('Ziyaret süresi doldu veya işlem sırası geçersiz.')
  }
  if (a.kind === 'visit') {
    const home = integer(a.home, 0, homes.length - 1)
    if (p.home !== -1) throw new InputError('Önce bu ziyareti tamamlayın.')
    if (p.visits.includes(home)) throw new InputError('Bu evi zaten ziyaret ettiniz.')
    if (elapsed < homes[home].opensAt) throw new InputError('Bu ev ilk dakikadan sonra açılır.')
    if (a.ride !== undefined && typeof a.ride !== 'boolean') throw new InputError('Geçersiz araç seçimi.')
    const from = p.visits.length ? homes[p.visits[p.visits.length - 1]] : square
    let walking = walkingTime(from, homes[home])
    if (a.ride === true) {
      if (p.bot || !p.boosts.includes('ride') || p.trunk.length) throw new InputError('Bu tur için kullanılabilir araç yok.')
      if (walking <= walkMs) throw new InputError('Bu ev zaten en kısa yürüme mesafesinde.')
      walking -= Math.min(rideSavingMs, walking - walkMs)
      // Bayram uses trunk for the single ridden-to home; it survives subsequent visits.
      p.trunk.push(home)
    }
    p.home = home
    p.walkingUntil = elapsed + walking
    p.greetingUntil = p.walkingUntil + greetingMs
    p.gestures = []
    p.seen = []
    p.tea = false
  } else {
    if (p.home === -1) throw new InputError('Önce bir ev seçin.')
    if (elapsed < p.walkingUntil) throw new InputError('Önce kapıya ulaşın.')
    if (a.kind === 'greet') {
      const gesture = a.gesture
      const first = p.gestures[0]
      const expected = first === 'down' ? 'up' : first
      if (typeof gesture !== 'string' || p.gestures.length >= 2 ||
        (!first && !['down', 'heart', 'tap'].includes(gesture)) ||
        (first && gesture !== expected)) {
        throw new InputError('Selamlamayı sırayla tamamlayın.')
      }
      p.gestures.push(gesture)
      // seen holds server timestamps for the two equal-timing greeting steps.
      p.seen.push(elapsed)
    } else if (a.kind === 'tea') {
      if (!homes[p.home].tea || typeof a.value !== 'boolean' || p.tea) throw new InputError('Geçersiz çay seçimi.')
      if (a.value) {
        p.tea = true
        p.greetingUntil += teaMs
      }
    } else if (a.kind === 'complete') {
      if (p.gestures.length !== 2 || elapsed < p.greetingUntil) throw new InputError('Selamlama henüz tamamlanmadı.')
      const drift = Math.max(p.seen[0] - p.walkingUntil, Math.abs(p.seen[1] - p.seen[0] - 4_000))
      const sweets = drift <= 1_000 ? 3 : drift <= 2_500 ? 2 : 1
      p.visits.push(p.home)
      p.score = p.visits.length
      p.sweets += sweets + (p.tea ? 3 : 0)
      p.last = elapsed
      p.home = -1
      p.walkingUntil = p.greetingUntil = 0
      p.gestures = []
      p.seen = []
      p.tea = false
    } else {
      throw new InputError('Geçersiz işlem.')
    }
  }
  // arrivedAt is the last accepted action time in this game, not a client timestamp.
  p.arrivedAt = elapsed
}

function tick(p: Visitor, elapsed: number, _previous: number, state: SeasonalState): void {
  if (!p.bot || elapsed >= duration) return
  const style = Math.max(0, Number(p.name.match(/\d+$/)?.[0] ?? 1) - 1) % 5
  const caps = state.botLevel === 'acemi' ? [7, 7, 8, 8, 9]
    : state.botLevel === 'orta' ? [8, 9, 10, 10, 11] : [7, 9, 10, 12, 13]
  if (p.visits.length >= caps[style]) return
  if (p.home === -1) {
    if (p.visits.length && elapsed < p.last + 500 + style * 250) return
    const from = p.visits.length ? homes[p.visits[p.visits.length - 1]] : square
    const home = !p.visits.length ? homes[[0, 1, 4, 5, 8][style]] : homes.filter(h => !p.visits.includes(h.id) && elapsed >= h.opensAt)
      .sort((a, b) => walkingTime(from, a) - walkingTime(from, b) || a.id - b.id)[0]
    if (home) act(p, { kind: 'visit', home: home.id }, elapsed, state)
  } else if (elapsed >= p.walkingUntil + [250, 1500, 3000, 750, 1250][style]) {
    if (!p.gestures.length) {
      if (homes[p.home].tea) act(p, { kind: 'tea', value: true }, elapsed, state)
      act(p, { kind: 'greet', gesture: 'down' }, elapsed, state)
    } else if (p.gestures.length === 1 && elapsed >= p.seen[0] + [4_000, 2_500, 3_000, 4_000, 4_000][style]) {
      act(p, { kind: 'greet', gesture: 'up' }, elapsed, state)
    } else if (p.gestures.length === 2 && elapsed >= p.greetingUntil) {
      act(p, { kind: 'complete' }, elapsed, state)
    }
  }
}

export const rules: Rules = {
  kind: 'bayram',
  duration,
  bots: 6,
  boosts: ['ride', 'sweets'],
  act,
  tick,
  rank: compareStanding,
}

export default {
  meta,
  createRoom: (_mode: 'studio' | 'hosted') => seasonalRoom(meta, rules),
} satisfies GameDefinition<SeasonalState>
