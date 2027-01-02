import '@fontsource-variable/space-grotesk'
import './style.css'
import {
  Activity, ArrowRight, ArrowUpRight, AtSign, Dices, Eye, Gift, RotateCcw, Send, X,
  Scan, SendHorizontal, SlidersHorizontal, UserRoundPlus, UsersRound, VolumeX,
  Volume2, House, createIcons, createElement,
} from 'lucide'
import type { Command, GameClient, Message, Snapshot, PlayCommand } from './protocol.ts'
import { slugs } from '../games/registry.ts'
import playHTML from './play.html?raw'
import { placeIndicator, showAvailablePlaces, watchAvailability } from './availability-client.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const hosted = import.meta.env.MODE === 'hosted'
const slug = location.pathname === '/index.html' ? slugs[0] : location.pathname.split('/')[1] || slugs[0]
const clients = import.meta.glob<GameClient>('../games/*/client.ts', { import: 'default' })
if (!slugs.includes(slug)) throw new Error('Unknown game')
const game = await clients[`../games/${slug}/client.ts`]()
const { capacity, gifts, join } = game.meta
if (game.meta.direct) {
  const { seasonalShell } = await import('./seasonal-shell.ts')
  seasonalShell(game, slug, hosted)
} else {
const play = hosted && location.pathname === `/${slug}/play`
const capture = hosted ? !play : location.pathname === `/${slug}` || new URLSearchParams(location.search).has('capture')
document.title = `${game.meta.brand} · ${game.meta.title}`
$<HTMLLinkElement>('link[rel=icon]').href = game.icon
$('#scene').setAttribute('aria-label', game.meta.title)
let socket: WebSocket
let quotaRefused: (() => void) | undefined

function send(command: Command | PlayCommand) {
  if (socket.readyState !== WebSocket.OPEN) {
    $('#error').textContent = 'Disconnected. Try again when connected.'
    return
  }
  $('#error').textContent = ''
  socket.send(JSON.stringify(command))
}

function studio() {
  const template = $<HTMLTemplateElement>('#studio').content
  document.body.prepend(template.querySelector('header')!)
  $('main').append(template)
  $<HTMLAnchorElement>('#capture-link').href = `/${slug}`
  const username = $<HTMLInputElement>('#username')
  const comment = $<HTMLInputElement>('#chat input')
  const coins = $<HTMLInputElement>('#custom input')
  $('#random').onclick = () => {
    const names = ['sunny', 'kai', 'milo', 'luna', 'ivy', 'max', 'juno', 'ocean']
    username.value = names[Math.floor(Math.random() * names.length)] + Math.floor(Math.random() * 1000)
  }
  $('#chat').onsubmit = e => {
    e.preventDefault()
    if (!username.reportValidity()) return
    send({ type: 'comment', name: username.value, text: comment.value })
    comment.value = ''
  }
  function gift(amount: number) {
    if (username.reportValidity()) {
      send({ type: 'gift', name: username.value, streakId: crypto.randomUUID(), coins: amount, final: true })
    }
  }
  giftButtons(gift)
  $('#custom').onsubmit = e => {
    e.preventDefault()
    gift(coins.valueAsNumber)
  }
  $('#fill').onclick = () => send({ type: 'fill' })
  $('#reset').onclick = () => {
    if (confirm('Clear all players and progress for this rehearsal?')) send({ type: 'reset' })
  }
}

function playtest() {
  document.body.className = 'play'
  $('main').insertAdjacentHTML('beforeend', playHTML)
  const home = document.createElement('a')
  home.href = '/'; home.className = 'pool-home'; home.setAttribute('aria-label', 'Oyunlara dön')
  home.append(createElement(House))
  $('.live-bar').append(home)
  $<HTMLMetaElement>('meta[name="viewport"]').content += ', viewport-fit=cover, interactive-widget=resizes-content'
  const handle = $<HTMLInputElement>('#handle')
  const phrase = $<HTMLInputElement>('#phrase')
  const comment = $<HTMLInputElement>('#chat input')
  $('#join h1').textContent = join.title
  $('#join button span').textContent = join.button
  $('#join em').textContent = phrase.placeholder = join.word
  phrase.maxLength = join.word.length
  const places = placeIndicator(true)
  $('#join').prepend(places)
  if (document.querySelector('meta[name="game-host-enabled"][content="true"]')) {
    const notice = document.createElement('p')
    notice.className = 'game-host-notice'
    notice.textContent = 'The game host can see your sign-in email.'
    $('#join').append(notice)
  }
  let awaitingPlace = false
  const availability = watchAvailability(values => {
    const value = values?.find(value => value.slug === slug)
    showAvailablePlaces(places, value)
    if (awaitingPlace && value && value.taken < value.quota && !$('#join').hidden && socket?.readyState === WebSocket.OPEN) {
      $<HTMLFormElement>('#join').requestSubmit()
    }
  })
  quotaRefused = () => { awaitingPlace = true; void availability.refresh() }
  $('#feed').setAttribute('aria-label', join.chat)
  $('#join').onsubmit = e => {
    e.preventDefault()
    awaitingPlace = false
    if (phrase.value.trim().toLowerCase() !== join.word.toLowerCase()) {
      $('#error').textContent = `Type ${join.word} to enter.`
      phrase.focus()
      return
    }
    send({ type: 'join', name: handle.value, text: phrase.value })
  }
  $('#chat').onsubmit = e => {
    e.preventDefault()
    send({ type: 'comment', text: comment.value })
    comment.value = ''
  }
  const sheet = $<HTMLDialogElement>('#sheet')
  const open = $('#open-gifts')
  open.onclick = () => {
    sheet.showModal()
    open.setAttribute('aria-expanded', 'true')
  }
  sheet.onclose = () => open.setAttribute('aria-expanded', 'false')
  $('#close-gifts').onclick = () => sheet.close()
  sheet.onclick = event => {
    if (event.target !== sheet) return
    const { left, right, top } = sheet.getBoundingClientRect()
    if (event.clientX < left || event.clientX > right || event.clientY < top) sheet.close()
  }
  giftButtons(coins => {
    sheet.close()
    send({ type: 'gift', streakId: crypto.randomUUID(), coins })
  })
}

function showPlayer(state: Snapshot, self?: string | null) {
  if ($('#join').hidden !== !!self) {
    $('#error').textContent = ''
    $<HTMLFormElement>('#join').reset()
    $<HTMLFormElement>('#chat').reset()
  }
  $('#join').hidden = $('#welcome').hidden = !!self
  $('#interact').hidden = $('#self').hidden = !self
  if (self) {
    $('#self strong').textContent = `@${self}`
    $('#score').textContent = game.score(state, self).toLocaleString('en-US')
  }
}

function giftButtons(gift: (coins: number) => void) {
  for (const [i, { label, coins, hint, tint }] of gifts.entries()) {
    const button = document.createElement('button')
    button.innerHTML = `<img alt=""><b><span class="coin"></span>${coins}</b>`
    const icon = button.querySelector('img')!
    icon.src = game.giftIcon(i)
    icon.after(label)
    button.style.setProperty('--tint', tint)
    button.title = hint
    button.onclick = () => gift(coins)
    $('#gifts').append(button)
  }
}

function bindSound() {
  const { toggleSound } = game
  if (!toggleSound) {
    $('#audio').remove()
    return
  }
  $('#audio').onclick = async () => {
    const on = await toggleSound()
    $('#audio').setAttribute('aria-pressed', String(on))
    $('#audio').replaceChildren(createElement(on ? Volume2 : VolumeX))
    if (!play) $('#audio').append(on ? 'Sound on' : 'Sound off')
  }
}

function updateFeed(state: Snapshot) {
  $('#count').textContent = play ? String(state.count) : `${state.count} / ${capacity}`
  const list = $('#feed')
  list.replaceChildren()
  if (!state.feed.length && !play) list.textContent = 'Send a comment or gift to start.'
  for (const item of state.feed) {
    const row = document.createElement('li')
    const avatar = document.createElement('b')
    avatar.textContent = item.name[0].toUpperCase()
    avatar.style.setProperty('--hue', String((item.name.charCodeAt(0) * 43 + item.name.length * 19) % 360))
    const name = document.createElement('strong')
    name.textContent = `@${item.name}`
    const text = document.createElement('span')
    const joined = play && item.action === 'comment' && item.text.toLowerCase() === join.word.toLowerCase()
    text.textContent = joined ? 'joined' : item.text
    row.append(avatar, name, text)
    if (item.coins) {
      const amount = document.createElement('b')
      amount.innerHTML = `<span class="coin"></span>${item.coins}`
      row.append(amount)
    }
    list.append(row)
  }
}

if (capture) {
  document.body.className = 'capture'
  if (game.toggleSound) document.body.onclick = game.toggleSound
} else if (hosted) {
  playtest()
} else {
  studio()
}
if (!capture) {
  $('[data-brand]').textContent = game.meta.brand
  $<HTMLImageElement>('.brand img, .identity img').src = game.icon
  bindSound()
}
createIcons({ icons: { Activity, ArrowRight, ArrowUpRight, AtSign, Dices, Eye, Gift, Send, X,
  RotateCcw, Scan, SendHorizontal, SlidersHorizontal, UserRoundPlus, UsersRound, VolumeX } })

const stage = game.mount($('#scene'))
let retry = 1000
function connect() {
  const path = `/${slug}/party`
  socket = new WebSocket(new URL(path + (play ? '?play' : capture ? '?capture' : ''), location.href))
  let initial = true
  socket.onmessage = event => {
    const message: Message = JSON.parse(event.data)
    if (message.type === 'error') {
      if (!capture) $('#error').textContent = message.message
      if (play && 'code' in message && message.code === 'quota-full') quotaRefused?.()
      return
    }
    if (!capture) {
      if (play && initial) $('#error').textContent = ''
      $('#status').textContent = play ? 'LIVE' : 'Connected'
      $('#status').className = 'online'
      $<HTMLFieldSetElement>('fieldset').disabled = false
      if (hosted) {
        showPlayer(message, message.self)
      } else {
        $<HTMLButtonElement>('#reset').disabled = false
        $<HTMLButtonElement>('#fill').disabled = message.count >= capacity
      }
      updateFeed(message)
    }
    stage(message, initial)
    retry = 1000
    initial = false
  }
  socket.onclose = event => {
    if (event.code === 4001) {
      if (play) {
        $<HTMLDialogElement>('#sheet').close()
        showPlayer({ type: 'state', now: Date.now(), count: 0, feed: [] }, null)
        $('#error').textContent = 'Removed by the game host. Reload if you want to join again.'
        $('#status').textContent = 'Disconnected'
        $('#status').className = ''
        $<HTMLFieldSetElement>('fieldset').disabled = true
        quotaRefused = undefined
      }
      return
    }
    if (!capture) {
      if (play) $<HTMLDialogElement>('#sheet').close()
      $('#status').textContent = 'Reconnecting'
      $('#status').className = ''
      if (play && initial) $('#error').textContent = 'Can’t reconnect. Reload to check your sign-in.'
      for (const control of document.querySelectorAll<HTMLButtonElement | HTMLFieldSetElement>('fieldset, .activity button')) {
        control.disabled = true
      }
    }
    setTimeout(connect, retry)
    retry = Math.min(15000, retry * 2)
  }
}
connect()
}
