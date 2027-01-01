import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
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

  // fechar uma folha leva 200 ms, e nesse tempo dá para tocar em outra coisa
  describe('enquanto desce', () => {
    const sheet = (name: string, closing = false) => (
      <Sheet key={name} label={name} closing={closing} onClose={() => {}}>
        <button type="button">{`botão ${name}`}</button>
      </Sheet>
    )
    const page = (...sheets: ReactNode[]) => (
      <>
        <button type="button">chip</button>
        {sheets}
      </>
    )
    function setup() {
      const view = render(page(), { reactStrictMode: true }) // como no main.tsx
      screen.getByText('chip').focus()
      view.rerender(page(sheet('A')))
      expect(screen.getByText('botão A')).toHaveFocus()
      return view
    }

    it('se outra abriu, o foco fica nela', () => {
      const view = setup()
      view.rerender(page(sheet('A', true), sheet('B')))
      expect(screen.getByText('botão B')).toHaveFocus()
      view.rerender(page(sheet('B')))
      expect(screen.getByText('botão B')).toHaveFocus()
    })

    it('se ela mesma reabriu, o foco volta para dentro, e ao sair, para quem a abriu', () => {
      const view = setup()
      view.rerender(page(sheet('A', true)))
      screen.getByText('chip').focus()
      view.rerender(page(sheet('A')))
      expect(screen.getByText('botão A')).toHaveFocus()
      view.rerender(page())
      expect(screen.getByText('chip')).toHaveFocus()
    })
  })
})
