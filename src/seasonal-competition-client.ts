import type { GameControls } from './protocol.ts'
import type { Kind, SeasonalState } from './seasonal.ts'
import { competitionEvents, competitionView, standingGap } from './seasonal-competition.ts'
import { el, own, setText } from './seasonal-client.ts'
import { rivalFeed } from '../games/sila-yolu/shared.ts'

export function liveCompetition(root: HTMLElement, kind: Kind, controls?: GameControls) {
  const app = root.closest<HTMLElement>('.seasonal-app')!
  const sign = el('section', '', 'competition-sign')
  sign.setAttribute('role', 'group')
  const position = el('div', '', 'competition-position')
  position.setAttribute('aria-live', 'polite'); position.setAttribute('aria-atomic', 'true')
  const place = el('b'), fieldSize = el('span')
  position.append(place, fieldSize)
  const start = el('strong', 'Tur başladı!', 'competition-start')
  const rivals = el('div', '', 'competition-rivals')
  const chips = [false, true].map(behind => {
    const chip = el('span', '', 'competition-chip')
    chip.setAttribute('role', 'img')
    chip.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${behind ? 'M8 2v12m-5-5 5 5 5-5' : 'M8 14V2m-5 5 5-5 5 5'}" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>`
    const name = el('span'), gap = el('b')
    chip.append(name, gap); rivals.append(chip)
    return { chip, name, gap }
  })
  const personal = el('span', '', 'competition-personal')
  sign.append(position, start, rivals, personal)
  sign.hidden = true
  root.append(sign)
  let round = -1, ranked = false, previousRank = 0
  let pop: Animation | undefined
  let feed = rivalFeed((before, after, focus) => competitionEvents(kind, before, after, focus))
  return (state: SeasonalState) => {
    const subject = own(state, controls)
    const view = competitionView(kind, state.players, subject?.name ?? '')
    if (round !== state.round) {
      round = state.round; ranked = false; previousRank = 0; pop?.cancel()
      feed = rivalFeed((before, after, focus) => competitionEvents(kind, before, after, focus))
    }
    sign.hidden = state.phase !== 'playing' || !view.rank || state.round === 0
    app.classList.toggle('has-live-competition', !sign.hidden)
    if (!subject) return view
    ranked ||= !view.neutral
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) pop?.cancel()
    position.hidden = rivals.hidden = !ranked
    start.hidden = ranked
    setText(place, `${view.rank}.`); setText(fieldSize, `/${view.field.length}`)
    if (ranked && previousRank && view.rank !== previousRank && !reduced && !sign.hidden) {
      pop?.cancel()
      const color = view.rank < previousRank ? '#246e45' : '#963e4f'
      pop = place.animate([{ transform: 'scale(1)', color }, { transform: 'scale(1.2)', color, offset: .3 },
        { transform: 'scale(1)', color: '#66364f' }], { duration: 480, easing: 'ease-out' })
    }
    if (ranked) previousRank = view.rank
    const watch = subject.name !== controls?.self()
    const description = [view.ahead, view.behind].map((rival, i) => {
      const { chip, name, gap } = chips[i]
      const difference = rival && standingGap(kind, subject, rival)
      setText(name, rival?.name ?? (i ? 'Son sıradasın' : 'Lidersin'))
      setText(gap, difference ? `${difference.value} ${difference.unit}` : '')
      const text = rival ? `${i ? 'Arkanda' : 'Önünde'}: ${rival.name}, ${difference!.value} ${difference!.unit} fark.`
        : i ? 'Arkanda oyuncu yok.' : 'Lidersin.'
      chip.setAttribute('aria-label', text)
      return text
    })
    setText(personal, kind === 'bayram' ? `${subject.visits.length} ziyaret · ${subject.sweets} şeker`
      : `${subject.score} puan · ${subject.guests.length} konuk`)
    sign.dataset.focus = subject.name; sign.dataset.place = String(view.rank)
    sign.dataset.leader = ranked ? view.field[0].name : ''
    const tie = kind === 'bayram' ? 'Eşitlikte şeker, ardından son ziyaret zamanı ve katılma sırası kullanılır.'
      : 'Eşit puanda son konuğun geliş zamanı, sonra katılma sırası kullanılır.'
    sign.setAttribute('aria-label', `${watch ? `İzlenen: ${subject.name}. ` : ''}${ranked
      ? `${view.rank}. sıra, ${view.field.length} oyuncu. ${description.join(' ')}`
      : 'Tur başladı. Hepiniz eşitsiniz.'} ${personal.textContent}. ${tie}`)
    if (!sign.hidden) {
      const event = feed.update(state.players, subject.name, state.now,
        app.matches('.has-feedback, .has-coach, .is-practicing'))
      if (event) {
        const message = watch && event.kind === 'overtake' ? event.text.replace('Öne geçtin:', `Öne geçti · ${subject.name} · Geride kalan:`) : event.text
        root.dispatchEvent(new CustomEvent('game-feedback', { bubbles: true,
          detail: { message, rival: event.kind, target: sign } }))
      }
    }
    return view
  }
}
