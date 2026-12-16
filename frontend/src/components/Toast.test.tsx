import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Toast from './Toast'

afterEach(() => vi.useRealTimers())

describe('Toast', () => {
  it('mostra texto e ações e some sozinho', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    const undo = vi.fn()
    render(
      <Toast
        message="Louça: feita por você"
        detail="Contou 20 min (a média)"
        actions={[{ label: 'Desfazer', onClick: undo }]}
        onDismiss={onDismiss}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Louça: feita por você')
    expect(screen.getByRole('status')).toHaveTextContent('Contou 20 min (a média)')
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(undo).toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(6000))
    expect(screen.getByRole('status')).toHaveClass('leaving')
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(200))
    expect(onDismiss).toHaveBeenCalled()
  })
})
