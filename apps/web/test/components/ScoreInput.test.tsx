import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { ScoreInput } from '../../src/components/ScoreInput'

function Harness() {
  const [v, setV] = useState<number | null>(null)
  return (
    <>
      <ScoreInput aria-label="Điểm" value={v} onChange={setV} step={0.25} min={0} max={10} />
      <output data-testid="out">{String(v)}</output>
    </>
  )
}

it.each([
  ['7,5'],
  ['0.5'],
  ['0,25']
])('gõ %s', async (typed) => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.type(screen.getByLabelText('Điểm'), typed)
  expect(screen.getByTestId('out').textContent).toBe(String(Number(typed.replace(',', '.'))))
})
