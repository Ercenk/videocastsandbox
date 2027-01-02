import { closeSync, fsyncSync, lstatSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { compareListed, listedGames, recordBoards, recordPeriods, type ListedGame, type ListedResult, type RecordsPort } from '../src/seasonal-records.ts'

const byteLimit = 1_048_576
const entryLimit = 5000
const lastCalendarInstant = Date.parse('9999-12-31T20:59:59.999Z')
function sameResult(a: ListedResult, b: ListedResult) {
  return a.game === b.game && a.name === b.name && a.score === b.score && a.sweets === b.sweets
    && a.elapsed === b.elapsed && a.boosted === b.boosted && a.finished === b.finished
}
function valid(value: unknown): value is ListedResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  if (Object.keys(row).some(key => !['game', 'name', 'score', 'sweets', 'elapsed', 'boosted', 'finished'].includes(key))) return false
  if (!listedGames.some(game => row.game === game) || typeof row.name !== 'string' || typeof row.boosted !== 'boolean'
    || typeof row.score !== 'number' || !Number.isSafeInteger(row.score * 2) || row.score < 0 || row.score > 10_000
    || typeof row.finished !== 'number' || !Number.isSafeInteger(row.finished) || row.finished < 0 || row.finished > lastCalendarInstant
    || row.elapsed !== null && (typeof row.elapsed !== 'number' || !Number.isSafeInteger(row.elapsed) || row.elapsed < 0 || row.elapsed > 240_000)) return false
  if (row.game === 'bayram-ziyareti') {
    if (!Number.isSafeInteger(row.sweets) || typeof row.sweets !== 'number' || row.sweets < 0 || row.sweets > 200 || row.score > 16) return false
  } else if ('sweets' in row) return false
  return row.name === row.name.trim() && row.name === row.name.normalize('NFC')
    && /^[\p{L}\p{N}_. ]{1,18}$/u.test(row.name)
}
export function initializeRecords(path: string) {
  let fd: number
  try { fd = openSync(path, 'wx', 0o600) }
  catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST' && !lstatSync(path).isDirectory()) return 'existing'
    throw error
  }
  try { writeFileSync(fd, JSON.stringify({ version: 1, entries: [] })); fsyncSync(fd) }
  finally { closeSync(fd) }
  return 'created'
}
export class RecordStore implements RecordsPort {
  private path: string | undefined
  private entries: ListedResult[] = []
  private receipts = new WeakMap<object, ListedResult[]>()
  private owners = new WeakMap<ListedResult, object>()
  private stamp = ''
  private available = false
  private warned = false
  private failedStamp = ''
  private limit: number
  private timer: ReturnType<typeof setTimeout> | undefined
  constructor(path?: string, limit = entryLimit) {
    this.path = path ? resolve(path) : undefined
    this.limit = Math.min(entryLimit, limit)
    this.load()
    this.expire(Date.now())
    this.schedule()
  }
  private schedule() {
    this.timer = setTimeout(() => {
      this.failedStamp = ''
      this.view('bayram-ziyareti', Date.now())
      this.schedule()
    }, recordPeriods(Date.now()).weekEnds - Date.now() + 1)
    this.timer.unref()
  }
  stop() { clearTimeout(this.timer) }
  private replaceEntries(entries: ListedResult[]) {
    // Reconcile private proof after reloads, replacements, expiry and operator removal.
    const present = new Set(entries)
    for (const previous of this.entries) {
      const owner = this.owners.get(previous)
      if (!owner) continue
      const current = present.has(previous) ? previous : entries.find(entry => sameResult(entry, previous))
      const receipts = this.receipts.get(owner) ?? []
      const index = receipts.indexOf(previous)
      if (index >= 0) {
        if (current) { receipts[index] = current; this.owners.set(current, owner) }
        else receipts.splice(index, 1)
      }
      if (!receipts.length) this.receipts.delete(owner)
    }
    this.entries = entries
  }
  private expire(now: number) {
    if (!this.available) return
    const week = recordPeriods(now).week
    const kept = this.entries.filter(entry => recordPeriods(entry.finished).week >= week)
    if (kept.length !== this.entries.length) this.save(kept)
  }
  private fail() {
    this.available = false
    if (this.path) {
      try { const stat = statSync(this.path); this.failedStamp = `${stat.mtimeMs}:${stat.size}` }
      catch { this.failedStamp = 'missing' }
    }
    if (!this.warned) { console.error('Top lists unavailable: missing, invalid, full or unwritable records store. Games remain available.'); this.warned = true }
    return false
  }
  private load() {
    if (!this.path) return this.fail()
    try {
      const stat = statSync(this.path)
      if (stat.size > byteLimit) return this.fail()
      const stamp = `${stat.mtimeMs}:${stat.size}`
      if (!this.available && stamp === this.failedStamp) return false
      if (this.available && stamp === this.stamp) return true
      const parsed: unknown = JSON.parse(readFileSync(this.path, 'utf8'))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return this.fail()
      const data = parsed as Record<string, unknown>
      if (Object.keys(data).some(key => !['version', 'entries'].includes(key)) || data.version !== 1
        || !Array.isArray(data.entries) || data.entries.length > this.limit || !data.entries.every(valid)) return this.fail()
      this.replaceEntries(data.entries)
      this.stamp = stamp; this.available = true; this.warned = false; this.failedStamp = ''
      return true
    } catch { return this.fail() }
  }
  private save(entries: ListedResult[]) {
    if (!this.path || !this.available) return false
    const text = JSON.stringify({ version: 1, entries })
    if (entries.length > this.limit || Buffer.byteLength(text) > byteLimit) return this.fail()
    const temporary = `${this.path}.${randomBytes(8).toString('hex')}.tmp`
    let fd: number | undefined
    try {
      fd = openSync(temporary, 'wx', 0o600)
      writeFileSync(fd, text); fsyncSync(fd); closeSync(fd); fd = undefined
      renameSync(temporary, this.path)
      if (process.platform !== 'win32') {
        const directory = openSync(resolve(this.path, '..'), 'r')
        try { fsyncSync(directory) } finally { closeSync(directory) }
      }
      this.replaceEntries(entries)
      this.stamp = ''; return true
    } catch {
      if (fd !== undefined) closeSync(fd)
      try { unlinkSync(temporary) } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) console.error('Unable to remove the records temporary file.')
      }
      return this.fail()
    }
  }
  record(incoming: readonly ListedResult[], now: number) {
    return this.recordResults(incoming.map(result => ({ result })), now)
  }
  recordOwned(incoming: readonly { owner: object; result: ListedResult }[], now: number) {
    return this.recordResults(incoming, now)
  }
  private recordResults(incoming: readonly { owner?: object; result: ListedResult }[], now: number) {
    if (!this.load()) return false
    const week = recordPeriods(now).week
    if (incoming.some(({ result }) => !valid(result) || result.finished > now || recordPeriods(result.finished).week !== week)) return this.fail()
    const entries = this.entries.filter(entry => recordPeriods(entry.finished).week === week)
    const written = new Map<ListedResult, object>()
    for (const { result: row, owner } of incoming) {
      const day = recordPeriods(row.finished).day
      const i = entries.findIndex(entry => entry.game === row.game && entry.boosted === row.boosted
        && entry.name.toLocaleLowerCase('tr') === row.name.toLocaleLowerCase('tr') && recordPeriods(entry.finished).day === day)
      if (i < 0 || compareListed(row, entries[i]) < 0) {
        const entry = { ...row }
        if (i < 0) entries.push(entry)
        else { written.delete(entries[i]); entries[i] = entry }
        if (owner) written.set(entry, owner)
      }
    }
    if (!this.save(entries)) return false
    for (const [entry, owner] of written) {
      const receipts = this.receipts.get(owner) ?? []
      receipts.push(entry)
      this.receipts.set(owner, receipts)
      this.owners.set(entry, owner)
    }
    return true
  }
  withdrawOwned(owner: object, game: ListedGame, name: string, now = Date.now()) {
    if (!this.load()) return { available: false, removed: 0, unmatched: false }
    this.expire(now)
    if (!this.available) return { available: false, removed: 0, unmatched: false }
    const receipts = this.receipts.get(owner) ?? []
    const kept = this.entries.filter(entry => entry.game !== game || !receipts.some(receipt => sameResult(entry, receipt)))
    const removed = this.entries.length - kept.length
    const unmatched = kept.some(entry => entry.game === game && entry.name.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))
    if (removed && !this.save(kept)) return { available: false, removed: 0, unmatched }
    return { available: true, removed, unmatched }
  }
  view(game: ListedGame, now: number, names: readonly string[] = []) {
    this.load()
    this.expire(now)
    const boards = recordBoards(this.available ? this.entries : [], game, now, names)
    return { ...boards, available: this.available,
      ...(!this.available ? { message: 'Günlük ve haftalık liste şu anda kullanılamıyor. Oyuna devam edebilirsin.' } : {}) }
  }
  remove(game: ListedGame, name: string) {
    if (!this.load()) return false
    return this.save(this.entries.filter(entry => entry.game !== game || entry.name.toLocaleLowerCase('tr') !== name.toLocaleLowerCase('tr')))
  }
}
if (import.meta.main) {
  const [operation, path, game, name] = process.argv.slice(2)
  if (operation === 'init' && path) {
    try {
      const result = initializeRecords(path)
      console.log(result === 'created' ? 'Records store created.'
        : 'Existing records file unchanged; health not checked. Invalid data, if present, has not been repaired.')
    } catch {
      console.error('Records initialization failed. No existing file was overwritten; no healthy store can be confirmed.')
      process.exitCode = 1
    }
  }
  else if (operation === 'remove' && path && listedGames.includes(game as ListedGame) && name) {
    if (!new RecordStore(path).remove(game as ListedGame, name)) process.exitCode = 1
  } else throw new Error('Usage: records.ts init FILE | records.ts remove FILE GAME NAME')
}
