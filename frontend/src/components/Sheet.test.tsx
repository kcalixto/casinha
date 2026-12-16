import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import Sheet from './Sheet'

describe('Sheet', () => {
  it('é um diálogo rotulado que fecha com Esc e no fundo', async () => {
    const onClose = vi.fn()
    render(
      <Sheet label="Ações para Louça" onClose={onClose}>
        <button type="button">Dentro</button>
      </Sheet>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Ações para Louça' })
    expect(dialog).toContainElement(screen.getByRole('button', { name: 'Dentro' }))
    await userEvent.click(screen.getByRole('button', { name: 'Dentro' }))
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByTestId('sheet-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('leva o foco para dentro', () => {
    render(
      <Sheet label="x" onClose={() => {}}>
        <button type="button">Primeiro</button>
      </Sheet>,
    )
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
  })
})
