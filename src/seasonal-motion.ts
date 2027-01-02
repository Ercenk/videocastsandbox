export type CharacterAction = 'idle' | 'walk' | 'run' | 'wave' | 'clap' | 'hug' | 'sit' | 'carry'

export function groundedStep(distance: number, stride: number) {
  if (!Number.isFinite(distance) || !Number.isFinite(stride) || stride <= 0) {
    throw new RangeError('Karakter adımı için geçerli bir mesafe ve adım uzunluğu gerekir.')
  }
  const phase = ((distance % stride) + stride) % stride / stride
  // During stance, character travel and local foot movement cancel exactly.
  if (phase < .5) return { z: stride / 4 - phase * stride, y: 0 }
  const swing = (phase - .5) * 2
  return { z: -stride / 4 + stride / 4 * (1 - Math.cos(swing * Math.PI)), y: Math.sin(swing * Math.PI) * .1 }
}

export function legAngles(z: number, y: number, hip: number) {
  const drop = hip - y, reach = Math.hypot(z, drop), length = .35
  if (![z, y, hip].every(Number.isFinite) || drop <= 0 || reach <= 0 || reach > length * 2) {
    throw new RangeError('Karakter ayağı bacağın erişebileceği yerde olmalıdır.')
  }
  const knee = Math.PI - Math.acos(Math.max(-1, Math.min(1, (2 * length ** 2 - reach ** 2) / (2 * length ** 2))))
  const upper = -Math.atan2(z, drop) - Math.acos(Math.min(1, reach / (2 * length)))
  return { upper, knee, ankle: -upper - knee }
}

export function qualityForFrame(current: 0 | 1 | 2, milliseconds: number, fastFrames: number): 0 | 1 | 2 {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0 || !Number.isSafeInteger(fastFrames) || fastFrames < 0) {
    throw new RangeError('Görüntü kalitesi için geçerli kare ölçümleri gerekir.')
  }
  if (milliseconds > 28) return 2
  if (milliseconds > 20) return current === 2 ? 2 : 1
  if (milliseconds < 18 && fastFrames > 240) return current === 2 ? 1 : 0
  return current
}
