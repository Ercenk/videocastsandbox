import { createHash, randomBytes } from 'node:crypto'
import { WebSocket } from 'ws'

interface Connection {
  client: WebSocket
  handle(): string | null
  status(): string | null
  remove(): void
}
interface Person {
  target: string
  id: string
  email: string
  game: string
  connections: Set<Connection>
}

export class GameHost {
  private emails: Set<string>
  private people = new Map<string, Person>()
  private cleanup: ReturnType<typeof setInterval>

  constructor(setting: string | undefined) {
    this.emails = new Set((setting ?? '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean))
    this.cleanup = setInterval(() => this.prune(), 30_000)
    this.cleanup.unref()
  }

  get enabled() { return this.emails.size > 0 }
  allows(email: string) { return this.emails.has(email.trim().toLowerCase()) }

  track(game: string, id: string, email: string, connection: Connection) {
    if (!this.enabled) return
    const key = `${game}:${id}`
    const person = this.people.get(key) ?? { target: randomBytes(16).toString('hex'), id, email, game, connections: new Set<Connection>() }
    person.email = email
    // A closed tab's getter is retained only while its participant still holds a place.
    for (const previous of person.connections) {
      if (previous.client.readyState === WebSocket.CLOSED && (!previous.handle() || connection.handle())) person.connections.delete(previous)
    }
    person.connections.add(connection)
    this.people.set(key, person)
    connection.client.once('close', () => this.prune())
  }

  private prune() {
    for (const [key, person] of this.people) {
      for (const connection of person.connections) {
        if (connection.client.readyState === WebSocket.CLOSED && !connection.handle()) person.connections.delete(connection)
      }
      if (!person.connections.size) this.people.delete(key)
    }
  }

  data() {
    this.prune()
    return { people: [...this.people.values()].flatMap(person => {
      const connections = [...person.connections]
      const joined = connections.find(connection => connection.handle())
      if (!joined) return []
      const active = connections.filter(connection => connection.client.readyState === WebSocket.OPEN && connection.handle())
      const current = active.find(connection => connection.status() === 'playing')
        ?? active.find(connection => connection.status() === 'break') ?? active[0] ?? joined
      return [{ target: person.target, handle: current.handle(), email: person.email, game: person.game,
        status: current.status() ?? 'disconnected', removable: !this.allows(person.email) }]
    }) }
  }

  remove(target: string, requester: string) {
    const entry = [...this.people].find(([, person]) => person.target === target)
    if (!entry) return true
    const [key, person] = entry
    if (person.id === requester || this.allows(person.email)) return false
    for (const connection of person.connections) connection.client.close(4001, 'Removed by host')
    person.connections.values().next().value?.remove()
    this.people.delete(key)
    return true
  }

  stop() { clearInterval(this.cleanup); this.people.clear() }
}

const script = `
const list = document.querySelector('#people'), status = document.querySelector('#status');
const labels = { playing: 'Oynuyor', watching: 'İzliyor', break: 'Ara veriyor', disconnected: 'Bağlantısı kesildi' };
const games = { pool: 'Pool', 'bayram-ziyareti': 'Bayram Ziyareti', 'iftar-sofrasi': 'İftar Sofrası', 'sila-yolu': 'Sıla Yolu' };
let pending = false;
async function refresh() {
  if (pending) return;
  try {
    const response = await fetch('/host/data', { cache: 'no-store' });
    if (!response.ok) { list.replaceChildren(); throw new Error(); }
    const data = await response.json();
    list.replaceChildren();
    for (const person of data.people) {
      const card = document.createElement('article'), name = document.createElement('h2'), email = document.createElement('p'), detail = document.createElement('p');
      name.textContent = person.handle; email.textContent = person.email; detail.textContent = (games[person.game] || person.game) + ' · ' + (labels[person.status] || person.status);
      card.append(name, email, detail);
      if (person.removable) {
        const remove = document.createElement('button'); remove.textContent = 'Çıkar';
        remove.onclick = async () => {
          if (pending || !confirm(person.handle + ' bu oyundan çıkarılsın mı? Bu oyundaki tüm sekmeleri kapanır.')) return;
          pending = true; list.querySelectorAll('button').forEach(button => button.disabled = true); status.textContent = 'Çıkarılıyor…';
          try {
            const result = await fetch('/host/remove?target=' + encodeURIComponent(person.target), { method: 'POST' });
            if (!result.ok) throw new Error();
            status.textContent = 'Oyuncu çıkarıldı.';
          } catch { status.textContent = 'İşlem doğrulanamadı. Yenileyip kontrol edin.'; }
          finally { pending = false; await refresh(); }
        };
        card.append(remove);
      }
      list.append(card);
    }
    if (!data.people.length) list.textContent = 'Henüz katılan oyuncu yok.';
  } catch { list.replaceChildren(); status.textContent = 'Sayfa kullanılamıyor. Girişinizi kontrol edin.'; }
}
document.querySelector('#refresh').onclick = refresh;
refresh(); setInterval(refresh, 5000);
`

export const hostCsp = `default-src 'none'; script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`
export const hostPage = Buffer.from(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Oyun ev sahibi</title>
<style>body{font:17px system-ui,sans-serif;background:#f5f3ee;color:#232b2b;margin:0}main{max-width:640px;margin:auto;padding:24px 16px}h1{font-size:28px}h2{font-size:21px;margin:0;overflow-wrap:anywhere}article{background:white;border:1px solid #dadbd6;border-radius:12px;padding:18px;margin:14px 0}p{overflow-wrap:anywhere}button{font:inherit;min-height:48px;padding:10px 20px;border:1px solid #234d4c;border-radius:8px;background:white;color:#234d4c;cursor:pointer}button:disabled{opacity:.5;cursor:wait}article button{color:#943729;border-color:#943729}#status{min-height:24px}</style></head>
<body><main><h1>Oyun ev sahibi</h1><p>Katılan oyuncuları ve giriş e-postalarını yalnızca bu özel sayfada görürsünüz. Çıkarma yalnızca seçilen oyundaki yeri boşaltır; rekorları silmez.</p><button id="refresh" type="button">Yenile</button><p id="status" role="status"></p><section id="people" aria-label="Oyuncular"></section></main><script>${script}</script></body></html>`)
