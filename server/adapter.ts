import type { Command } from '../src/protocol.ts'
import { InputError, parseComment, parseHandle } from './input.ts'

export { InputError }

export function parseCommand(input: unknown): Command {
  if (!input || typeof input !== 'object') throw new InputError('Expected a party command.')
  const { type, name, text, coins, streakId, final } = input as Record<string, unknown>
  if (type === 'fill' || type === 'reset') return { type }
  if (type !== 'comment' && type !== 'gift') throw new InputError('Unknown party command.')

  const handle = parseHandle(name)
  if (type === 'comment') return { type, name: handle, text: parseComment(text) }
  if (typeof coins !== 'number' || !Number.isInteger(coins) || coins < 1 || coins > 999_999) {
    throw new InputError('Gift total must be 1–999999 whole coins.')
  }
  if (typeof streakId !== 'string' || !streakId.trim() || typeof final !== 'boolean') {
    throw new InputError('Gifts need a streak ID and completion flag.')
  }
  return { type, name: handle, coins, streakId: streakId.trim(), final }
}
