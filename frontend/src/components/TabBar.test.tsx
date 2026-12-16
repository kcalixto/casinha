import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import TabBar from './TabBar'

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <TabBar />
    </MemoryRouter>,
  )
}

describe('TabBar', () => {
  it('tem as quatro abas com links', () => {
    renderAt('/')
    const nav = screen.getByRole('navigation', { name: 'Principal' })
    expect(nav).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Hoje' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Tarefas' })).toHaveAttribute('href', '/tarefas')
    expect(screen.getByRole('link', { name: 'Horas' })).toHaveAttribute('href', '/horas')
    expect(screen.getByRole('link', { name: 'Ajustes' })).toHaveAttribute('href', '/ajustes')
  })

  it.each([
    ['/', 'Hoje'],
    ['/tarefas', 'Tarefas'],
    ['/horas', 'Horas'],
    ['/ajustes', 'Ajustes'],
    ['/ajustes/historico', 'Ajustes'],
  ])('em %s marca %s como atual', (path, name) => {
    renderAt(path)
    expect(screen.getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    const others = screen.getAllByRole('link').filter((l) => l.textContent !== name)
    for (const l of others) expect(l).not.toHaveAttribute('aria-current')
  })
})
