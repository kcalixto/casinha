import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import FeitaSheet from './FeitaSheet'

function setup(average = 30) {
  const onSave = vi.fn()
  const onKeep = vi.fn()
  render(<FeitaSheet title="Aspirar a sala" average={average} onSave={onSave} onKeep={onKeep} />)
  return { onSave, onKeep }
}

const value = () => screen.getByTestId('feita-minutes').textContent

describe('FeitaSheet', () => {
  it('começa na média e anda de 5 em 5', async () => {
    const { onSave } = setup()
    expect(screen.getByRole('dialog', { name: 'Quanto tempo levou?' })).toBeInTheDocument()
    expect(screen.getByText('Aspirar a sala · média de 30 min')).toBeInTheDocument()
    expect(value()).toBe('30')
    await userEvent.click(screen.getByRole('button', { name: 'Mais 5 minutos' }))
    expect(value()).toBe('35')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar 35 min' }))
    expect(onSave).toHaveBeenCalledWith(35)
  })

  it('respeita 5 e 240', async () => {
    setup(5)
    await userEvent.click(screen.getByRole('button', { name: 'Menos 5 minutos' }))
    expect(value()).toBe('5')
    expect(screen.getByRole('button', { name: 'Menos 5 minutos' })).toBeDisabled()
  })

  it('máximo 240', async () => {
    setup(240)
    expect(screen.getByRole('button', { name: 'Mais 5 minutos' })).toBeDisabled()
  })

  it('chips escolhem o valor e marcam o atual', async () => {
    const { onSave } = setup(20)
    expect(screen.getByRole('button', { name: '20 min' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: '45 min' }))
    expect(screen.getByRole('button', { name: '45 min' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar 45 min' }))
    expect(onSave).toHaveBeenCalledWith(45)
  })

  it('sem média, parte do tempo que contou', () => {
    render(<FeitaSheet title="Louça" initial={35} onSave={() => {}} onKeep={() => {}} />)
    expect(screen.getByText('Louça · contou 35 min')).toBeInTheDocument()
    expect(screen.getByText('Se não mudar nada, fica como está.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manter como está' })).toBeInTheDocument()
    expect(value()).toBe('35')
  })

  it('manter a média não salva', async () => {
    const { onSave, onKeep } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Manter a média' }))
    expect(onKeep).toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })
})
