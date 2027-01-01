import './home.css'
import { slugs } from '../games/registry.ts'
import type { GameHome } from './game-home.ts'
import { placeIndicator, showAvailablePlaces, watchAvailability } from './availability-client.ts'

const homes = import.meta.glob<GameHome>('../games/*/home.ts', { eager: true, import: 'default' })
const ordered = [...slugs.filter(slug => slug !== 'pool'), ...slugs.filter(slug => slug === 'pool')]
const games = document.querySelector<HTMLElement>('.home-games')!
const indicators = new Map<string, HTMLElement>()

for (const slug of ordered) {
  const home = homes[`../games/${slug}/home.ts`]
  if (!home) throw new Error(`Missing home metadata for ${slug}`)
  const card = document.createElement('a')
  card.className = 'home-card'; card.href = `/${slug}/play`; card.dataset.game = slug
  const duration = home.roundSeconds === null ? 'Süre sınırı yok' : `${home.roundSeconds / 60} dakika`
  const language = home.language === 'en' ? 'İngilizce parti odası' : 'Türkçe'
  card.setAttribute('aria-label', `${home.title} · ${home.goal} · ${duration} · ${language}`)
  card.style.setProperty('--game-colour', home.colour)
  const scene = document.createElement('div'); scene.className = 'home-scene'
  const art = document.createElement('img')
  art.className = 'home-art'; art.src = home.art; art.alt = ''; art.width = 405; art.height = 720
  art.decoding = 'async'
  const logo = document.createElement('img')
  logo.className = 'home-logo'; logo.src = home.logo; logo.alt = ''; logo.width = 320; logo.height = 144
  const title = document.createElement('h2'); title.textContent = home.title
  title.className = 'visually-hidden'
  scene.append(art, logo, title)
  const content = document.createElement('div'); content.className = 'home-content'
  const goal = document.createElement('p'); goal.textContent = home.goal
  const details = document.createElement('div'); details.className = 'home-details'
  const time = document.createElement('span'); time.className = 'home-duration'; time.textContent = duration
  const tongue = document.createElement('span'); tongue.textContent = language
  const action = document.createElement('span'); action.className = 'home-action'; action.textContent = 'Oyuna katıl →'
  const places = placeIndicator(); indicators.set(slug, places)
  details.append(time, tongue); content.append(goal, details, places, action)
  card.append(scene, content); games.append(card)
}
watchAvailability(values => {
  for (const [slug, indicator] of indicators) showAvailablePlaces(indicator, values?.find(value => value.slug === slug))
})
