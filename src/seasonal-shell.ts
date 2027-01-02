import type { GameClient, Message } from './protocol.ts'
import type { SeasonalState } from './seasonal.ts'
import { greetingMessages, familyNames, outfits } from './seasonal.ts'
import { button, el, scoreLine, setText } from './seasonal-client.ts'
import { icon } from './seasonal-world.ts'
import { seasonalCoach } from './seasonal-coach.ts'
import { seasonalEnding } from './seasonal-ending-client.ts'
import { createProgress, type PersonalMark, type ProgressResult } from './seasonal-progress.ts'
import { seasonalRecords } from './seasonal-records-client.ts'
import { DEFAULT_LISTING } from './seasonal-records.ts'
import { placeIndicator, showAvailablePlaces, watchAvailability } from './availability-client.ts'
import './seasonal.css'

export function seasonalShell(game: GameClient, slug: string, hosted: boolean) {
  document.documentElement.lang = 'tr'
  document.title = game.meta.title
  document.body.className = 'seasonal'
  const query = new URLSearchParams(location.search)
  const capture = location.pathname === `/${slug}`
  const room = /^[a-f0-9]{16}$/.test(query.get('room') ?? '') ? query.get('room')! : ''
  const storageKey = `rehearsal:${slug}:${room}`
  const listingKey = `listing-choice-v1:${slug}`, noticeKey = `listing-notice-v1:${slug}`
  function readListingChoice() {
    const value = localStorage.getItem(listingKey)
    return value === 'off' ? false : value === 'on' ? true : DEFAULT_LISTING
  }
  let listingChoice = readListingChoice()
  let noticeSeen = localStorage.getItem(noticeKey) === 'seen', pendingListing = false
  let id = localStorage.getItem(storageKey)
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(storageKey, id) }
  const root = document.querySelector<HTMLElement>('#scene')!
  const app = el('div', '', `seasonal-app ${slug}`)
  root.append(app)
  document.documentElement.classList.add('seasonal-page')
  document.querySelector<HTMLMetaElement>('meta[name=viewport]')!.content =
    'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content'
  const portraitOverlay = el('aside', '', 'portrait-overlay')
  portraitOverlay.setAttribute('role', 'status')
  portraitOverlay.innerHTML = '<svg viewBox="0 0 80 96" aria-hidden="true"><rect x="21" y="6" width="38" height="72" rx="8" fill="#287c79" stroke="#ffe2a1" stroke-width="4"/><path d="M32 15h16M35 69h10M10 40Q-2 12 20 9m-1-6 3 8-8 3m56 28q12 28-10 31m1 6-3-8 8-3" fill="none" stroke="#ffe2a1" stroke-width="4" stroke-linecap="round"/></svg>'
  portraitOverlay.append(el('h2', 'Telefonunu dik tut'), el('p', 'Turun ve bağlantın devam ediyor.'))
  portraitOverlay.hidden = true
  app.append(portraitOverlay)
  function resizePhone() {
    const editing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLSelectElement
    const phone = !capture && matchMedia('(pointer: coarse)').matches
      && (innerWidth <= 600 || innerHeight <= 600 && innerWidth <= 1000)
    const view = visualViewport
    if (!view || view.scale === 1) root.style.setProperty('--visible-height', `${view?.height ?? innerHeight}px`)
    const height = view?.scale === 1 ? view.height : innerHeight
    document.body.classList.toggle('is-phone', phone)
    app.classList.toggle('is-phone', phone)
    app.classList.toggle('is-compact', phone && height < 740)
    app.classList.toggle('is-editing', phone && height < 480 && innerWidth <= 600)
    portraitOverlay.hidden = !phone || innerWidth <= innerHeight || editing
    if (editing) requestAnimationFrame(() => {
      const field = document.activeElement
      if (!(field instanceof HTMLElement)) return
      const form = field.closest<HTMLElement>('.seasonal-join')
      if (!form) return
      const a = field.getBoundingClientRect(), b = form.getBoundingClientRect()
      if (a.top < b.top + 8) form.scrollTop -= b.top + 8 - a.top
      else if (a.bottom > b.bottom - 8) form.scrollTop += a.bottom - b.bottom + 8
    })
  }
  addEventListener('resize', resizePhone)
  visualViewport?.addEventListener('resize', resizePhone)
  app.addEventListener('focusin', resizePhone)
  app.addEventListener('focusout', () => requestAnimationFrame(resizePhone))
  resizePhone()
  const listed = seasonalRecords(app, { choice: () => listingChoice, change: changeListing })
  const home = el('a', '', 'game-home')
  home.href = '/'; home.setAttribute('aria-label', 'Oyunlara dön'); home.hidden = true
  home.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 9-8 9 8M5 10v11h14V10M9 21v-8h6v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  app.append(home)
  const header = el('header')
  const brand = el('div')
  brand.className = 'scene-brand'
  brand.append(el('span', game.meta.brand, 'eyebrow'), el('h1', game.meta.title))
  const logo = brand.querySelector('h1')!
  const words = game.meta.title.toLocaleUpperCase('tr').split(' ')
  logo.setAttribute('aria-label', game.meta.title)
  const logoArt = slug === 'bayram-ziyareti'
    ? `<path d="m52 39-37-15 12 47-12 45 37-16m216-61 37-15-12 47 12 45-37-16" fill="#ed819c" stroke="#9e496b" stroke-width="4"/><rect x="45" y="23" width="230" height="103" rx="26" fill="#ffe38b" stroke="#b65575" stroke-width="5"/><path d="M5 8Q160 39 315 8" fill="none" stroke="#fffae2" stroke-width="3"/><path d="m37 15 12 22 13-17m41 4 14 22 13-19m47 0 14 19 13-22m42-4 12 17 13-22" fill="#e96f8c"/>`
    : slug === 'sila-yolu'
      ? `<path d="M65 122v22m190-22v22" stroke="#6b8494" stroke-width="9"/><rect x="13" y="16" width="294" height="116" rx="18" fill="#247d7d" stroke="#fce8a8" stroke-width="6"/><rect x="23" y="26" width="274" height="96" rx="10" fill="none" stroke="#a3d8c0" stroke-width="2"/><path d="m34 65 11 10-11 10m252-20-11 10 11 10" fill="none" stroke="#ffdb72" stroke-width="5"/>`
      : `<ellipse cx="160" cy="77" rx="151" ry="62" fill="#cf8c4f" stroke="#714255" stroke-width="5"/><ellipse cx="160" cy="77" rx="139" ry="51" fill="#503452" stroke="#f1be76" stroke-width="3"/><path d="M24 0v34m272-34v34" stroke="#f6ce83" stroke-width="3"/><g fill="#ffd47a" stroke="#875144" stroke-width="3"><path d="m15 35 9-7 9 7 3 23-12 8-12-8z"/><path d="m287 35 9-7 9 7 3 23-12 8-12-8z"/></g>`
  logo.innerHTML = `<svg class="scene-logo" viewBox="0 0 320 144" aria-hidden="true">
    ${logoArt}
    <g transform="rotate(-3 160 75)" font-family="Barlow Condensed, sans-serif" font-weight="900" font-style="italic" text-anchor="middle" paint-order="stroke fill" stroke-linejoin="round">
      <text x="160" y="68" font-size="53" stroke="${slug === 'sila-yolu' ? '#245d67' : '#713f58'}" stroke-width="6" fill="#fff3c1">${words[0]}</text>
      <text x="160" y="115" font-size="53" stroke="${slug === 'sila-yolu' ? '#245d67' : '#713f58'}" stroke-width="6" fill="#ffe36b">${words.slice(1).join(' ')}</text>
    </g></svg>`
  const connection = el('span', 'Bağlanıyor…', 'connection')
  header.append(brand, connection)
  const hero = el('section', '', 'seasonal-hero')
  const countdown = el('strong', '', 'countdown')
  countdown.setAttribute('role', 'timer')
  countdown.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="timer-track" cx="32" cy="32" r="27"/><circle class="timer-progress" cx="32" cy="32" r="27" pathLength="100"/></svg>'
  const time = el('span', '—')
  countdown.append(time)
  const playerCount = el('span', '', 'player-counter')
  playerCount.innerHTML = icon('people')
  const count = el('b', '0')
  playerCount.append(count)
  const botLevel = el('span', '', 'bot-level')
  botLevel.setAttribute('role', 'status')
  botLevel.setAttribute('aria-description', 'Bilgisayar rakiplerinin seviyesi son turlara göre seçilir; tur içinde değişmez.')
  botLevel.hidden = true
  hero.append(countdown, playerCount, botLevel)
  const error = el('p', '', 'seasonal-error')
  error.setAttribute('role', 'alert')
  const greeting = el('p', '', 'invitation')
  const preset = Number(query.get('greeting'))
  const sender = query.get('from')?.slice(0, 18)
  if (sender && Number.isInteger(preset) && greetingMessages[preset]) {
    greeting.textContent = `${sender}: ${greetingMessages[preset]}`
  }
  const join = el('form', '', 'seasonal-join')
  join.append(el('h2', slug === 'bayram-ziyareti' ? 'Bayramın neşesi sensin.' : slug === 'sila-yolu' ? 'Yolun sonu bir kucak dolusu.' : 'Bir tabak da komşuna.'))
  const nameLabel = el('label', 'Adın')
  const name = el('input')
  name.name = 'name'; name.required = true; name.maxLength = 18; name.setAttribute('autocomplete', 'nickname')
  name.placeholder = 'Örneğin Ayşe'
  nameLabel.append(name)
  const cityLabel = el('label', 'Memleketin')
  const city = el('input')
  city.name = 'city'; city.required = slug === 'sila-yolu'; city.maxLength = 24; city.value = 'İstanbul'
  cityLabel.append(city); cityLabel.hidden = slug !== 'sila-yolu'
  const familyLabel = el('label', 'Seni kim karşılasın?')
  const family = el('select')
  family.setAttribute('aria-label', 'Seni kim karşılasın?')
  for (const value of familyNames) { const opt = el('option', value); opt.value = value; family.append(opt) }
  family.value = 'komşular'
  familyLabel.append(family); familyLabel.hidden = slug !== 'sila-yolu'
  const enter = el('button', game.meta.join.button, 'primary-action'); enter.type = 'submit'
  function changeListing(enabled: boolean) {
    listingChoice = enabled
    localStorage.setItem(listingKey, enabled ? 'on' : 'off')
    updateDisclosure()
    if (self) sendAction({ kind: 'listing', enabled })
  }
  const disclosure = el('p', '', 'listing-disclosure')
  const listingOff = button('', () => changeListing(!listingChoice), 'listing-toggle')
  const listChoice = el('div', '', 'listing-choice')
  listChoice.append(disclosure, listingOff)
  const returningNotice = el('section', '', 'seasonal-listing-notice')
  returningNotice.setAttribute('role', 'dialog'); returningNotice.setAttribute('aria-label', 'Rekor listesi bilgisi')
  const returnDisclosure = el('p', '', 'listing-disclosure')
  const returnOff = button('', () => changeListing(!listingChoice), 'listing-toggle')
  const acceptNotice = button('Tamam, oyuna dön', () => {
    noticeSeen = true; localStorage.setItem(noticeKey, 'seen')
    localStorage.setItem(listingKey, listingChoice ? 'on' : 'off')
    returningNotice.hidden = true; app.classList.remove('has-listing-notice')
    if (self && (latest?.phase === 'waiting' || latest?.phase === 'results' || !listingChoice)) sendAction({ kind: 'listing', enabled: listingChoice })
    else pendingListing = true
  })
  returningNotice.append(returnDisclosure, returnOff, acceptNotice)
  returningNotice.hidden = true
  function updateDisclosure() {
    const text = listingChoice ? 'Adın ve puanın günlük ve haftalık listelerde görünecek.'
      : 'Yeni puanın listelenmez. Eşleştirilemeyen eski kayıtlar kalabilir.'
    setText(disclosure, text); setText(returnDisclosure, text)
    setText(listingOff, listingChoice ? 'Listede gösterme' : 'Listede göster')
    setText(returnOff, listingChoice ? 'Listede gösterme' : 'Listede göster')
  }
  updateDisclosure()
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== listingKey && event.key !== noticeKey) return
    listingChoice = readListingChoice(); noticeSeen = localStorage.getItem(noticeKey) === 'seen'
    updateDisclosure()
    if (self) {
      if (!noticeSeen || !listingChoice) sendAction({ kind: 'listing', enabled: false })
      else if (latest?.phase === 'waiting' || latest?.phase === 'results') sendAction({ kind: 'listing', enabled: true })
      else pendingListing = true
    }
    if (latest) present({ ...latest, now: Date.now() + serverOffset }, false)
  })
  const places = placeIndicator(true)
  join.append(places, nameLabel, cityLabel, familyLabel, listChoice, enter)
  const boundary = el('p', hosted ? 'Bu oyun davetli özel denemedir. Paylaştığın kişiler de erişim onayı almalıdır.' : 'Yerel prova · Bu bağlantı yalnızca bu bilgisayarda çalışır.', 'boundary')
  const settings = el('section', '', 'seasonal-settings')
  settings.append(el('h2', 'Küçük bir destek'))
  let settingsOpen = false
  let shareOpen = false
  const closeSettings = button('Kapat', () => { settingsOpen = false; settings.hidden = true }, 'modal-close')
  closeSettings.setAttribute('aria-label', 'Destekleri kapat')
  settings.append(closeSettings)
  const outfit = el('div', '', 'outfits')
  for (const value of outfits) outfit.append(button(value, () => sendAction({ kind: 'outfit', value })))
  settings.append(el('p', slug === 'iftar-sofrasi' ? 'Masa örtün' : 'Bayramlık rengin'), outfit)
  const tokenText = el('p', '', 'token-balance')
  settings.append(el('h3', 'Deneme · Gerçek para kullanılmaz'), el('p', 'Her üç biten turda bir ücretsiz destek. Seçimler yalnızca turdan önce.'), tokenText)
  settings.append(el('p', 'Bilgisayar rakiplerinin seviyesi son turlara göre seçilir; tur içinde değişmez. İlk turda Acemi rakiplerle başlarsın.'))
  const boostButtons = el('div', '', 'boost-options')
  const items = slug === 'bayram-ziyareti'
    ? [['ride', 'Komşunun arabası', 'Tek yolculukta en fazla 9 sn kazandırır.'], ['sweets', 'Mahalleye şeker', 'Yalnızca süs; puanı değiştirmez.']]
    : slug === 'sila-yolu' ? [['rack', 'Portbagaj', 'Bagaja 4 yer ekler.'], ['tea', 'Çay molası', 'Yolculuktan 10 sn düşer.']]
      : [['stove', 'Komşu ocağı', 'İlk 75 sn üçüncü ocak.'], ['treat', 'Sokağa ikram', 'Yalnızca süs; puanı değiştirmez.']]
  for (const [item, title, effect] of items) {
    const b = button(`${title} · 1 deneme jetonu`, () => sendAction({ kind: 'boost', item }))
    b.title = effect; b.append(el('small', effect)); b.dataset.item = item; boostButtons.append(b)
  }
  settings.append(boostButtons)
  let settingsWithdrawal = false
  const withdrawalStatus = el('p', '', 'listing-disclosure')
  withdrawalStatus.setAttribute('role', 'status')
  const stopListing = button('Sonraki sonuçlarımı listeleme', () => { settingsWithdrawal = true; changeListing(false) })
  settings.append(stopListing, withdrawalStatus)
  const stage = el('section', '', 'seasonal-stage')
  stage.setAttribute('aria-label', game.meta.title)
  const neighbours = el('div', '', 'seasonal-neighbours')
  const neighbourTitle = el('span', 'Sokaktaki oyuncular')
  const roster = el('div', '', 'joined-names')
  neighbours.append(neighbourTitle, roster)
  const results = el('section', '', 'seasonal-results')
  const resultsTitle = el('h2', 'Tur sonucu')
  const ranking = el('ol')
  const scrollHint = el('p', 'Diğer oyuncular için kaydır', 'results-scroll-hint')
  const ownRanking = el('ol', '', 'results-own')
  ownRanking.setAttribute('aria-label', 'Senin sıran ve puanların')
  scrollHint.hidden = ownRanking.hidden = true
  const tableActions = el('div', '', 'results-view-actions')
  tableActions.hidden = capture
  let tableOpen = false
  const tableToggle = button('Puanları gör', () => {
    tableOpen = !tableOpen
    app.classList.toggle('results-table-open', tableOpen)
    tableToggle.setAttribute('aria-expanded', String(tableOpen))
    tableToggle.textContent = tableOpen ? 'Sahneye dön' : 'Puanları gör'
    ranking.hidden = !tableOpen
    if (latest) present({ ...latest, now: Date.now() + serverOffset }, false)
  })
  tableToggle.setAttribute('aria-expanded', 'false')
  const listToggle = button('Rekorlar', () => listed.open(listToggle))
  tableActions.append(tableToggle, listToggle)
  const detail = el('p', '', 'results-detail')
  const followup = el('div', '', 'round-followup')
  const next = el('p', '', 'round-next')
  next.setAttribute('role', 'timer')
  const nextSeconds = el('strong')
  const nextCopy = el('span')
  const readyCount = el('small')
  next.append(nextSeconds, nextCopy, readyCount)
  const readyActions = el('div', '', 'round-ready-actions')
  const again = button('Hemen başla', () => sendAction({ kind: 'again' }), 'primary-action')
  const pause = button('Ara ver', () => sendAction({ kind: 'pause' }))
  readyActions.append(again, pause)
  followup.append(next, readyActions)
  results.append(resultsTitle, detail, ownRanking, ranking, scrollHint, tableActions, followup)
  const ending = seasonalEnding(app, results, resultsTitle, detail, capture)
  const progressCopy = el('p', '', 'round-progress')
  const recordCopy = el('span'), goalCopy = el('span'), seriesCopy = el('span')
  progressCopy.append(recordCopy, goalCopy, seriesCopy)
  progressCopy.hidden = true
  detail.after(progressCopy)
  const progress = createProgress(localStorage, message => { error.textContent = message })
  let personal: ProgressResult | undefined
  function markText(mark: PersonalMark, state: SeasonalState) {
    const support = mark.boosts.some(b => ['ride', 'rack', 'tea', 'stove'].includes(b)) ? ' · destekli' : ''
    return (state.kind === 'bayram' ? `${mark.visits} ziyaret · ${mark.sweets} şeker` : `${mark.score.toLocaleString('tr')} puan`) + support
  }
  const watching = el('aside', '', 'session-status')
  const watchingCopy = el('p')
  watchingCopy.setAttribute('role', 'timer')
  const resume = button('Tura dön', () => sendAction({ kind: 'again' }), 'primary-action')
  watching.append(watchingCopy, resume)
  watching.hidden = true
  const sharing = el('section', '', 'seasonal-sharing')
  const sharingTitle = el('h2', slug === 'bayram-ziyareti' ? 'Oynanabilir bayram selamı' : 'Birlikte daha güzel')
  sharingTitle.insertAdjacentHTML('afterbegin', icon(slug === 'bayram-ziyareti' ? 'gift' : slug === 'sila-yolu' ? 'flag' : 'plate'))
  sharing.append(sharingTitle)
  sharing.append(button('Kapat', () => { shareOpen = false; sharing.hidden = true }, 'modal-close'))
  const message = el('select')
  message.setAttribute('aria-label', 'Hazır bayram mesajı')
  for (const [i, text] of greetingMessages.entries()) { const option = el('option', text); option.value = String(i); message.append(option) }
  message.hidden = slug !== 'bayram-ziyareti'
  let latest: SeasonalState | undefined
  let self: string | null = null
  let socket: WebSocket
  let retry = 1000
  let pendingProfile = false
  let awaitingPlace = false
  let returnRecorded = false
  let serverOffset = 0
  function updateClock(state: SeasonalState) {
    const remaining = Math.max(0, (state.phase === 'waiting' ? state.starts : state.ends) - state.now)
    const active = state.phase === 'playing' || state.phase === 'waiting' && !!state.starts
    setText(time, active ? String(Math.ceil(remaining / 1000)) : '—')
    countdown.setAttribute('aria-label', active ? `${Math.ceil(remaining / 1000)} saniye${state.phase === 'waiting' ? ' sonra başlıyor' : ' kaldı'}` : 'Oyuncular bekleniyor')
    countdown.style.setProperty('--remaining', String(active ? Math.min(1, remaining / (state.phase === 'waiting' ? 10_000 : state.ends - state.starts)) : 1))
    setText(count, String(state.count))
    playerCount.setAttribute('aria-label', `${state.count} oyuncu`)
    botLevel.hidden = state.phase !== 'playing' || !state.botLevel || !state.players.some(p => p.bot)
    if (state.botLevel) setText(botLevel, `Rakipler: ${{ acemi: 'Acemi', orta: 'Orta', usta: 'Usta' }[state.botLevel]}`)
    const queued = state.queue.find(p => p.name === self)
    const me = state.players.find(p => p.name === self) ?? queued
    app.classList.toggle('is-watching', !!queued)
    const rest = Math.max(0, Math.ceil((state.next - state.now) / 1000))
    const connected = [...state.players, ...state.queue].filter(p => !p.bot && !p.disconnected)
    followup.hidden = !self && !capture
    readyActions.hidden = capture || !me
    setText(nextSeconds, state.next ? rest ? `${rest}` : '…' : '')
    setText(nextCopy, state.next ? `sn · ${me?.paused ? 'Sen aradasın' : queued ? 'Sonraki turdasın' : 'Sonraki tur'}` :
      me?.paused ? 'Aradasın · Hazır olduğunda dön' : state.phase === 'cancelled' ? 'Tur durdu · Yeniden başlayabilirsin' : 'Hazır oyuncular bekleniyor')
    setText(readyCount, `${connected.filter(p => p.ready).length}/${connected.length} hazır`)
    readyCount.hidden = !state.next
    next.setAttribute('aria-label', state.next
      ? `${rest} saniye sonra sonraki tur. ${me?.paused ? 'Sen aradasın.' : queued ? 'Sonraki tura katılacaksın.' : ''} ${readyCount.textContent}`
      : nextCopy.textContent!)
    setText(again, me?.ready ? 'Hazırsın' : 'Hemen başla')
    again.disabled = !!me?.ready
    setText(pause, me?.paused ? 'Aradasın' : 'Ara ver')
    pause.disabled = !!me?.paused
    watching.hidden = !queued || state.phase !== 'playing'
    if (queued) {
      const seconds = Math.max(0, Math.ceil((state.ends - state.now) / 1000)) + 15
      setText(watchingCopy, queued.paused ? 'Aradasın. Hazır olduğunda tura dön.' : `İzliyorsun · ${seconds} sn sonra sıradaki turdasın.`)
      resume.hidden = !queued.paused
    }
  }
  function send(command: object) {
    if (socket?.readyState !== WebSocket.OPEN) { error.textContent = 'Bağlantı yok. Yeniden bağlanınca tekrar dene.'; return }
    error.textContent = ''; socket.send(JSON.stringify(command))
  }
  function sendAction(action: Record<string, unknown>) {
    if (!coach?.act(action)) send({ type: 'action', action })
  }
  function playLink(privateRoom = false) {
    const url = new URL(`/${slug}/play`, location.href)
    if (room) url.searchParams.set('room', room)
    if (privateRoom && !room) url.searchParams.set('room', [...crypto.getRandomValues(new Uint8Array(8))].map(n => n.toString(16).padStart(2, '0')).join(''))
    if (slug === 'bayram-ziyareti') {
      url.searchParams.set('greeting', message.value)
      if (self) url.searchParams.set('from', self)
    }
    url.searchParams.set('invited', '1')
    return url.href
  }
  const shareStatus = el('p'); shareStatus.setAttribute('role', 'status')
  const challenge = el('div', '', 'challenge-actions')
  const challengeScope = el('p', '', 'progress-scope')
  challengeScope.textContent = 'Rekor bu cihazda, oyuncular arası seri bu oda için bu cihazda tutulur. Eşit puan ve sürede seri puanı verilmez. Aynı odada buluşmak için özel oda oluşturabilirsin.'
  const rematch = button('Rövanş iste', () => copyChallenge(false))
  const recordChallenge = button('Rekorumu geç', () => copyChallenge(true))
  challenge.append(rematch, recordChallenge)
  async function copyChallenge(best: boolean) {
    if (!personal || !latest) return
    const text = best ? `${game.meta.title} · Rekorumu geç: ${markText(personal.best, latest)}. `
      : `${game.meta.title} · Rövanşa var mısın? `
    try {
      await navigator.clipboard.writeText(text + playLink())
      shareStatus.textContent = 'Paylaşım metni ve oyun bağlantısı kopyalandı.'
      sendAction({ kind: 'share' })
    } catch { error.textContent = 'Paylaşım kopyalanamadı. Tarayıcı izinlerini kontrol et.' }
  }
  const invite = button('Özel oda oluştur', () => {
    const url = playLink(true)
    location.assign(url)
  })
  const whatsapp = button('WhatsApp ile paylaş', () => {
    const me = latest?.players.find(p => p.name === self)
    const summary = me && latest?.phase === 'results' ? `${game.meta.title}: ${me.name}, ${scoreLine(me, latest.kind)}. ` : `${game.meta.title} oyununda buluşalım! `
    const text = slug === 'bayram-ziyareti' ? `${greetingMessages[Number(message.value)]} ${summary}` : summary
    window.open(`https://wa.me/?text=${encodeURIComponent(text + playLink())}`, '_blank', 'noopener,noreferrer')
    sendAction({ kind: 'share' })
  })
  const copy = button('Davet bağlantısını kopyala', async () => {
    try { await navigator.clipboard.writeText(playLink()); shareStatus.textContent = 'Davet bağlantısı kopyalandı.'; sendAction({ kind: 'invite' }) }
    catch { error.textContent = 'Bağlantı kopyalanamadı. Tarayıcı izinlerini kontrol et.' }
  })
  const save = button('Sonucu resim olarak kaydet', () => {
    if (!latest || !self) return
    const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1440
    const ctx = canvas.getContext('2d')
    if (!ctx) { error.textContent = 'Resim hazırlanamadı.'; return }
    canvas.height = 1920
    ctx.fillStyle = slug === 'iftar-sofrasi' ? '#3d2754' : slug === 'sila-yolu' ? '#4788af' : '#75b9bc'
    ctx.fillRect(0, 0, 1080, 1920)
    const worldCanvas = stage.querySelector('canvas')
    if (worldCanvas) ctx.drawImage(worldCanvas, 0, 0, 1080, 1920)
    ctx.fillStyle = '#231e3adb'; ctx.fillRect(32, 32, 1016, 780)
    ctx.fillStyle = '#fff2cf'; ctx.font = 'bold 66px sans-serif'; ctx.fillText(game.meta.title, 64, 130)
    ctx.font = '38px sans-serif'
    ctx.fillText('Birlikte oynadık, aynı sokakta buluştuk.', 64, 220)
    latest.players.forEach((p, i) => { ctx.fillText(`${i + 1}. ${p.name} · ${scoreLine(p, latest!.kind)}`, 64, 330 + i * 44, 950) })
    ctx.font = '24px sans-serif'
    ctx.fillText(playLink(), 64, 1780, 950)
    ctx.fillText('Özel deneme · Gerçek para kullanılmaz.', 64, 1850)
    const link = el('a'); link.download = `${slug}-sonuc.png`; link.href = canvas.toDataURL('image/png'); link.click()
    sendAction({ kind: 'share' }); shareStatus.textContent = 'Sonuç resmi hazırlandı.'
  })
  sharing.append(message, challenge, copy, whatsapp, save, challengeScope, shareStatus)
  const dock = el('nav', '', 'scene-dock')
  dock.setAttribute('aria-label', 'Oyun seçenekleri')
  const secondary = el('section', '', 'seasonal-options')
  secondary.setAttribute('role', 'dialog'); secondary.setAttribute('aria-label', 'Diğer seçenekler')
  secondary.hidden = true
  let secondaryOpener: HTMLElement | undefined
  function closeSecondary() { secondary.hidden = true; app.classList.remove('has-options'); secondaryOpener?.focus() }
  const closeOptions = button('Kapat', closeSecondary, 'modal-close')
  closeOptions.setAttribute('aria-label', 'Diğer seçenekleri kapat')
  const openOptions = (target: HTMLElement) => {
    secondaryOpener = target; secondary.hidden = false; app.classList.add('has-options'); closeOptions.focus()
  }
  const more = button('Diğer', () => openOptions(more))
  const resultsMore = button('Diğer', () => openOptions(resultsMore))
  secondary.append(el('h2', 'Diğer seçenekler'), closeOptions)
  const boosts = button('Deneme', () => { closeSecondary(); settingsOpen = !settingsOpen; settings.hidden = !settingsOpen })
  boosts.insertAdjacentHTML('afterbegin', icon('gift'))
  const share = button('Davet et', () => { closeSecondary(); shareOpen = !shareOpen; sharing.hidden = !shareOpen })
  share.insertAdjacentHTML('afterbegin', icon('share'))
  invite.insertAdjacentHTML('afterbegin', icon('people'))
  const recordsButton = button('Rekorlar', () => listed.open(recordsButton))
  recordsButton.insertAdjacentHTML('afterbegin', icon('flag'))
  secondary.append(invite, boosts, share)
  dock.append(more, recordsButton)
  tableActions.append(resultsMore)
  join.append(boundary)
  if (!capture && document.querySelector('meta[name="game-host-enabled"][content="true"]')) {
    join.append(el('p', 'Oyun ev sahibi giriş e-posta adresini görebilir.', 'game-host-notice'))
  }
  join.prepend(error)
  app.append(stage, header, hero, greeting, join, settings, neighbours, results, watching, sharing, dock, secondary, returningNotice)
  settings.hidden = sharing.hidden = results.hidden = true
  app.addEventListener('world-error', () => { enter.disabled = true })
  let coach: ReturnType<typeof seasonalCoach> | undefined
  const updateStage = game.mount(stage, { send: sendAction, self: () => coach?.self ?? self, capture })
  coach = seasonalCoach(app, stage, slug, slug === 'bayram-ziyareti' ? 'bayram' : slug === 'sila-yolu' ? 'sila' : 'iftar',
    state => updateStage(state, false), () => { if (latest) present(latest, false) }, !capture)
  join.onsubmit = event => {
    event.preventDefault()
    awaitingPlace = false
    pendingProfile = slug === 'sila-yolu'
    noticeSeen = true; localStorage.setItem(noticeKey, 'seen')
    localStorage.setItem(listingKey, listingChoice ? 'on' : 'off')
    send({ type: 'join', name: name.value, text: game.meta.join.word, listing: listingChoice })
  }
  const availability = !capture ? watchAvailability(values => {
    const value = values?.find(value => value.slug === slug)
    showAvailablePlaces(places, value)
    if (awaitingPlace && value && value.taken < value.quota && !self && socket?.readyState === WebSocket.OPEN) join.requestSubmit()
  }) : undefined
  function connect() {
    listingChoice = readListingChoice(); noticeSeen = localStorage.getItem(noticeKey) === 'seen'
    updateDisclosure()
    const url = new URL(`/${slug}/party`, location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.searchParams.set(capture ? 'capture' : 'play', '')
    if (room) url.searchParams.set('room', room)
    if (!hosted && !capture) url.searchParams.set('session', id!)
    socket = new WebSocket(url)
    let initial = true
    socket.onmessage = event => {
      const state: Message<SeasonalState> = JSON.parse(event.data)
      if (state.type === 'error') {
        error.textContent = state.message; listed.report(state.message); coach?.refused(state.message); pendingProfile = false
        awaitingPlace = 'code' in state && state.code === 'quota-full'
        if (awaitingPlace) void availability?.refresh()
        return
      }
      latest = state
      serverOffset = state.now - Date.now()
      self = state.self ?? null
      if (self) awaitingPlace = false
      if (initial && self) {
        const participant = [...state.players, ...state.queue].find(p => p.name === self)
        if (!noticeSeen && participant?.listing) sendAction({ kind: 'listing', enabled: false })
        else if (noticeSeen && participant && !!participant.listing !== listingChoice) {
          if (state.phase === 'waiting' || state.phase === 'results' || !listingChoice) sendAction({ kind: 'listing', enabled: listingChoice })
          else pendingListing = true
        }
      }
      connection.textContent = 'Bağlı'; connection.className = 'connection online'
      coach?.observe(state, self)
      if (coach?.active) return
      present(state, initial); initial = false; retry = 1000
    }
    socket.onclose = event => {
      if (event.code === 4001) {
        awaitingPlace = false
        pendingProfile = false
        self = null
        join.hidden = capture
        app.classList.remove('has-player')
        connection.textContent = 'Bağlantı kesildi'
        error.textContent = 'Oyun ev sahibi seni çıkardı. Yeniden katılmak istersen sayfayı yenile.'
        join.prepend(error)
        return
      }
      connection.textContent = 'Yeniden bağlanıyor…'
      if (![1011, 1013].includes(event.code) || !error.textContent) {
        error.textContent = 'Bağlantı kesildi. 30 saniye içinde dönersen kaldığın yerden devam edersin.'
      }
      setTimeout(connect, retry); retry = Math.min(5000, retry * 2)
    }
  }
  function present(state: SeasonalState, initial: boolean) {
      listingChoice = readListingChoice(); noticeSeen = localStorage.getItem(noticeKey) === 'seen'
      const beforeRound = state.phase === 'waiting' || state.phase === 'results'
      home.hidden = capture || !beforeRound
      app.dataset.phase = state.phase
      app.classList.toggle('has-player', !!self)
      app.classList.toggle('is-capture', capture)
      updateClock(state)
      listed.update(state, self)
      if (state.phase !== 'results' && tableOpen) {
        tableOpen = false; app.classList.remove('results-table-open')
        tableToggle.setAttribute('aria-expanded', 'false'); tableToggle.textContent = 'Puanları gör'
      }
      join.hidden = capture || !!self
      if (self && error.parentElement !== app) app.insertBefore(error, join)
      else if (!self && error.parentElement !== join) join.prepend(error)
      greeting.hidden = capture || !!self || state.phase !== 'waiting'
      settings.hidden = capture || !self || !beforeRound || !settingsOpen
      sharing.hidden = capture || state.phase === 'playing' || !shareOpen
      if (!beforeRound) settingsOpen = false
      if (state.phase === 'playing') shareOpen = false
      boosts.hidden = !self || !beforeRound
      dock.hidden = capture || state.phase === 'playing' || state.phase === 'results'
      if (state.phase === 'playing' && !secondary.hidden) closeSecondary()
      returningNotice.hidden = capture || !self || noticeSeen
      app.classList.toggle('has-listing-notice', !returningNotice.hidden)
      if (pendingListing && self && noticeSeen && beforeRound) {
        pendingListing = false
        const participant = [...state.players, ...state.queue].find(p => p.name === self)
        if (participant && !!participant.listing !== listingChoice) sendAction({ kind: 'listing', enabled: listingChoice })
      }
      neighbours.hidden = !self || state.phase !== 'waiting'
      hero.hidden = state.phase === 'results'
      copy.disabled = whatsapp.disabled = !self
      invite.disabled = !!room
      invite.setAttribute('aria-label', room ? 'Özel odadasın' : 'Özel oda oluştur')
      results.hidden = state.phase !== 'results' && state.phase !== 'cancelled'
      save.hidden = state.phase !== 'results' || !state.players.some(p => p.name === self)
      personal = !capture && self ? progress.record(state, self) : undefined
      progressCopy.hidden = challenge.hidden = challengeScope.hidden = !personal
      if (personal) {
        setText(recordCopy, `${personal.improved ? 'Yeni rekor! ' : ''}${state.kind === 'bayram' ? `${personal.best.visits} · ${personal.best.sweets}` : personal.best.score.toLocaleString('tr')}`)
        recordCopy.setAttribute('aria-label', `Rekorun: ${markText(personal.best, state)}`)
        if (!recordCopy.querySelector('svg')) recordCopy.insertAdjacentHTML('afterbegin', icon('gift'))
        recordCopy.classList.toggle('is-new-record', personal.improved)
        setText(goalCopy, personal.goal)
        goalCopy.setAttribute('aria-label', `Hedef: ${personal.goal}`)
        if (!goalCopy.querySelector('svg')) goalCopy.insertAdjacentHTML('afterbegin', icon('flag'))
        const index = personal.series.findIndex(p => p.name === self)
        const rival = personal.series[index > 0 ? index - 1 : 1]
        setText(seriesCopy, rival ? `${personal.series[index].wins}–${rival.wins}` : '')
        seriesCopy.setAttribute('aria-label', rival ? `Seri: Sen ${personal.series[index].wins}, ${rival.name} ${rival.wins}` : '')
        if (!seriesCopy.querySelector('svg')) seriesCopy.insertAdjacentHTML('afterbegin', icon('people'))
        seriesCopy.hidden = !rival
        seriesCopy.setAttribute('aria-description', 'Bu odadaki insan oyuncular arasındaki sonuçlar; yalnızca bu cihazda saklanır.')
      }
      const me = [...state.players, ...state.queue].find(p => p.name === self)
      setText(neighbourTitle, `Sokaktaki oyuncular · ${state.count}/${game.meta.capacity}`)
      roster.replaceChildren(...state.players.map(p => el('span', `${p.name} · ${scoreLine(p, state.kind)}`)))
      if (me) {
        stopListing.hidden = !me.listing
        if (settingsWithdrawal && !me.listing) {
          setText(withdrawalStatus, me.notice?.message ?? 'Yeni sonuçların listelenmeyecek. Eski kayıtlar doğrulanamadığında kalabilir.')
          settingsWithdrawal = false
        }
        setText(tokenText, `${me.tokens} deneme jetonu · ${me.freeBoosts} ücretsiz destek`)
        setText(settings.querySelector('h2')!, state.phase === 'results' ? 'Sonraki turun desteği' : 'Küçük bir destek')
        const selected = state.phase === 'results' ? me.reservation?.boosts ?? [] : me.boosts
        for (const b of boostButtons.querySelectorAll<HTMLButtonElement>('button')) b.disabled = selected.includes(b.dataset.item!)
      }
      if (pendingProfile && self) { pendingProfile = false; sendAction({ kind: 'profile', city: city.value, family: family.value }) }
      if (self && !returnRecorded) {
        returnRecorded = true
        const key = `visit-day:${slug}`; const today = new Date().toISOString().slice(0, 10)
        const previous = localStorage.getItem(key)
        if (previous && previous !== today) sendAction({ kind: 'return' })
        if (query.has('invited')) sendAction({ kind: 'invite' })
        localStorage.setItem(key, today)
      }
      if (!results.hidden) {
        const large = state.players.length > (state.kind === 'sila' ? 8 : 6)
        const pinned = (large || !tableOpen) && state.players.some(p => p.name === self)
        app.classList.toggle('has-large-results', large)
        ranking.classList.add('results-ranking')
        ranking.setAttribute('aria-label', 'Oyuncuların sıralaması ve puanları')
        if (large) ranking.tabIndex = 0
        else ranking.removeAttribute('tabindex')
        ranking.hidden = !tableOpen
        scrollHint.hidden = !large || !tableOpen
        ownRanking.hidden = !pinned
        setText(resultsTitle, state.kind === 'bayram' ? state.players.some(p => p.visits.length)
          ? `En Çok Ziyaret: ${state.players[0]?.name ?? '—'}` : 'Tur sonucu · 0 ziyaret' : 'Tur sonucu')
        const fullBag = [...state.players].sort((a, b) => b.sweets - a.sweets)[0]
        setText(detail, state.kind === 'iftar' ? `Sokağın toplamı: ${state.street} puan`
          : state.kind === 'bayram' ? fullBag?.sweets ? `En Dolu Kese: ${fullBag.name} · ${fullBag.sweets} şeker` : 'Keselerde şeker yok · Herkes eşit' : 'Hediyeler, dilekler ve varış puanı ayrı ayrı hesaplandı.')
        const rows = state.players.map((p, i) => {
          const row = el('li')
          row.setAttribute('aria-label', `${i + 1}. ${p.name} — ${scoreLine(p, state.kind)}`)
          row.append(el('span', `${i + 1}. ${p.name}`, 'result-person'))
          if (state.kind !== 'bayram') row.append(el('strong', String(p.score), 'result-points'))
          else row.append(el('small', scoreLine(p, state.kind)))
          row.dataset.rank = String(i + 1)
          row.dataset.bot = String(p.bot)
          row.classList.toggle('is-self', p.name === self)
          row.classList.toggle('is-podium', i < 3)
          if (state.kind === 'iftar') {
            const parts = el('small', '', 'iftar-score-parts')
            for (const [symbol, label, value] of [
              ['plate', 'Yemek', p.parts.dishes], ['set', 'Takım', p.parts.sets],
              ['people', 'Konuk', p.parts.guests], ['heart', 'Sevilen yemek', p.parts.favourites],
            ] as const) {
              const part = el('span', String(value))
              part.setAttribute('role', 'img')
              part.setAttribute('aria-label', `${label}: ${value} puan`)
              part.insertAdjacentHTML('afterbegin', icon(symbol))
              parts.append(part)
            }
            row.append(parts)
            row.title = `Yemek ${p.parts.dishes} · Takım ${p.parts.sets} · Konuk ${p.parts.guests} · Sevilen yemek ${p.parts.favourites}`
            row.setAttribute('aria-description', row.title)
          }
          if (state.kind === 'sila') row.append(el('small', `Hediye ${p.parts.presents} · Dilek ${p.parts.wishes} · Varış ${p.parts.arrival}`))
          return row
        })
        ranking.replaceChildren(...rows.filter(row => !pinned || !row.classList.contains('is-self')))
        ownRanking.replaceChildren(...rows.filter(row => pinned && row.classList.contains('is-self')))
        if (!tableOpen && !pinned && rows[0]) { ownRanking.hidden = false; ownRanking.append(rows[0].cloneNode(true)) }
      }
      updateStage(state, initial)
      ending(state, self)
  }
  if (capture) { join.hidden = settings.hidden = sharing.hidden = true; boundary.hidden = true }
  // Only presentation time advances here. All gameplay changes come from server snapshots.
  setInterval(() => {
    if (latest && !coach?.active) {
      const state = { ...latest, now: Date.now() + serverOffset }
      updateClock(state)
      updateStage(state, false)
      coach?.observe(state, self)
      ending(state, self)
    }
  }, 250)
  connect()
}
