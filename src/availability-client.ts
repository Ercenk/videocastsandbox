import type { GameAvailability, GameAvailabilitySnapshot } from './protocol.ts'

function isAvailability(value: unknown): value is GameAvailabilitySnapshot {
  return typeof value === 'object' && value !== null && 'games' in value
    && Array.isArray(value.games) && value.games.every((game: unknown) =>
      typeof game === 'object' && game !== null && 'slug' in game && typeof game.slug === 'string'
      && 'quota' in game && typeof game.quota === 'number' && Number.isInteger(game.quota) && game.quota > 0
      && 'taken' in game && typeof game.taken === 'number' && Number.isInteger(game.taken)
      && game.taken >= 0 && game.taken <= game.quota)
}

export function watchAvailability(update: (games: GameAvailability[] | null) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined, request: AbortController | undefined
  let stopped = false
  async function refresh() {
    clearTimeout(timer)
    request?.abort()
    if (stopped || document.hidden) return
    const current = new AbortController()
    request = current
    try {
      const response = await fetch('/availability', { cache: 'no-store', credentials: 'same-origin', signal: current.signal })
      if (!response.ok) throw new Error(`Yer bilgisi alınamadı (${response.status}).`)
      const value: unknown = await response.json()
      if (!isAvailability(value)) throw new Error('Yer bilgisi geçerli değil.')
      if (request === current) update(value.games)
    } catch (error) {
      if (!current.signal.aborted) { console.warn('Yer bilgisi alınamadı.', error); update(null) }
    } finally {
      if (request === current && !stopped && !document.hidden) timer = setTimeout(refresh, 5000)
    }
  }
  function dispose() {
    stopped = true; clearTimeout(timer); request?.abort()
    document.removeEventListener('visibilitychange', refresh)
    removeEventListener('pagehide', pause)
    removeEventListener('pageshow', resume)
  }
  function pause() { clearTimeout(timer); request?.abort() }
  function resume(event: PageTransitionEvent) { if (event.persisted) void refresh() }
  document.addEventListener('visibilitychange', refresh)
  addEventListener('pagehide', pause)
  addEventListener('pageshow', resume)
  void refresh()
  return { refresh, dispose }
}

export function placeIndicator(join = false) {
  const root = document.createElement('span')
  root.className = 'game-availability'; root.hidden = true
  const label = document.createElement('span'); label.className = 'game-availability-label'
  const meter = document.createElement('meter'); meter.min = 0
  root.append(label, meter)
  if (join) {
    root.classList.add('join-availability')
    const waiting = document.createElement('small')
    waiting.className = 'game-availability-waiting'; waiting.hidden = true
    waiting.textContent = 'Adını yazıp katıl; yer açılınca otomatik deneyeceğiz.'
    root.append(waiting)
  }
  return root
}

export function showAvailablePlaces(root: HTMLElement, value: GameAvailability | undefined) {
  root.hidden = !value
  if (!value) return
  const free = value.quota - value.taken
  root.dataset.full = String(free === 0)
  const waiting = root.querySelector<HTMLElement>('.game-availability-waiting')
  if (waiting) waiting.hidden = free !== 0
  root.querySelector('.game-availability-label')!.textContent = free ? `${free} yer boş` : 'Dolu'
  const meter = root.querySelector('meter')!
  meter.max = value.quota; meter.value = free
  meter.setAttribute('aria-label', `${value.quota} kişilik oyunda ${free} yer boş`)
}
