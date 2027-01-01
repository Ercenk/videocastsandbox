// The first game also owns the legacy / and /play redirects.
export const slugs = ['pool', 'bayram-ziyareti', 'sila-yolu', 'iftar-sofrasi']

if (!slugs.length) throw new Error('Register at least one game.')
for (const [i, slug] of slugs.entries()) {
  if (!/^[a-z][a-z0-9-]*$/.test(slug) || slug === 'play' || slugs.indexOf(slug) !== i) {
    throw new Error(`Invalid or duplicate game slug: ${slug}`)
  }
}
