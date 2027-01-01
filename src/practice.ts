import { seasonalPlayer, type Kind, type SeasonalState } from './seasonal.ts'
import { homes, square, walkingTime } from '../games/bayram-ziyareti/shared.ts'
import { dishes, guests } from '../games/iftar-sofrasi/shared.ts'
import { eventWindow, presents, roadEvents, trunkCapacity, trunkSlots } from '../games/sila-yolu/shared.ts'

export interface Guidance { selector: string; text: string; wait?: boolean }
export const goals: Record<Kind, string> = {
  bayram: 'En çok ziyareti tamamlayan kazanır. Eşitlikte şeker sayısı belirler.',
  sila: 'Hediye topla, aile dileklerini tamamla. En yüksek puan kazanır.',
  iftar: 'Dört çeşit hazırla, konuk ağırla. En yüksek puan kazanır.',
}

export function nextGuidance(state: SeasonalState, self: string | null): Guidance | undefined {
  const p = state.players.find(player => player.name === self)
  if (!p || state.phase !== 'playing') return
  const elapsed = state.now - state.starts
  if (state.kind === 'bayram') {
    if (p.home < 0) {
      const from = p.visits.length ? homes[p.visits.at(-1)!] : square
      const home = homes.filter(h => !p.visits.includes(h.id) && elapsed >= h.opensAt)
        .sort((a, b) => walkingTime(from, a) - walkingTime(from, b))[0]
      return home && { selector: `.house[data-home="${home.id}"]`, text: 'Ziyaret için bu kapıya dokun.' }
    }
    if (elapsed < p.walkingUntil) return { selector: '.world-score', text: 'Kapıya doğru yürüyorsun.', wait: true }
    if (p.gestures.length === 0) return { selector: '.hand-target', text: '1. selam: ele dokun veya aşağı kaydır.' }
    if (p.gestures.length === 1) return {
      selector: '.hand-target', text: elapsed < p.seen[0] + 4000 ? 'Halka dolunca yeniden selamla.' : '2. selam: şimdi ele yeniden dokun.',
      wait: elapsed < p.seen[0] + 4000,
    }
    return { selector: '.tray-target', text: elapsed < p.greetingUntil ? 'Şeker tepsisi hazırlanıyor.' : 'Şekerini al: tepsiye dokun.', wait: elapsed < p.greetingUntil }
  }
  if (state.kind === 'iftar') {
    const ready = p.stoves.findIndex(pot => pot && elapsed >= pot.ready)
    if (ready >= 0) return { selector: `.stove[data-stove="${ready}"]`, text: 'Hazır yemeği sun: tencereye dokun.' }
    const guest = guests.findIndex((g, i) => elapsed >= g.at && elapsed < g.until && !p.guests.includes(i))
    if (guest >= 0 && p.guests.length < Math.min(8, Math.min(...p.courses) * 2)) {
      return { selector: `.guest-target[data-guest="${guest}"]`, text: 'Takım hazır! Komşunu sofraya çağır.' }
    }
    const free = p.stoves.findIndex((pot, i) => !pot && (i < 2 || p.boosts.includes('stove') && elapsed < 75000))
    if (free >= 0 && elapsed < 150000) {
      const counts = [...p.courses]
      p.stoves.forEach(pot => { if (pot) counts[dishes[pot.dish].course]++ })
      const course = counts.indexOf(Math.min(...counts))
      const dish = dishes.findIndex(d => d.course === course && elapsed + d.seconds * 1000 <= (free === 2 ? 75000 : 150000))
      if (dish >= 0) return { selector: `.dish-target[data-dish="${dish}"]`, text: `${['Çorba', 'Yan yemek', 'Tatlı', 'Ana yemek'][course]}: dokun, boş ocakta pişsin.` }
    }
    const cooking = p.stoves.findIndex(Boolean)
    if (cooking >= 0) return { selector: `.stove[data-stove="${cooking}"]`, text: 'Pişiyor; halkanın dolmasını bekle.', wait: true }
    return { selector: '.course-slots', text: 'Bir takım, iki konuk; komşunu bekle.', wait: true }
  }
  if (p.arrivedAt) return
  const hazard = roadEvents.find(e => e.kind === 'roadworks' && e.lane === p.lane && e.at + eventWindow / 2 > elapsed && e.at < elapsed + 1500)
  const gift = roadEvents.find(e => e.kind === 'present' && !p.seen.includes(e.id) && e.at + eventWindow / 2 > elapsed
    && trunkSlots(p) + presents[e.present].slots <= trunkCapacity(p))
  const lane = hazard ? (p.lane === 2 ? 1 : p.lane + 1) : gift?.lane
  if (lane === undefined) return { selector: '.sila-cargo', text: 'İstemediğin hediyeden uzak dur.', wait: true }
  const next = p.lane + Math.sign(lane - p.lane)
  return { selector: `.sila-lane-target[data-lane="${next}"]`, text: hazard ? 'Yol çalışması! Açık şeride geç.' : lane === p.lane
    ? 'Şeritte kal; hediyeyi geçerken alırsın.'
    : 'Hediyeye gitmek için bu şeride dokun.', wait: next === p.lane }
}

// This state never leaves the browser or joins a room. Only its instructional
// clock is shortened/paused; live game time and score are never altered.
export function createPractice(kind: Kind, now: number) {
  const p = seasonalPlayer('Sen')
  const state: SeasonalState = { type: 'state', kind, now: 0, count: 1, feed: [], phase: 'playing', starts: 0,
    ends: kind === 'sila' ? 240000 : 180000, next: 0, resultsAt: 0, round: 0, players: [p], queue: [], totals: {}, street: 0 }
  let previous = now
  let done = false
  const gift = roadEvents.filter(e => e.kind === 'present').find(e => e.lane !== 1)!
  const hazard = roadEvents.find(e => e.kind === 'roadworks' && e.lane === gift.lane && e.at > gift.at)!
  let driving: 'gift' | 'collected' | 'hazard' = 'gift', collectedAt = 0
  if (kind === 'sila') state.now = gift.at
  function tick(at: number) {
    const dt = Math.max(0, at - previous); previous = at
    if (done) return
    if (kind === 'bayram' && p.home >= 0) {
      const until = p.gestures.length ? Math.max(p.greetingUntil, p.seen[0] + 4000) : p.walkingUntil
      state.now = Math.max(state.now, Math.min(until, state.now + dt))
    }
    if (kind === 'iftar') {
      const pending = p.stoves.filter(pot => pot !== null)
      if (pending.length && !pending.some(pot => state.now >= pot.ready)) state.now = Math.min(Math.min(...pending.map(pot => pot.ready)), state.now + dt * 5)
      if (Math.min(...p.courses) > 0) {
        const visitor = guests.find(g => g.until > state.now)
        if (visitor) state.now = Math.max(state.now, visitor.at + 100)
      }
    }
    if (kind === 'sila') {
      if (driving === 'gift' && p.lane === gift.lane) {
        state.now = Math.min(gift.at + eventWindow / 2, state.now + dt / 2)
        if (state.now === gift.at + eventWindow / 2) {
          p.trunk.push(gift.present); p.seen.push(gift.id); p.parts.presents = presents[gift.present].points
          p.score = p.parts.presents; driving = 'collected'; collectedAt = at
        }
      } else if (driving === 'collected' && at - collectedAt >= 1000) {
        driving = 'hazard'; state.now = hazard.at
      } else if (driving === 'hazard' && p.lane !== hazard.lane) {
        state.now = Math.min(hazard.at + eventWindow / 2, state.now + dt / 2)
        done = state.now === hazard.at + eventWindow / 2
      }
    }
  }
  return {
    state, get done() { return done },
    tick,
    act(a: Record<string, unknown>, at: number) {
      tick(at)
      if (done) return false
      if (kind === 'bayram') {
        if (a.kind === 'visit' && a.home === 0 && p.home < 0) {
          p.home = 0; p.walkingUntil = state.now + 1000; p.greetingUntil = p.walkingUntil + 7000
        } else if (a.kind === 'greet' && p.home === 0 && state.now >= p.walkingUntil && p.gestures.length < 2
          && ['tap', 'down', 'up', 'heart'].includes(String(a.gesture))
          && (!p.gestures.length || a.gesture === (p.gestures[0] === 'down' ? 'up' : p.gestures[0]))
          && (!p.gestures.length || state.now >= p.seen[0] + 4000)) {
          p.gestures.push(String(a.gesture)); p.seen.push(state.now)
        } else if (a.kind === 'complete' && p.gestures.length === 2 && state.now >= p.greetingUntil) {
          p.visits.push(0); p.sweets = 3; p.score = 1; p.home = -1; done = true
        } else return false
      } else if (kind === 'sila') {
        const lane = driving === 'gift' ? gift.lane : driving === 'hazard' ? 1 : undefined
        if (a.kind !== 'lane' || typeof a.lane !== 'number' || Math.abs(a.lane - p.lane) !== 1 || a.lane !== lane) return false
        p.lane = a.lane
      } else if (a.kind === 'cook') {
        if (!Number.isInteger(a.dish) || !Number.isInteger(a.stove)) return false
        const dish = Number(a.dish), stove = Number(a.stove)
        if (!dishes[dish] || stove < 0 || stove > 1 || p.stoves[stove]) return false
        p.stoves[stove] = { dish, ready: state.now + dishes[dish].seconds * 1000 }
      } else if (a.kind === 'serve') {
        const stove = Number(a.stove), pot = p.stoves[stove]
        if (!pot || state.now < pot.ready) return false
        p.dishes.push(pot.dish); p.courses[dishes[pot.dish].course]++
        p.parts.dishes += dishes[pot.dish].points; p.parts.sets = Math.min(...p.courses) * 20
        p.stoves[stove] = null
      } else if (a.kind === 'seat') {
        const i = Number(a.guest), guest = guests[i]
        if (!guest || Math.min(...p.courses) === 0 || state.now < guest.at || state.now >= guest.until) return false
        p.guests.push(i); p.parts.guests = 15; done = true
      } else return false
      p.score = kind === 'iftar' ? p.parts.dishes + p.parts.sets + p.parts.guests : p.score
      if (kind === 'iftar' && Math.min(...p.courses) > 0) tick(at)
      return true
    },
    guidance(): Guidance | undefined {
      if (kind === 'bayram' && p.home < 0 && !done) return { selector: '.house[data-home="0"]', text: 'İlk ziyaret için bu kapıya dokun.' }
      if (kind === 'sila' && !done) {
        if (driving === 'collected') return { selector: '.sila-cargo', text: 'Hediye bagajda! Sırada yol çalışması.', wait: true }
        const waiting = p.lane === (driving === 'gift' ? gift.lane : 1)
        return { selector: `.sila-lane-target[data-lane="${driving === 'gift' ? gift.lane : 1}"]`,
          text: driving === 'gift' ? waiting ? 'Şeritte kal; hediye sana geliyor.' : 'Hediye için parlayan şeride dokun.'
            : waiting ? 'Açık şerittesin; engeli geçiyorsun.' : 'Yol çalışması! Açık şeride dokun.', wait: waiting }
      }
      return nextGuidance(state, p.name)
    },
  }
}
