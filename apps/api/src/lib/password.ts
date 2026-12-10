import { randomInt } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'

// Algorithm.Argon2id = 2 (const enum nên dùng số trực tiếp); argon2id là mặc định của @node-rs/argon2.
export function hashPassword(plain: string): Promise<string> {
  return hash(plain)
}

export async function verifyPassword(hashed: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashed, plain)
  } catch {
    return false
  }
}

export const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'

export function generateTemporaryPassword(length = 10): string {
  let out = ''
  for (let i = 0; i < length; i++)
    out += TEMP_PASSWORD_ALPHABET[randomInt(TEMP_PASSWORD_ALPHABET.length)]
  return out
}
