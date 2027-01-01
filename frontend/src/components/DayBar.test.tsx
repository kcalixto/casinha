import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DayBar from './DayBar'
import { CategoriesProvider } from '../lib/categories-provider'
import { panelOf, type Occ } from '../lib/today'
import { UsersProvider } from '../lib/users'
import { categories, occ, todayOccs, userA, userB, users } from '../test-utils'

/** Ana logada, com o painel de `owner` aberto; `update` é o que uma recarga trouxe, e se foi depois de uma Feita */
function renderBar(list: Occ[], owner = userA) {
  const ui = (occs: Occ[], feita = false) => (
    <UsersProvider me={userA} initialUsers={users}>
      <CategoriesProvider initialCategories={categories}>
        <DayBar owner={owner} panel={panelOf(occs, owner.id)} feita={feita} />
      </CategoriesProvider>
    </UsersProvider>
  )
  const { container, rerender } = render(ui(list))
  return {
    update: (occs: Occ[], feita?: boolean) => rerender(ui(occs, feita)),
    fill: () => container.querySelector('.day-bar-fill'),
    /** quanto a barra está cheia, de 0 a 1 */
    filled: () => container.querySelector<HTMLElement>('.day-bar')!.style.getPropertyValue('--p'),
    house: () => container.querySelector('.day-house'),
  }
}

const done = (o: Occ): Occ => ({ ...o, status: 'done', done_by: 'user-a', duration: o.duration ?? o.expected_duration })

describe('DayBar', () => {
  it('mostra quanto do dia já foi feito', () => {
    const { filled, fill } = renderBar(todayOccs)
    expect(screen.getByText('Seu dia')).toBeInTheDocument()
    expect(screen.getByText('10 min de 50 min')).toBeInTheDocument()
    expect(filled()).toBe('0.2')
    expect(fill()).toHaveStyle({ background: userA.color })
  })

  it('no painel da outra pessoa, o dia é dela', () => {
    const { filled, fill } = renderBar(todayOccs, userB)
    expect(screen.getByText('Dia de Bruno')).toBeInTheDocument()
    expect(screen.getByText('30 min de 1h15')).toBeInTheDocument()
    expect(filled()).toBe('0.4')
    expect(fill()).toHaveStyle({ background: userB.color })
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

  describe('efeito do dia completo', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())

    const festa = () => document.querySelector<HTMLElement>('.festa')
    /** falta só a Louça */
    const almost = todayOccs.map((o) => (o.title === 'Louça' ? o : done(o)))
    const full = todayOccs.map(done)

    it('acontece quando uma Feita fecha o dia, e some sozinho em até 4 s', () => {
      const { update } = renderBar(almost)
      update(full, true)
      expect(screen.getByText('Seu dia completo!')).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(3700)) // a última parte ainda se mexe (CSS)
      expect(festa()).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(300))
      expect(festa()).not.toBeInTheDocument()
      expect(screen.getByText('Seu dia completo!')).toBeInTheDocument()
    })

    it('uma Feita que não fecha o dia não tem efeito', () => {
      const { update } = renderBar(todayOccs)
      update(almost, true)
      expect(festa()).not.toBeInTheDocument()
    })

    it('fechar o dia de outro jeito (pular, passar, excluir) só enche a barra', () => {
      const { update } = renderBar(almost)
      update(full.filter((o) => o.title !== 'Louça'))
      expect(screen.getByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })

    it('abrir com o dia já completo não repete, nem recarregar', () => {
      const { update } = renderBar(full)
      expect(festa()).not.toBeInTheDocument()
      update(full)
      expect(festa()).not.toBeInTheDocument()
    })

    it('a Feita comemora mesmo se outra recarga trouxe antes o dia completo, e uma vez só', () => {
      const { update } = renderBar(almost)
      update(full)
      expect(festa()).not.toBeInTheDocument()
      update(full, true)
      expect(festa()).toBeInTheDocument()
      update(full) // recarregar durante o efeito não o corta
      expect(festa()).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(4000))
      update([...full])
      expect(festa()).not.toBeInTheDocument()
    })

    it('desfazer tira o efeito da tela, e concluir de novo o traz de volta', () => {
      const { update } = renderBar(almost)
      update(full, true)
      update(almost)
      expect(festa()).not.toBeInTheDocument()
      update(full, true)
      expect(festa()).toBeInTheDocument()
    })

    it('sai de onde a barra está na tela', () => {
      const rect = { left: 20, right: 370, bottom: 250, width: 350 } as DOMRect
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(rect)
      const { update } = renderBar(almost)
      update(full, true)
      expect(festa()!.style.getPropertyValue('--path')).toMatch(/^path\("M 352 232 /)
      expect(festa()!.style.getPropertyValue('--to-x')).toBe('195px')
    })

    it('o que a pessoa fez no dia faz parte dele, por categoria', () => {
      const list = [occ({ category_id: 'c1' }), occ({ task_id: 't3', status: 'done', done_by: 'user-b', duration: 10, category_id: 'c2' })]
      const { update } = renderBar(list)
      update(list.map(done), true)
      expect(festa()!.querySelector('.lucide-chef-hat')).toBeInTheDocument()
      expect(festa()!.querySelector('.lucide-washing-machine')).toBeInTheDocument()
    })

    it('o leitor de tela não o vê', () => {
      const { update } = renderBar(almost)
      update(full, true)
      expect(festa()).toHaveAttribute('aria-hidden', 'true')
    })

    it('com menos movimento no sistema, só a barra cheia e o texto', () => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)', addEventListener() {}, removeEventListener() {} }))
      const { update } = renderBar(almost)
      update(full, true)
      expect(screen.getByText('Seu dia completo!')).toBeInTheDocument()
      expect(festa()).not.toBeInTheDocument()
    })
  })
})
