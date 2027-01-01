import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import DayBar from './DayBar'
import { panelOf, type Occ } from '../lib/today'
import { UsersProvider } from '../lib/users'
import { occ, todayOccs, userA, userB, users } from '../test-utils'

/** Ana logada, com o painel de `owner` aberto; `update` é o que uma recarga trouxe */
function renderBar(list: Occ[], owner = userA) {
  const ui = (occs: Occ[]) => (
    <UsersProvider me={userA} initialUsers={users}>
      <DayBar owner={owner} panel={panelOf(occs, owner.id)} />
    </UsersProvider>
  )
  const { container, rerender } = render(ui(list))
  return {
    update: (occs: Occ[]) => rerender(ui(occs)),
    /** quanto a barra está cheia, de 0 a 1 */
    filled: () => container.querySelector<HTMLElement>('.day-bar')!.style.getPropertyValue('--p'),
    house: () => container.querySelector('.day-house'),
  }
}

const done = (o: Occ): Occ => ({ ...o, status: 'done', done_by: 'user-a', duration: o.duration ?? o.expected_duration })

describe('DayBar', () => {
  it('mostra quanto do dia já foi feito', () => {
    const { filled } = renderBar(todayOccs)
    expect(screen.getByText('Seu dia')).toBeInTheDocument()
    expect(screen.getByText('10 min de 50 min')).toBeInTheDocument()
    expect(filled()).toBe('0.2')
  })

  it('no painel da outra pessoa, o dia é dela', () => {
    const { filled } = renderBar(todayOccs, userB)
    expect(screen.getByText('Dia de Bruno')).toBeInTheDocument()
    expect(screen.getByText('30 min de 1h15')).toBeInTheDocument()
    expect(filled()).toBe('0.4')
  })

  it('para o leitor de tela, uma barra de progresso com o nome e os minutos', () => {
    renderBar(todayOccs)
    const bar = screen.getByRole('progressbar', { name: 'Seu dia' })
    expect(bar).toHaveAttribute('aria-valuenow', '20')
    expect(bar).toHaveAttribute('aria-valuemin', '0')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
    expect(bar).toHaveAttribute('aria-valuetext', '10 min de 50 min')
  })

  it('com tudo feito, o dia está completo', () => {
    const list = todayOccs.map(done)
    const { filled } = renderBar(list)
    expect(screen.getByText('Seu dia completo!')).toBeInTheDocument()
    expect(screen.getByText('50 min')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Seu dia completo!' })).toHaveAttribute('aria-valuetext', '50 min')
    expect(filled()).toBe('1')
  })

  it('o dia completo da outra pessoa', () => {
    renderBar(todayOccs.map(done), userB)
    expect(screen.getByText('Dia de Bruno completo!')).toBeInTheDocument()
    expect(screen.getByText('1h15')).toBeInTheDocument()
  })

  it('sem nada feito nem em aberto, não tem barra', () => {
    renderBar([])
    expect(screen.getByText('Seu dia: nada pendente')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('o que fiz para a outra pessoa não conta no meu dia', () => {
    renderBar([occ({ assignee: 'user-b', status: 'done', done_by: 'user-a', duration: 30 })])
    expect(screen.getByText('Seu dia: nada pendente')).toBeInTheDocument()
  })

  it('a casinha pula quando a barra avança, e não quando ela volta', () => {
    const { update, house } = renderBar(todayOccs)
    expect(house()).not.toHaveClass('hop')
    const before = house()
    update(todayOccs.map((o) => (o.title === 'Louça' ? done(o) : o)))
    expect(screen.getByText('30 min de 50 min')).toBeInTheDocument()
    expect(house()).toHaveClass('hop')
    expect(house()).not.toBe(before) // elemento novo: a animação recomeça
    const jumped = house()
    update(todayOccs)
    expect(house()).toBe(jumped)
  })
})
