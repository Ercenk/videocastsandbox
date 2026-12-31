let context: AudioContext | undefined

export async function toggleSound() {
  if (!context) {
    context = new AudioContext()
    startLoop(context)
    await context.resume()
  } else if (context.state === 'running') {
    await context.suspend()
  } else {
    await context.resume()
  }
  return context.state === 'running'
}

function tone(ctx: AudioContext, at: number, hz: number, duration: number, volume: number, end = hz) {
  const oscillator = ctx.createOscillator()
  const gain = ctx.createGain()
  oscillator.frequency.setValueAtTime(hz, at)
  oscillator.frequency.exponentialRampToValueAtTime(end, at + duration)
  gain.gain.setValueAtTime(0, at)
  gain.gain.linearRampToValueAtTime(volume, at + .008)
  gain.gain.exponentialRampToValueAtTime(.0001, at + duration)
  oscillator.connect(gain).connect(ctx.destination)
  oscillator.start(at)
  oscillator.stop(at + duration)
}

function startLoop(ctx: AudioContext) {
  let step = 0, next = ctx.currentTime
  setInterval(() => {
    if (ctx.state !== 'running') return
    next = Math.max(next, ctx.currentTime)
    while (next < ctx.currentTime + .18) {
      const bass = [110, 87.31, 130.81, 98][Math.floor(step / 16)]
      if (step % 4 === 0) tone(ctx, next, 144, .23, .32, 38)
      if (step % 4 === 2) tone(ctx, next, bass, .32, .14)
      if ([0, 3, 6, 10, 12, 15].includes(step % 16)) {
        tone(ctx, next, bass * [4, 6, 8, 9, 6][step % 5], .33, .046)
      }
      step = (step + 1) % 64
      next += .125
    }
  }, 80)
}

export function popSound() {
  if (context?.state !== 'running') return
  const now = context.currentTime
  tone(context, now, 960, .17, .44, 60)
  for (let i = 0; i < 12; i++) tone(context, now + i * .044, 1300 + Math.random() * 1700, .08, .035)
}
