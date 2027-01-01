import { button, el, setText } from './seasonal-client.ts'
import { createPractice, goals, nextGuidance } from './practice.ts'
import type { Kind, SeasonalState, Visitor } from './seasonal.ts'
import { icon } from './seasonal-world.ts'

export function seasonalCoach(app: HTMLElement, stage: HTMLElement, slug: string, kind: Kind,
  draw: (state: SeasonalState) => void, resume: () => void, interactive = true) {
  const key = `practice-v1:${slug}`, roundKey = `guided-round-v1:${slug}`
  let practice: ReturnType<typeof createPractice> | undefined
  let latest: SeasonalState | undefined, self: string | null = null
  let interaction = Date.now(), forced = false
  let focused: HTMLElement | null = null, describedBy: string | null = null
  let lastTarget: HTMLElement | undefined
  let pending: { action: Record<string, unknown>; before: Visitor; target?: HTMLElement } | undefined
  let toastTimer: ReturnType<typeof setTimeout> | undefined
  let feedbackUntil = 0, firstStep = '', leftFirstStep = false
  let practiceNotice: { message: string; until: number } | undefined
  const goal = el('div', '', 'round-goal')
  goal.innerHTML = icon(kind === 'bayram' ? 'bag' : kind === 'sila' ? 'gift' : 'set')
  goal.append(el('span', goals[kind]))
  const panel = el('section', '', 'coach-panel')
  const friend = el('div', '', 'coach-friend')
  friend.setAttribute('aria-hidden', 'true')
  const hat = kind === 'sila'
    ? '<path d="M12 30Q12 7 32 10q20-1 20 20" fill="#287c79"/><path d="M25 25q26-8 32 7H25z" fill="#efb548"/>'
    : kind === 'iftar'
      ? '<path d="M12 32V20C1 7 20-2 26 8 33-5 53 2 49 15c13 4 9 18 2 18" fill="#fff5da"/><path d="M13 25h38v10H13z" fill="#f3c274"/>'
      : '<path d="M5 61 12 27Q15 6 33 8q18 0 23 25l4 28" fill="#be6385"/>'
  friend.innerHTML = `<svg viewBox="0 0 64 76"><path d="M5 76q1-29 27-29t27 29" fill="${kind === 'sila' ? '#35887e' : kind === 'iftar' ? '#e5a152' : '#9d4c77'}"/><ellipse cx="32" cy="36" rx="20" ry="25" fill="#4a3348"/>${hat}<ellipse cx="32" cy="37" rx="17" ry="21" fill="#f8c58e"/><path d="M19 29q4-3 8-1m11 0q4-2 8 1" fill="none" stroke="#75504b" stroke-width="2" stroke-linecap="round"/><path d="M21 36h1m20 0h1" stroke="#4b3546" stroke-width="4" stroke-linecap="round"/><ellipse cx="20" cy="43" rx="4" ry="2" fill="#ed9991"/><ellipse cx="44" cy="43" rx="4" ry="2" fill="#ed9991"/><path d="M25 47q7 8 14 0" fill="#fff6de" stroke="#a9605c" stroke-width="1.5" stroke-linecap="round"/><path d="M15 66q10-8 15 1m5 0q10-8 15 0" fill="none" stroke="#f8c58e" stroke-width="8" stroke-linecap="round"/></svg>`
  const badge = el('strong', '', 'coach-badge')
  const text = el('p', '', 'coach-copy')
  text.id = 'coach-instruction'; text.setAttribute('role', 'status'); text.setAttribute('aria-live', 'polite')
  const goalText = el('p', { bayram: 'En çok ziyaretle kazan.', sila: 'Hediyelerle en yüksek puanı al.', iftar: 'Konuk ağırla, en yüksek puanı al.' }[kind], 'coach-goal')
  const skip = button('Alıştırmayı atla', () => finish(false), 'coach-skip')
  const finishButton = button('Oyuna hazırım', () => finish(true), 'primary-action')
  panel.append(friend, badge, goalText, text, skip, finishButton)
  const pointer = el('div', '', 'coach-pointer')
  pointer.setAttribute('aria-hidden', 'true')
  pointer.innerHTML = '<svg viewBox="0 0 64 76"><path d="M25 36V10c0-9 12-9 12 0v23c0-7 11-7 11 1 4-5 12-1 10 6l-4 23c-2 12-25 16-33 4L6 46c-5-8 4-14 10-7l9 10" fill="#ffe2ad" stroke="#67425c" stroke-width="3"/><path d="M30 6v-5M17 11l-5-4m31 4 5-4" stroke="#fff4c2" stroke-width="4" stroke-linecap="round"/></svg>'
  const help = button('?', () => start(), 'scene-help')
  help.setAttribute('aria-label', 'Nasıl oynanır? Alıştırmayı aç')
  const toast = el('div', '', 'object-feedback')
  toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite')
  goal.hidden = help.hidden = !interactive
  panel.hidden = pointer.hidden = toast.hidden = true
  app.append(goal, panel, pointer, help, toast)
  function clearFocus() {
    if (!focused) return
    delete focused.dataset.coachTarget
    if (describedBy === null) focused.removeAttribute('aria-describedby')
    else focused.setAttribute('aria-describedby', describedBy)
    focused = null
  }
  function feedback(message: string, target = lastTarget, rival?: string, action = '') {
    if (practice) {
      practiceNotice = { message, until: Date.now() + 1800 }
      return
    }
    feedbackUntil = Date.now() + 2400
    app.classList.add('has-feedback'); app.classList.remove('has-coach')
    clearFocus(); panel.hidden = pointer.hidden = true
    const bounds = target?.getBoundingClientRect(), scene = app.getBoundingClientRect()
    toast.classList.toggle('rival-feedback', !!rival)
    toast.dataset.action = action
    if (rival) toast.dataset.rivalKind = rival
    else delete toast.dataset.rivalKind
    setText(toast, message); toast.hidden = false
    const size = toast.getBoundingClientRect()
    const x = bounds?.width ? bounds.left + bounds.width / 2 - scene.left : scene.width / 2
    const y = bounds?.height ? bounds.top - scene.top - size.height - 8 : scene.height * .5
    toast.style.left = `${Math.max(size.width / 2 + 12, Math.min(scene.width - size.width / 2 - 12, x))}px`
    toast.style.top = `${Math.max(scene.height * .24, Math.min(scene.height * .83 - size.height, y))}px`
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toast.hidden = true; app.classList.remove('has-feedback') }, 2400)
  }
  function start() {
    if (!interactive || practice) return
    practice = createPractice(kind, Date.now())
    firstStep = ''; leftFirstStep = false; practiceNotice = undefined; feedbackUntil = 0
    clearTimeout(toastTimer); toast.hidden = true; app.classList.remove('has-feedback')
    app.classList.add('is-practicing')
    app.dataset.phase = 'playing'
    interaction = Date.now(); forced = true
    paint()
  }
  function finish(completed: boolean) {
    if (!practice) return
    localStorage.setItem(key, completed ? 'complete' : 'skipped')
    practice = undefined; clearFocus()
    app.classList.remove('is-practicing')
    panel.hidden = pointer.hidden = true
    interaction = Date.now()
    resume()
  }
  function success(a: Record<string, unknown>, player?: Visitor) {
    if (a.kind === 'lane' && !toast.hidden && toast.dataset.rivalKind) return
    const messages: Record<string, string> = {
      visit: 'Kapıya gidiyorsun!', complete: 'Ziyaret tamamlandı! Şeker kesende.',
      cook: 'Yemek ocağa yerleşti.', serve: 'Yemek sofrada!', seat: 'Komşun sofraya oturdu.',
      lane: 'Şerit değişti.', drop: 'Bagajda yer açıldı.',
    }
    return a.kind === 'greet' ? player?.gestures.length === 1 ? 'İlk selam tamam! Halka dolunca bir daha selamla.' : 'İkinci selam tamam! Sırada şeker tepsisi var.' : messages[String(a.kind)]
  }
  function paint() {
    if (practice) {
      practice.tick(Date.now()); draw(practice.state)
    }
    const state = practice?.state ?? latest
    const guide = practice?.guidance() ?? (state && nextGuidance(state, self))
    const teaching = interactive && Date.now() >= feedbackUntil && (!!practice || !!guide && !!state && state.phase === 'playing' && !!self
      && (forced || !localStorage.getItem(roundKey)) && Date.now() - interaction >= 4000
    )
    goal.hidden = !interactive || !!practice || state?.phase !== 'waiting'
    panel.hidden = !teaching
    skip.hidden = !practice || practice.done
    finishButton.hidden = !practice?.done
    help.hidden = !interactive || !!practice
    app.classList.toggle('has-coach', teaching)
    if (!teaching) { clearFocus(); pointer.hidden = true; return }
    setText(badge, practice ? latest?.phase === 'playing' && self
      ? 'Alıştırma · Gerçek turun sürüyor'
      : 'Alıştırma · Hızlı prova, puan sayılmaz' : 'Birlikte deneyelim')
    const instruction = practice?.done ? 'Başardın! Gerçek oyuna hazırsın.'
      : practiceNotice && Date.now() < practiceNotice.until ? practiceNotice.message : guide?.text ?? 'Birazdan birlikte deneyeceğiz.'
    if (!firstStep && guide) firstStep = guide.text
    if (guide && guide.text !== firstStep) leftFirstStep = true
    goalText.hidden = !practice || practice.done || leftFirstStep
    setText(text, instruction)
    panel.dataset.step = practice?.done ? 'complete' : `${guide?.selector ?? 'loading'}:${guide?.wait ? 'wait' : 'act'}`
    panel.dataset.waiting = String(!!guide?.wait)
    const target = !practice?.done && guide ? stage.querySelector<HTMLElement>(guide.selector) : null
    if (focused !== target) {
      clearFocus()
      if (target) {
        focused = target; describedBy = target.getAttribute('aria-describedby')
        target.dataset.coachTarget = 'true'
        target.setAttribute('aria-describedby', `${describedBy ?? ''} ${text.id}`.trim())
      }
    }
    const scene = app.getBoundingClientRect(), bounds = target?.getBoundingClientRect()
    pointer.hidden = !bounds?.width || !!guide?.wait
    if (bounds?.width) {
      const top = bounds.top + bounds.height / 2 - scene.top
      pointer.style.left = `${bounds.left + bounds.width / 2 - scene.left}px`
      pointer.style.top = `${top + 8}px`
      panel.classList.toggle('coach-above', top > scene.height * .63)
    }
  }
  stage.addEventListener('pointerdown', event => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button.world-target') : null
    if (target) lastTarget = target
    interaction = Date.now()
  })
  app.addEventListener('keydown', () => { interaction = Date.now() })
  stage.addEventListener('game-feedback', event => {
    if (!(event instanceof CustomEvent)) return
    const detail = event.detail as { message: string; target?: HTMLElement; rival?: string }
    if (!practice) feedback(detail.message, detail.target, detail.rival)
  })
  setInterval(paint, 100)
  if (!localStorage.getItem(key)) start()
  return {
    get active() { return !!practice },
    get self() { return practice ? 'Sen' : self },
    act(action: Record<string, unknown>) {
      interaction = Date.now()
      if (practice) {
        const accepted = practice.act(action, Date.now())
        if (accepted) practiceNotice = undefined
        else feedback('Önce parlayan nesneyi deneyelim.')
        paint()
        return true
      }
      const before = latest?.players.find(p => p.name === self)
      if (before) pending = { action, before: structuredClone(before), target: lastTarget ?? (document.activeElement instanceof HTMLElement ? document.activeElement : undefined) }
      return false
    },
    refused(message: string) { feedback(message, pending?.target); pending = undefined },
    observe(state: SeasonalState, name: string | null) {
      if (latest?.phase !== state.phase) {
        pending = undefined
        if (!practice) {
          clearTimeout(toastTimer); toast.hidden = true; feedbackUntil = 0
          app.classList.remove('has-feedback')
        }
      }
      latest = state; self = name
      const p = state.players.find(player => player.name === self)
      if (p && pending) {
        const { action: a, before } = pending
        const accepted = a.kind === 'visit' ? p.home === a.home
          : a.kind === 'greet' ? p.gestures.length > before.gestures.length
            : a.kind === 'complete' ? p.visits.length > before.visits.length
              : a.kind === 'cook' ? p.stoves[Number(a.stove)]?.dish === a.dish
                : a.kind === 'serve' ? p.dishes.length > before.dishes.length
                  : a.kind === 'seat' ? p.guests.length > before.guests.length
                    : a.kind === 'lane' ? p.lane === a.lane : a.kind === 'drop' && p.trunk.length < before.trunk.length
        if (accepted) { const message = success(a, p); if (message) feedback(message, pending.target, undefined, String(a.kind)); pending = undefined }
      }
      if (self && state.phase === 'results') {
        if (!localStorage.getItem(roundKey)) localStorage.setItem(roundKey, 'complete')
        forced = false
      }
      if (!practice) paint()
    },
  }
}
