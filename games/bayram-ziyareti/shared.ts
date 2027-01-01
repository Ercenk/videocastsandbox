import type { GameMeta } from '../../src/protocol.ts'
import type { Visitor } from '../../src/seasonal.ts'

export function compareStanding(a: Visitor, b: Visitor) {
  return b.visits.length - a.visits.length || b.sweets - a.sweets || a.last - b.last
}

export const meta: GameMeta = {
  direct: true,
  title: 'Bayram Ziyareti',
  brand: 'Mahallede bayram var',
  capacity: 12,
  join: { word: 'katıl', title: 'Bayram ziyaretine katıl', button: 'Mahalleye gir', chat: 'Adını seç, ziyarete başla.' },
  gifts: [],
}

export const elders = [
  { name: 'Nermin Teyze', personality: 'Bayramlık meraklısı', line: 'Bayramlığın ne güzel olmuş, güle güle giy!' },
  { name: 'Hasan Dede', personality: 'Mahallenin hikâyecisi', line: 'Bizim eski bayramları bir anlatsam, şekerin erir!' },
  { name: 'Emine Nine', personality: 'Çay sevdalısı', line: 'Bir çay içmeden bırakmam, demlik de seni bekliyor.' },
  { name: 'Cemil Amca', personality: 'Neşeli bahçıvan', line: 'Çiçekler bile bugün bayramlıklarını giymiş.' },
  { name: 'Ayten Hala', personality: 'Fotoğraf ustası', line: 'Bir gülümse, bu bayramı da albüme koyalım!' },
  { name: 'Rıza Dayı', personality: 'Tatlı şakacı', line: 'Şekerler sayılı değil, gülümsemeler sayılı!' },
  { name: 'Fatma Teyze', personality: 'Örgü sanatçısı', line: 'Sana ördüğüm atkıyı kışa sakladım, şekeri şimdi al.' },
  { name: 'İsmail Dede', personality: 'Müzik tutkunu', line: 'Kapı çalınca evin en güzel şarkısı başlıyor.' },
] as const

export interface Point { readonly x: number; readonly y: number }
export interface Home extends Point {
  readonly id: number
  readonly elder: number
  readonly opensAt: number
  readonly tea: boolean
}

export const square: Point = { x: 0, y: 0 }
export const walkMs = 3_000
export const greetingMs = 7_000
export const teaMs = 4_000
export const rideSavingMs = 9_000
export const homes: readonly Home[] = Array.from({ length: 16 }, (_, id) => ({
  id,
  x: id % 4 + 1,
  y: Math.floor(id / 4),
  elder: id % elders.length,
  opensAt: id < 12 ? 0 : 60_000,
  tea: id === 2 || id === 6 || id === 9,
}))

export function walkingTime(from: Point, to: Point): number {
  return Math.max(walkMs, (Math.abs(to.x - from.x) + Math.abs(to.y - from.y)) * walkMs)
}
