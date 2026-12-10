import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const pub = (p: string) => resolve(import.meta.dirname, '../../public', p)

it('manifest hợp lệ', () => {
  const m = JSON.parse(readFileSync(pub('manifest.webmanifest'), 'utf8'))
  expect(m.start_url).toBe('/')
  expect(m.display).toBe('standalone')
  expect(m.theme_color).toBe('#c8102e')
  expect(m.lang).toBe('vi')
  const sizes = m.icons.map((i: { sizes: string }) => i.sizes)
  expect(sizes).toContain('192x192')
  expect(sizes).toContain('512x512')
})

it.each(['icon-192.png', 'icon-512.png', 'apple-touch-icon.png'])('%s là PNG', (name) => {
  expect(existsSync(pub(`icons/${name}`))).toBe(true)
  const head = [...readFileSync(pub(`icons/${name}`)).subarray(0, 8)]
  expect(head).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
})
