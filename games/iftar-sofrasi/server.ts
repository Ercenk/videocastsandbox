import type { GameDefinition } from '../../src/protocol.ts'
import type { SeasonalState, Visitor } from '../../src/seasonal.ts'
import { InputError } from '../../server/input.ts'
import { integer, seasonalRoom, type Rules } from '../../server/seasonal.ts'
import { compareStanding, meta, dishes, guests } from './shared.ts'

function cook(p: Visitor, dish: number, stove: number, elapsed: number) {
  if (elapsed >= 150_000) throw new InputError('Ocaklar kapandı. Son konuklarını davet et.')
  if (stove === 2 && (!p.boosts.includes('stove') || elapsed >= 75_000)) throw new InputError('Komşu ocağının süresi doldu.')
  if (p.stoves[stove]) throw new InputError('Önce hazır yemeği sofraya koy.')
  const ready = elapsed + dishes[dish].seconds * 1000
  if (ready > 150_000 || (stove === 2 && ready > 75_000)) throw new InputError('Bu yemek süreye yetişmez.')
  p.stoves[stove] = { dish, ready }
}
function serve(p: Visitor, stove: number, elapsed: number) {
  const pot = p.stoves[stove]
  if (!pot || elapsed < pot.ready) throw new InputError('Yemek henüz hazır değil.')
  if (elapsed >= 180_000) throw new InputError('Tur bitti.')
  const dish = dishes[pot.dish]
  p.parts.dishes += dish.points * (elapsed >= pot.ready + 10_000 ? .5 : 1)
  p.dishes.push(pot.dish)
  p.courses[dish.course]++
  p.parts.sets = Math.min(...p.courses) * 20
  p.stoves[stove] = null
}
function seat(p: Visitor, index: number, elapsed: number) {
  const guest = guests[index]
  if (elapsed < guest.at || elapsed >= guest.until || p.guests.includes(index)) throw new InputError('Bu konuk şu anda davet edilemiyor.')
  if (p.guests.length >= Math.min(8, Math.min(...p.courses) * 2)) throw new InputError('Yeni yer açmak için dört çeşitten bir takım tamamla.')
  p.guests.push(index)
  p.last = elapsed
  p.parts.guests += 15
  if (p.dishes.includes(guest.favourite)) p.parts.favourites += 10
}
function score(p: Visitor) { p.score = p.parts.dishes + p.parts.sets + p.parts.guests + p.parts.favourites }
export const rules: Rules = {
    kind: 'iftar', duration: 180_000, bots: 6, boosts: ['stove', 'treat'],
    rank: compareStanding,
    act(p, a, elapsed) {
      if (a.kind === 'cook') cook(p, integer(a.dish, 0, 7), integer(a.stove, 0, 2), elapsed)
      else if (a.kind === 'serve') serve(p, integer(a.stove, 0, 2), elapsed)
      else if (a.kind === 'seat') seat(p, integer(a.guest, 0, 9), elapsed)
      else throw new InputError('Geçersiz mutfak işlemi.')
      score(p)
    },
    tick(p, elapsed, previous, state) {
      if (!p.bot) return
      const style = Number(p.name.match(/\d+$/)?.[0] ?? 1) % 5
      const reaction = [1250, 2500, 4000, 1750, 3000][style]
      for (let stove = 0; stove < 2; stove++) {
        const pot = p.stoves[stove]
        if (pot && elapsed >= pot.ready + reaction) serve(p, stove, elapsed)
        if (!p.stoves[stove] && elapsed < 150_000) {
          // Both stoves follow the same feasible 75-second four-course cycle.
          const schedule = [0, 2, 4, 6]
          const index = p.dishes.length + p.stoves.filter(Boolean).length
          const dish = schedule[index % 4] + (style % 2)
          const caps = state.botLevel === 'acemi' ? [7, 8, 9, 9, 10]
            : state.botLevel === 'orta' ? [7, 8, 9, 10, 11] : [7, 8, 10, 11, 12]
          if (index < caps[style] && elapsed + dishes[dish].seconds * 1000 <= 150_000) cook(p, dish, stove, elapsed)
        }
      }
      for (const [i, guest] of guests.entries()) {
        if ((i + style) % 4 !== 0 && elapsed >= guest.at && elapsed < guest.until && !p.guests.includes(i) &&
          p.guests.length < Math.min(8, Math.min(...p.courses) * 2) && Math.floor(elapsed / 1000) > Math.floor(previous / 1000)) seat(p, i, elapsed)
      }
      score(p)
    },
}
export default { meta, createRoom: (_mode: 'studio' | 'hosted') => seasonalRoom(meta, rules) } satisfies GameDefinition<SeasonalState>
