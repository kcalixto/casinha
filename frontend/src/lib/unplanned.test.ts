import { describe, expect, it } from 'vitest'
import { jsonResponse, mockApi } from '../test-utils'
import { fetchHistory } from './history'
import { deleteOcc } from './today'
import { createUnplanned, unplannedToast } from './unplanned'

describe('unplanned', () => {
  it('o aviso diz para quando ficou', () => {
    expect(unplannedToast('Lavar o tapete', '2026-12-16', '2026-12-16')).toBe('Lavar o tapete: pendente para hoje')
    expect(unplannedToast('Lavar o tapete', '2026-12-17', '2026-12-16')).toBe('Lavar o tapete: pendente para amanhã')
    expect(unplannedToast('Lavar o tapete', '2027-01-01', '2026-12-31')).toBe('Lavar o tapete: pendente para amanhã')
    expect(unplannedToast('Lavar o tapete', '2027-01-05', '2026-12-16')).toBe('Lavar o tapete: pendente para 05/01')
  })

  it('cria pela rota', async () => {
    const calls = mockApi({ 'POST /unplanned': () => jsonResponse(201, { occurrence: { task_id: 'unplanned:u1' } }) })
    const input = { title: 'Lavar o tapete', date: '2026-12-16', duration: 40, effort: 'heavy' as const, assignee: 'user-b', category_id: 'c1' }
    await createUnplanned(input)
    expect(calls[0].body).toEqual(input)
  })

  it('exclui dizendo o estado que estava na tela', async () => {
    const calls = mockApi({ 'DELETE /occurrences/unplanned%3Au1/2026-12-16': () => new Response(null, { status: 204 }) })
    await deleteOcc('unplanned:u1', '2026-12-16', 'pending')
    expect(calls.map((c) => `${c.method} ${c.path}${c.query}`)).toEqual(['DELETE /occurrences/unplanned%3Au1/2026-12-16?status=pending'])
  })

  it('o histórico filtra por imprevistas', async () => {
    const calls = mockApi({ 'GET /history': () => jsonResponse(200, { items: [], next_cursor: '' }) })
    await fetchHistory('unplanned')
    await fetchHistory('user-a', 'c1')
    expect(calls.map((c) => c.query)).toEqual(['?unplanned=1', '?by=user-a&cursor=c1'])
  })
})
