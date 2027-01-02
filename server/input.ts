import { rudeName } from './name-filter.ts'

export class InputError extends Error {
  readonly code?: 'quota-full'
  constructor(message: string, code?: 'quota-full') {
    super(message)
    this.code = code
  }
}

export function parseHandle(name: unknown) {
  const handle = typeof name === 'string' ? name.trim().replace(/^@/, '') : ''
  if (!/^[A-Za-z0-9_.]{1,18}$/.test(handle)) {
    throw new InputError('Use 1–18 letters, numbers, dots or underscores for the name.')
  }
  if (rudeName(handle)) throw new InputError('Please choose another name.')
  return handle
}

export function parseComment(text: unknown) {
  const value = typeof text === 'string' ? text.trim() : ''
  if (!value || [...value].length > 100) throw new InputError('Use a 1–100 character comment.')
  return value
}
