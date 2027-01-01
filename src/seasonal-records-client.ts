import type { SeasonalState } from './seasonal.ts'
import type { ListedResult, ListedRow } from './seasonal-records.ts'
import { button, el, setText } from './seasonal-client.ts'
import { icon } from './seasonal-world.ts'

export function listedGap(a: ListedResult, b: ListedResult) {
  if (a.game === 'bayram-ziyareti' && a.score === b.score && a.sweets !== b.sweets) return `${Math.abs((a.sweets ?? 0) - (b.sweets ?? 0))} şeker`
  if (a.score !== b.score) return `${Math.abs(a.score - b.score).toLocaleString('tr')} ${a.game === 'bayram-ziyareti' ? 'ziyaret' : 'puan'}`
  if (a.elapsed !== b.elapsed) return a.elapsed === null || b.elapsed === null ? 'son konuk süresi' : `${(Math.abs(a.elapsed - b.elapsed) / 1000).toLocaleString('tr')} sn`
  return a.game === 'sila-yolu' ? 'Puan ve süre eşit · ad sırası' : 'Puan ve süre eşit'
}
function score(entry: ListedResult) {
  const units = el('span', '', 'top-list-score')
  for (const [value, picture, name] of [
    [entry.score, entry.game === 'bayram-ziyareti' ? 'people' : 'flag', entry.game === 'bayram-ziyareti' ? 'ziyaret' : 'puan'],
    ...(entry.sweets === undefined ? [] : [[entry.sweets, 'gift', 'şeker']]),
  ] as [number, Parameters<typeof icon>[0], string][]) {
    const unit = el('span', '', 'top-list-unit')
    unit.innerHTML = icon(picture)
    unit.append(el('b', value.toLocaleString('tr')))
    unit.setAttribute('aria-label', `${value.toLocaleString('tr')} ${name}`)
    units.append(unit)
  }
  return units
}
function character(rank: number) {
  const crown = rank === 1 ? '<g data-crown stroke="#a97128" stroke-width="1.5" stroke-linejoin="round"><path d="M14 15 11 4 22 9 30 1 38 9 49 4 46 15Z" fill="#ffdb61"/><rect x="14" y="14" width="32" height="6" rx="2" fill="#efba49"/><circle cx="11" cy="3" r="2" fill="#ffed98"/><circle cx="30" cy="1" r="2" fill="#ffed98"/><circle cx="49" cy="3" r="2" fill="#ffed98"/><path d="m30 14 3 3-3 3-3-3Z" fill="#ce594c"/></g>' : ''
  return `<svg class="record-character" viewBox="0 -2 60 88" aria-hidden="true"><path d="M17 59v18m26-18v18" stroke="#35495b" stroke-width="10" stroke-linecap="round"/><path d="M12 79h10m16 0h10" stroke="#fff5de" stroke-width="7" stroke-linecap="round"/><path d="m13 42-6 17m40-17 6 17" stroke="#dbab86" stroke-width="8" stroke-linecap="round"/><rect x="13" y="35" width="34" height="29" rx="12" fill="${['#ef9e62', '#75bcb1', '#b09cdd'][rank - 1]}"/><circle cx="30" cy="24" r="16" fill="#efc69e"/><path d="M14 22q-1-21 17-17 19-2 15 17l-6-8-17 1Z" fill="#4f4250"/><circle cx="24" cy="25" r="2" fill="#35495b"/><circle cx="36" cy="25" r="2" fill="#35495b"/><path d="M25 31q5 5 10 0" fill="none" stroke="#8f5555" stroke-width="2" stroke-linecap="round"/>${crown}</svg>`
}
function scenery(kind: SeasonalState['kind']) {
  const houses = '<path d="m10 83 37-29 37 29m140 0 37-29 37 29" fill="#dc847d"/><path d="M18 83h58v53H18zm214 0h58v53h-58" fill="#f7d69e"/><path d="M40 105h15v31m200-31h15v31" stroke="#a26b55" stroke-width="12"/>'
  const detail = kind === 'bayram' ? '<path d="M0 40q160 34 320 0" fill="none" stroke="#fcdf87" stroke-width="3"/><path d="m40 46 14 3-8 16m80-9 14 1-8 16m80-21 14-2-5 17" fill="#ea8b91"/>'
    : kind === 'sila' ? '<path d="m116 160 35-62h18l35 62" fill="#496c77"/><path d="M160 108v12m0 12v12" stroke="#fff3be" stroke-width="3"/><path d="m38 34 35-29 43 37m74-4 37-32 47 34" fill="#83adac"/>'
      : '<path d="M0 27q160 24 320 0" fill="none" stroke="#f1ce79" stroke-width="2"/><g fill="#fff1b5"><circle cx="40" cy="34" r="4"/><circle cx="100" cy="42" r="4"/><circle cx="160" cy="45" r="4"/><circle cx="220" cy="42" r="4"/><circle cx="280" cy="34" r="4"/></g><path d="m58 143 28-44h148l28 44Z" fill="#be6f79"/><g fill="#ffe8b8"><ellipse cx="110" cy="119" rx="15" ry="5"/><ellipse cx="210" cy="119" rx="15" ry="5"/></g>'
  return `<svg class="record-world" viewBox="0 0 320 160" preserveAspectRatio="none" aria-hidden="true"><rect width="320" height="160" fill="${kind === 'iftar' ? '#554565' : '#a2d4ca'}"/><path d="M0 100q70-40 160 0t160 0v60H0Z" fill="${kind === 'iftar' ? '#70576a' : '#77ac70'}"/>${kind === 'iftar' ? '' : houses}${detail}</svg>`
}
function recordRow(entry: ListedRow) {
  const row = el('li')
  row.append(el('b', `${entry.rank}.`, 'top-list-place'), el('span', entry.name, 'top-list-name'), score(entry))
  row.setAttribute('aria-label', `${entry.rank}. ${entry.name}, ${entry.score.toLocaleString('tr')} ${entry.game === 'bayram-ziyareti' ? 'ziyaret' : 'puan'}${entry.sweets === undefined ? '' : `, ${entry.sweets} şeker`}, ${entry.boosted ? 'destekli' : 'desteksiz'}`)
  return row
}
export function seasonalRecords(app: HTMLElement, listing: { choice: () => boolean; change: (enabled: boolean) => void }) {
  const panel = el('section', '', 'seasonal-top-list')
  panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Günlük ve haftalık rekorlar')
  const title = el('h2', 'Sokağın rekorları')
  title.insertAdjacentHTML('afterbegin', icon('flag'))
  const close = button('Kapat', () => { panel.hidden = true; app.classList.remove('has-top-list'); app.querySelector('.seasonal-stage')?.removeAttribute('aria-hidden'); opener?.focus() }, 'modal-close')
  close.setAttribute('aria-label', 'Rekor listesini kapat')
  const tabs = el('div', '', 'top-list-tabs'), categories = el('div', '', 'top-list-tabs')
  const day = button('Bugün', () => { period = 'daily'; update() })
  const week = button('Bu hafta', () => { period = 'weekly'; update() })
  const clean = button('Desteksiz', () => { assisted = false; update() })
  const boosted = button('Destekli', () => { assisted = true; update() })
  tabs.append(day, week); categories.append(clean, boosted)
  const reset = el('p', '', 'top-list-reset')
  const legend = el('p', '', 'top-list-legend')
  const summary = el('p', '', 'top-list-summary')
  summary.setAttribute('role', 'status')
  const rows = el('ol', '', 'top-list-rows')
  const filters = el('div', '', 'top-list-filters')
  filters.append(tabs, categories)
  const podium = el('div', '', 'top-list-podium')
  podium.setAttribute('role', 'group'); podium.setAttribute('aria-label', 'Listenin ilk üçü')
  const own = el('ol', '', 'top-list-own')
  own.setAttribute('aria-label', 'Listedeki sıran ve puanın')
  const choice = button('', () => { setText(listingStatus, ''); pendingWithdrawal = listing.choice(); listing.change(!listing.choice()); update() }, 'top-list-listing-choice')
  const listingStatus = el('p', '', 'top-list-listing-status')
  listingStatus.setAttribute('role', 'status')
  const scope = el('p', 'Adlar kimlik değildir. Haftalık kayıtlar hafta bitince silinir.', 'top-list-scope')
  panel.append(title, close, filters, reset, legend, podium, summary, rows, own, choice, listingStatus, scope)
  app.append(panel)
  let state: SeasonalState | undefined, self: string | null = null
  let period: 'daily' | 'weekly' = 'daily', assisted = false, opener: HTMLElement | undefined
  let pendingWithdrawal = false
  function update() {
    if (!state) return
    setText(title, state.kind === 'bayram' ? 'Mahallenin rekorları' : state.kind === 'sila' ? 'Yolun rekorları' : 'Sofranın rekorları')
    if (!title.querySelector('svg')) title.insertAdjacentHTML('afterbegin', icon(state.kind === 'iftar' ? 'plate' : 'flag'))
    legend.innerHTML = state.kind === 'bayram' ? `${icon('people')} Ziyaret ${icon('gift')} Şeker` : `${icon('flag')} Puan`
    setText(choice, listing.choice() ? 'Listede gösterme' : 'Listede göster')
    choice.setAttribute('aria-pressed', String(listing.choice()))
    const player = [...state.players, ...state.queue].find(p => p.name === self)
    if (pendingWithdrawal && player && !player.listing) {
      setText(listingStatus, player.notice?.message ?? 'Yeni sonuçların listelenmeyecek. Eski kayıtları yalnız adından doğrulayamıyoruz.')
      pendingWithdrawal = false
    }
    const board = state.records
    day.setAttribute('aria-pressed', String(period === 'daily')); week.setAttribute('aria-pressed', String(period === 'weekly'))
    clean.setAttribute('aria-pressed', String(!assisted)); boosted.setAttribute('aria-pressed', String(assisted))
    const ends = board?.[period === 'daily' ? 'dayEnds' : 'weekEnds']
    setText(reset, ends ? `Yenilenme: ${new Intl.DateTimeFormat('tr', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(ends)} · Türkiye` : 'Türkiye saatine göre yenilenir.')
    rows.replaceChildren(); podium.replaceChildren(); own.replaceChildren(); own.hidden = true
    podium.insertAdjacentHTML('afterbegin', scenery(state.kind))
    if (!board?.available) { setText(summary, board?.message ?? 'Günlük ve haftalık liste şu anda kullanılamıyor. Oyuna devam edebilirsin.'); return }
    const field = board[period][assisted ? 'boosted' : 'unboosted']
    const me = field.rows.find(row => row.name.toLocaleLowerCase('tr') === self?.toLocaleLowerCase('tr'))
    const ahead = me && field.rows.find(row => row.rank === me.rank - 1)
    setText(summary, me ? `${me.rank}./${field.total} · ${ahead ? `Önündeki: ${ahead.name} · ${listedGap(me, ahead)} fark` : 'Bu listede lidersin!'}`
      : field.total ? `Henüz listede değilsin. İlk hedef: ${field.rows[0]?.name} · ${field.rows[0]?.score.toLocaleString('tr')} ${state.kind === 'bayram' ? 'ziyaret' : 'puan'}.`
        : 'İlk rekor senin olsun! Listelenmeyi seç ve bir turu tamamla.')
    for (const entry of field.rows.filter(row => row.rank <= 3).sort((a, b) => [2, 1, 3].indexOf(a.rank) - [2, 1, 3].indexOf(b.rank))) {
      const winner = el('article', '', 'top-list-winner')
      winner.dataset.rank = String(entry.rank)
      winner.append(el('span', entry.name, 'top-list-name'), score(entry))
      winner.insertAdjacentHTML('beforeend', character(entry.rank))
      winner.append(el('strong', `${entry.rank}.`, 'record-podium-step'))
      podium.append(winner)
    }
    for (const entry of field.rows.filter(row => row.rank > 3 && row !== me)) rows.append(recordRow(entry))
    if (me) {
      own.hidden = false
      const row = recordRow(me); row.classList.add('is-self'); own.append(row)
    }
  }
  return {
    open(target?: HTMLElement) { opener = target; panel.hidden = false; app.classList.add('has-top-list'); app.querySelector('.seasonal-stage')?.setAttribute('aria-hidden', 'true'); update(); close.focus({ preventScroll: true }) },
    update(next: SeasonalState, name: string | null) {
      state = next; self = name
      if (state.phase === 'playing') { panel.hidden = true; app.classList.remove('has-top-list'); app.querySelector('.seasonal-stage')?.removeAttribute('aria-hidden') }
      if (!panel.hidden) update()
    },
    report(message: string) { setText(listingStatus, message); pendingWithdrawal = false },
  }
}
