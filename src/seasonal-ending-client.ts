import type { SeasonalState } from './seasonal.ts'
import { button, el, setText } from './seasonal-client.ts'
import { endingMoment, revealState, roundReport } from './seasonal-ending.ts'

export function seasonalEnding(app: HTMLElement, results: HTMLElement, title: HTMLElement, detail: HTMLElement, capture: boolean) {
  app.classList.add('has-round-ending')
  const bar = el('div', '', 'results-reveal')
  const current = el('span')
  current.setAttribute('aria-hidden', 'true')
  let skipped = false, round = '', announced = ''
  const skip = button('Geç', () => {
    skipped = true; bar.hidden = true
    app.classList.remove('is-revealing')
    title.hidden = false; title.tabIndex = -1; title.focus({ preventScroll: true })
    fit()
  })
  skip.setAttribute('aria-label', 'Sıralamayı geç')
  skip.hidden = capture
  bar.append(current, skip); bar.hidden = true
  results.prepend(bar)
  const announcement = el('span', '', 'ending-announcement')
  announcement.setAttribute('role', 'status')
  app.append(announcement)
  const reportCopy = el('p', '', 'round-report')
  reportCopy.hidden = true
  detail.after(reportCopy)
  function fit() {
    const ranking = results.querySelector<HTMLOListElement>('.results-ranking')
    if (!ranking) return
    if (ranking.hidden) return
    if (!app.classList.contains('is-phone')) {
      ranking.style.removeProperty('height'); ranking.style.removeProperty('max-height')
      results.classList.remove('compact-result-grid')
      return
    }
    if (results.hidden) return
    const style = getComputedStyle(results)
    const others = [...results.children].filter((node): node is HTMLElement =>
      node instanceof HTMLElement && node !== ranking && !node.hidden && getComputedStyle(node).display !== 'none')
    const available = results.clientHeight - others.reduce((sum, node) => sum + node.getBoundingClientRect().height, 0)
      - others.length * parseFloat(style.rowGap)
    const count = ranking.children.length
    const large = app.classList.contains('has-large-results')
    const columns = !large && count * 50 - 4 > available ? 2 : 1
    results.classList.toggle('compact-result-grid', columns === 2)
    const rows = large ? Math.max(1, Math.min(count, Math.floor((available + 4) / 50))) : Math.ceil(count / columns)
    ranking.style.height = ranking.style.maxHeight = `${rows * 50 - 4}px`
  }
  new ResizeObserver(fit).observe(results)
  return (state: SeasonalState, focus: string | null) => {
    const key = `${state.room}:${state.starts}:${state.round}`
    if (key !== round) { round = key; skipped = false; announced = '' }
    const tense = endingMoment(state.phase, state.now, state.ends)
    app.classList.toggle('is-final-thirty', tense)
    if (tense && !announced) { announcement.textContent = 'Son 30 saniye. Tur bitince puanlar hesaplanacak.'; announced = 'ending' }
    if (state.phase !== 'results') {
      bar.hidden = true; app.classList.remove('is-revealing'); title.hidden = false
      return
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const reveal = revealState(state.kind, state.players.length, state.now - state.resultsAt, skipped, reduced)
    app.dataset.revealComplete = String(!reveal.active && reveal.revealed === state.players.length)
    app.classList.toggle('is-revealing', reveal.active)
    bar.hidden = !reveal.active
    title.hidden = reveal.active
    const index = state.players.length - reveal.revealed
    const person = state.players[index]
    if (person) setText(current, `${index + 1}. ${person.name}`)
    for (const row of results.querySelectorAll<HTMLElement>('li')) {
      row.classList.toggle('is-revealed', Number(row.dataset.rank) > index)
    }
    const report = focus ? roundReport(state.kind, state.players, focus) : undefined
    reportCopy.hidden = !report
    if (report) {
      setText(reportCopy, `${report.gap}. ${report.tip}`)
      if (!reveal.active && reveal.revealed === state.players.length && announced !== 'results') {
        announcement.textContent = `Tur sonucu: ${report.rank}. sıra. ${reportCopy.textContent}`
        announced = 'results'
      }
    }
    fit()
  }
}
