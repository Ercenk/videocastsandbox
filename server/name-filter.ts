const rudeNames = ['aptal', 'salak', 'orospu', 'siktir', 'yarrak', 'amk', 'fuck', 'shit', 'bitch', 'asshole', 'nigger']

export function normalizeName(value: string) {
  return value.toLowerCase().replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[0134578]/g, digit => ({ '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b' })[digit]!)
    .replace(/[^a-z]+/g, ' ').trim()
}

export function nameParts(value: string) {
  const parts = normalizeName(value).split(' ').filter(Boolean)
  const joined: string[] = []
  let run: string[] = []
  const flush = () => { if (run.length > 1) joined.push(run.join('')); run = [] }
  for (const part of parts) {
    if (part.length <= 2) run.push(part)
    else flush()
  }
  flush()
  return [...parts, ...joined]
}

export function rudeName(value: string) {
  const parts = nameParts(value)
  return rudeNames.some(word => {
    // Preserve the doubled consonant so Niger and Nigeria are not slur matches.
    if (word === 'nigger') return parts.some(part => /n+i+g{2,}e+r+/.test(part) || /^n+i?g{2,}e?r+$/.test(part))
    const plain = normalizeName(word).replace(/(.)\1+/g, '$1')
    // Vowel omission matches whole parts, not fragments of ordinary names such as Ashley.
    const pattern = plain.length > 3 ? plain.replace(/[aeiou]/g, vowel => vowel + '?') : plain
    const omitted = new RegExp(`^${pattern}$`)
    return parts.some(part => {
      const compact = part.replace(/(.)\1+/g, '$1')
      return word === 'amk' ? compact === plain : compact.includes(plain) || omitted.test(compact)
    })
  })
}
