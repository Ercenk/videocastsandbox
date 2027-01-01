// The first game owns the legacy /play redirect; home has its own card order.
export const slugs = ['pool', 'bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']

export const playerQuotas: Readonly<Record<string, number>> = Object.freeze({
  pool: 80,
  'bayram-ziyareti': 60,
  'sila-yolu': 60,
  'iftar-sofrasi': 60,
})

export function validatePlayerQuota(quota: number, capacity: number) {
  if (!Number.isSafeInteger(quota) || !Number.isSafeInteger(capacity) || quota < capacity || capacity < 1) {
    throw new Error('Player quota must be a safe integer covering at least one full room.')
  }
  return quota
}

if (!slugs.length) throw new Error('Register at least one game.')
for (const [i, slug] of slugs.entries()) {
  if (!/^[a-z][a-z0-9-]*$/.test(slug) || slug === 'play' || slugs.indexOf(slug) !== i) {
    throw new Error(`Invalid or duplicate game slug: ${slug}`)
  }
}
