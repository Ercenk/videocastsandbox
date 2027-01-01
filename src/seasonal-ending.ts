import type { Kind, SeasonalState, Visitor } from './seasonal.ts'
import { competitionView, standingGap } from './seasonal-competition.ts'
import { dishes } from '../games/iftar-sofrasi/shared.ts'
import { scoreBreakdown } from '../games/sila-yolu/shared.ts'

export function endingMoment(phase: SeasonalState['phase'], now: number, ends: number) {
  return phase === 'playing' && ends > now && ends - now <= 30_000
}

export function revealState(kind: Kind, count: number, elapsed: number, skipped = false, reduced = false) {
  if (skipped || reduced) return { active: false, revealed: count }
  const intro = kind === 'iftar' ? 4200 : kind === 'sila' ? 3000 : 0
  const time = elapsed - intro
  return { active: time >= 0 && time < 2400, revealed: time < 0 ? 0 : Math.min(count, 1 + Math.floor(time / 2400 * count)) }
}

export function roundReport(kind: Kind, players: readonly Visitor[], focus: string) {
  const view = competitionView(kind, players, focus)
  const me = view.field.find(p => p.name === focus)
  if (!me) return
  const rival = view.ahead ?? view.behind
  let gap = 'Bu turdaki tek oyuncusun'
  if (rival) {
    const difference = standingGap(kind, me, rival)
    if (difference.value) gap = `${rival.name} · ${difference.value.toLocaleString('tr')} ${difference.unit} ${view.ahead ? 'önde' : 'geride'}`
    else {
      const time = kind === 'sila' ? Math.abs(me.arrivedAt - rival.arrivedAt) : Math.abs(me.last - rival.last)
      gap = kind === 'iftar' && me.last !== rival.last && (!me.last || !rival.last)
        ? `${rival.name} · eşit puan, ${rival.last ? 'konuğu var' : 'konuğu yok'}`
        : time ? `${rival.name} · ${(time / 1000).toLocaleString('tr')} sn ${view.ahead ? 'erken' : 'geç'}`
        : kind === 'bayram' ? 'Ziyaretler ve şekerler eşit' : 'Puanlar ve süreler eşit'
    }
  }
  let tip: string
  if (kind === 'bayram') {
    tip = !me.visits.length ? 'Bir kapı seç; selamla, tepsiden al.'
      : me.sweets < me.visits.length * 3 ? 'Halka dolunca selamla; 3 şeker kazan.'
      : me.visits.length < 16 ? `${16 - me.visits.length} kapı kaldı; her eve bir kez uğra.`
      : 'Tüm kapıları gezdin; eşitlikte erken bitiren önde.'
  } else if (kind === 'iftar') {
    const sets = Math.min(...me.courses)
    const empty = Math.min(8, sets * 2) - me.guests.length
    const missing = ['Çorba', 'Yan yemek', 'Tatlı', 'Ana yemek'].filter((_, i) => me.courses[i] === sets)
    tip = !sets ? `Takımı tamamla: ${missing.join(', ')}.`
      : empty > 0 ? `${empty} boş yer kaldı; yürüyen konuğa dokun.`
      : me.parts.dishes < me.dishes.reduce((sum, i) => sum + dishes[i].points, 0) ? 'Yemek soğudu; hazır tencereye hemen dokun.'
      : me.parts.favourites < me.guests.length * 10 ? 'Konuk balonundaki yemeği önce hazırla.'
      : 'Eşit puanda son konuğu erken oturtan önde.'
  } else {
    const missing = 3 - scoreBreakdown(me).wishes / 30
    tip = me.penalties ? `Çalışmalarda ${me.penalties / 1000} sn kayıp; şerit değiştir.`
      : missing ? `${missing} dilek kaldı; aile balonlarını izle.`
      : 'Üç dilek tamam; eşit puanda erken varan önde.'
  }
  return { gap, tip, rank: view.rank }
}
