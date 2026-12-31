import { meta, type Party } from './shared.ts'
import gifts from './gifts.svg?no-inline'
import { popSound } from './sound.ts'
import { createPeople, type Pose } from './people.ts'
import { drawVenue } from './venue.ts'
import './stage.css'

const spots = [
  [104, 1090], [382, 1375], [974, 1090], [714, 1375], [248, 1160],
  [535, 1550], [308, 1735], [829, 1160], [764, 1735], [532, 1750],
]

function placement(index: number, count: number) {
  if (count <= spots.length) {
    const [x, y] = spots[index]
    return { x, y, scale: y > 1200 ? 1.25 : .89 }
  }
  const columns = Math.max(5, Math.ceil(Math.sqrt(count * 1.25)))
  const row = Math.floor(index / columns)
  const y = 1185 + row * 580 / (Math.ceil(count / columns) - 1)
  const width = y < 1200 ? 1010 : 650 + (y - 1200) * .41
  return { x: 540 + ((index % columns + .5) / columns - .5) * width, y, scale: Math.min(.83, 4.7 / columns) }
}

function celebrate(name: string, sound: () => void) {
  const burst = document.createElement('div')
  burst.dataset.effect = 'champagne'
  const toast = document.createElement('strong')
  toast.textContent = `@${name} popped champagne!`
  const bottle = new Image()
  bottle.src = `${gifts}#gift2`
  bottle.alt = ''
  burst.append(toast, bottle)
  for (let i = 0; i < 96; i++) {
    const bit = document.createElement('i')
    bit.style.left = `${Math.random() * 100}%`
    bit.style.background = ['#ff398a', '#45fffd', '#ffda44', '#fff', '#995bff'][i % 5]
    bit.style.animationDelay = `${Math.random() * .72}s`
    burst.append(bit)
  }
  document.querySelector('#fx')!.replaceChildren(burst)
  document.querySelector('#scene')!.animate(
    ['0', '1%', '-1%', '.7%', '-.7%', '0'].map(x => ({ transform: `translateX(${x})` })),
    { duration: 300 },
  )
  sound()
  setTimeout(() => burst.remove(), 3200)
}

function leaderboard(hosts: Party['hosts']) {
  const list = document.querySelector('#wall ol')!
  list.replaceChildren()
  for (let i = 0; i < 5; i++) {
    const row = document.createElement('li')
    const host = hosts[i]
    row.innerHTML = `<b>${i + 1}</b><span></span><strong></strong><i class="coin"></i>`
    row.querySelector('span')!.textContent = host ? `@${host.name}` : 'Open seat'
    row.querySelector('strong')!.textContent = host ? host.coins.toLocaleString('en-US') : '—'
    list.append(row)
  }
}

export function createStage() {
  void drawVenue()
  const render = createPeople()
  const names = document.querySelector<HTMLElement>('#names')!
  const booth = document.querySelector<HTMLElement>('#booth')!
  const banner = booth.querySelector('strong')!
  const invite = document.querySelector<HTMLElement>('#invitation')!
  for (const speaker of booth.querySelectorAll('span')) {
    for (let i = 0; i < 9; i++) {
      const bar = document.createElement('i')
      bar.style.animationDelay = `${-i * .14}s`
      speaker.append(bar)
    }
  }
  let displayed: { pose: Pose; label: HTMLElement; joinedAt: number; destination: number }[] = []
  let offset = 0
  let lastFrame = 0
  let lastId: string | undefined
  let dj: Party['dj'] = null
  let waiting = 0
  let seconds = -1
  function frame(timestamp: number) {
    requestAnimationFrame(frame)
    if (timestamp - lastFrame < 1000 / 32) return
    lastFrame = timestamp
    const now = timestamp + offset
    if (dj) {
      const remaining = Math.max(0, Math.ceil((dj.until - now) / 1000))
      if (remaining !== seconds) {
        seconds = remaining
        banner.textContent = `DJ @${dj.name} · ${remaining}s${waiting ? ` · +${waiting} queued` : ''}`
      }
    }
    for (const { pose, label, joinedAt, destination } of displayed) {
      const walk = Math.max(0, 1 - (now - joinedAt) / 1400)
      pose.walking = walk > 0 && !pose.dj && !pose.vip
      pose.x = destination + (pose.walking ? (destination < 540 ? -1 : 1) * walk ** 2 * 330 : 0)
      if (pose.swimming) pose.x += Math.sin(now / 910 + pose.index) * 10 * pose.scale
      label.style.left = `${pose.x / 10.8}%`
    }
    render(displayed.map(d => d.pose), now / 1000)
  }
  requestAnimationFrame(frame)

  return (party: Party, initial: boolean) => {
    offset = party.now - performance.now()
    dj = party.dj
    seconds = -1
    waiting = party.queue.length
    const latest = party.feed[0]
    if (!initial && latest?.action === 'pop' && latest.id !== lastId) celebrate(latest.name, popSound)
    lastId = latest?.id
    if (!party.guests.length) document.querySelector('#fx')!.replaceChildren()
    leaderboard(party.hosts)
    if (dj) booth.dataset.effect = 'dj'
    else delete booth.dataset.effect
    banner.textContent = dj ? `DJ @${dj.name}` : 'SUNDOWN'
    invite.lastChild!.textContent = party.guests.length === meta.capacity ? ' Party full' : ' Comment to join'
    names.replaceChildren()
    displayed = []
    // Use the unoccupied pool spots first, then move deck guests if every float is VIP.
    const slots = party.guests.map((_, i) => placement(i, party.guests.length))
    const vacant = spots.slice(slots.length).filter(([, y]) => y > 1200)
    party.guests.forEach((guest, i) => {
      if (!guest.vipUntil || slots[i].y > 1200) return
      const free = slots.findIndex((s, j) => s.y > 1200 && !party.guests[j].vipUntil)
      const empty = vacant.shift()
      if (empty) slots[i] = { x: empty[0], y: empty[1], scale: 1.25 }
      else if (free >= 0) [slots[i], slots[free]] = [slots[free], slots[i]]
      else {
        const columns = Math.ceil(Math.sqrt(slots.length))
        const rowSize = 530 / Math.ceil(slots.length / columns)
        slots.forEach((_, j) => {
          slots[j] = {
            x: 540 + (j % columns - (columns - 1) / 2) * 600 / columns,
            y: 1250 + Math.floor(j / columns) * rowSize,
            scale: Math.min(1, 4 / columns),
          }
        })
      }
    })
    const guests = dj ? party.guests : [...party.guests, { name: '', joinedAt: 0, vipUntil: 0, splashUntil: 0 }]
    guests.forEach((guest, index) => {
      const isDJ = !guest.name || dj?.name === guest.name
      const spot = isDJ ? { x: 540, y: 1024, scale: .97 } : slots[index]
      const pose: Pose = {
        ...spot, index: guest.name ? index : 4, dj: isDJ, walking: false,
        vip: !!guest.vipUntil && !isDJ, swimming: spot.y > 1200, splash: !!guest.splashUntil,
      }
      const label = document.createElement('div')
      if (guest.name) {
        label.dataset.guest = guest.name
        label.textContent = `${pose.vip ? '★ ' : ''}@${guest.name}`
        label.style.top = `${(pose.y - pose.scale * (pose.swimming ? 145 : 193)) / 19.2}%`
        label.style.fontSize = `${Math.min(3.2, pose.scale * 3.3)}cqw`
        label.style.maxWidth = `${Math.min(27, pose.scale * 21)}cqw`
        label.hidden = isDJ
        if (pose.vip) label.dataset.effect = 'vip'
        if (pose.splash) {
          const spray = document.createElement('span')
          spray.dataset.effect = 'splash'
          spray.textContent = '💦'
          label.append(spray)
        }
        names.append(label)
      }
      displayed.push({ pose, label, joinedAt: guest.joinedAt, destination: spot.x })
    })
  }
}
