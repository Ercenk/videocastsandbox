import '@fontsource-variable/space-grotesk'
import '@fontsource/barlow-condensed/latin-900-italic.css'
import './style.css'
import {
  Activity, ArrowRight, ArrowUpRight, AtSign, Crown, Dices, Eye, Gift,
  MessageCircle, RotateCcw, Send, X,
  Scan, SendHorizontal, SlidersHorizontal, UserRoundPlus, UsersRound, VolumeX,
  Volume2, createIcons, createElement,
} from 'lucide'
import { capacity, type Command, type Message, type Party, type PlayCommand } from './protocol.ts'
import playHTML from './play.html?raw'
import { createStage } from './stage.ts'
import { toggleSound, popSound } from './sound.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const hosted = import.meta.env.MODE === 'hosted'
const play = hosted && location.pathname === '/pool/play'
const capture = hosted ? !play : new URLSearchParams(location.search).has('capture')
const gifts = [
  ['Splash', 3, '1–4 · Splash water'],
  ['VIP float', 25, '5–29 · VIP float for 20 seconds'],
  ['Champagne', 50, '30–99 · Champagne & confetti'],
  ['DJ booth', 100, '100+ · Take the booth for 15 seconds'],
] as const
let socket: WebSocket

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
    if (confirm('Clear all guests, gifts and rankings for this rehearsal?')) send({ type: 'reset' })
  }
}

function playtest() {
  document.body.className = 'play'
  $('main').insertAdjacentHTML('beforeend', playHTML)
  $<HTMLMetaElement>('meta[name="viewport"]').content += ', viewport-fit=cover, interactive-widget=resizes-content'
  const handle = $<HTMLInputElement>('#handle')
  const phrase = $<HTMLInputElement>('#phrase')
  const comment = $<HTMLInputElement>('#chat input')
  $('#join').onsubmit = e => {
    e.preventDefault()
    if (phrase.value.trim().toLowerCase() !== 'join') {
      $('#error').textContent = 'Type join to enter the party.'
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

function showPlayer(party: Party, self?: string | null) {
  const guest = party.guests.find(g => g.name === self)
  if ($('#join').hidden !== !!guest) {
    $('#error').textContent = ''
    $<HTMLFormElement>('#join').reset()
    $<HTMLFormElement>('#chat').reset()
  }
  $('#join').hidden = $('#welcome').hidden = !!guest
  $('#interact').hidden = $('#self').hidden = !guest
  if (guest) {
    $('#self strong').textContent = `@${guest.name}`
    $('#score').textContent = guest.coins.toLocaleString('en-US')
  }
}

function giftButtons(gift: (coins: number) => void) {
  for (const [i, [label, value, title]] of gifts.entries()) {
    const button = document.createElement('button')
    button.innerHTML = `<img src="/gifts.svg#gift${i}" alt="">${label}<b><span class="coin"></span>${value}</b>`
    button.title = title
    button.onclick = () => gift(value)
    $('#gifts').append(button)
  }
}

function bindSound() {
  $('#audio').onclick = async () => {
    const on = await toggleSound()
    $('#audio').setAttribute('aria-pressed', String(on))
    $('#audio').replaceChildren(createElement(on ? Volume2 : VolumeX))
    if (!play) $('#audio').append(on ? 'Sound on' : 'Sound off')
  }
}

function updateFeed(party: Party) {
  $('#count').textContent = play ? String(party.guests.length) : `${party.guests.length} / ${capacity}`
  const list = $('#feed')
  list.replaceChildren()
  if (!party.feed.length && !play) list.textContent = 'Send a comment or gift to start the party.'
  for (const item of party.feed) {
    const row = document.createElement('li')
    const avatar = document.createElement('b')
    avatar.textContent = item.name[0].toUpperCase()
    avatar.style.setProperty('--hue', String((item.name.charCodeAt(0) * 43 + item.name.length * 19) % 360))
    const name = document.createElement('strong')
    name.textContent = `@${item.name}`
    const text = document.createElement('span')
    const joined = play && item.action === 'comment' && party.guests.some(g => g.name === item.name && g.joinedAt === item.at)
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
  document.body.onclick = toggleSound
} else if (hosted) {
  playtest()
} else {
  studio()
}
if (!capture) bindSound()
createIcons({ icons: { Activity, ArrowRight, ArrowUpRight, AtSign, Crown, Dices, Eye, Gift, MessageCircle, Send, X,
  RotateCcw, Scan, SendHorizontal, SlidersHorizontal, UserRoundPlus, UsersRound, VolumeX } })

const stage = createStage()
let retry = 1000
function connect() {
  const path = hosted ? '/pool/party' : '/party'
  socket = new WebSocket(new URL(path + (play ? '?play' : capture ? '?capture' : ''), location.href))
  let initial = true
  socket.onmessage = event => {
    const message: Message = JSON.parse(event.data)
    if (message.type === 'error') {
      if (!capture) $('#error').textContent = message.message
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
        $<HTMLButtonElement>('#fill').disabled = message.guests.length >= capacity
      }
      updateFeed(message)
    }
    stage(message, initial, popSound)
    retry = 1000
    initial = false
  }
  socket.onclose = () => {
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
