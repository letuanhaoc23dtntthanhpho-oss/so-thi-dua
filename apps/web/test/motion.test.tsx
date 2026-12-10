import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AnimatedNumber } from '../src/components/motion'
import { loadGsap } from '../src/lib/motion'

describe('motion', () => {
  it('loadGsap trả null trong môi trường test', async () => {
    expect(await loadGsap()).toBeNull()
  })

  it('AnimatedNumber hiện giá trị cuối ngay khi không có GSAP', () => {
    const { rerender } = render(<AnimatedNumber value={1.5} />)
    expect(screen.getByText('1,50')).toBeInTheDocument()
    rerender(<AnimatedNumber value={8.25} flash />)
    expect(screen.getByText('8,25')).toBeInTheDocument()
  })
})
