import { describe, expect, it } from 'vitest'
import { jsonResponse, mockApi } from '../test-utils'
import { fetchHistory } from './history'
import { createUnplanned, unplannedToast } from './unplanned'

describe('unplanned', () => {
  it('aviso diz o dia quando não é hoje', () => {
    expect(unplannedToast('Lavar o tapete', 40, '2026-12-16', '2026-12-16')).toBe('Lavar o tapete: contou 40 min')
    expect(unplannedToast('Lavar o tapete', 40, '2026-12-15', '2026-12-16')).toBe('Lavar o tapete: contou 40 min ontem')
    expect(unplannedToast('Lavar o tapete', 75, '2026-12-08', '2026-12-16')).toBe('Lavar o tapete: contou 1h15 em 08/12')
    expect(unplannedToast('Lavar o tapete', 40, '2026-12-31', '2027-01-01')).toBe('Lavar o tapete: contou 40 min ontem')
  })

  it('cria pela rota', async () => {
    const calls = mockApi({ 'POST /unplanned': () => jsonResponse(201, { occurrence: { task_id: 'unplanned:u1' } }) })
    const input = { title: 'Lavar o tapete', date: '2026-12-16', duration: 40, effort: 'heavy' as const, done_by: 'user-b', category_id: 'c1' }
    await createUnplanned(input)
    expect(calls[0].body).toEqual(input)
  })

  it('o histórico filtra por imprevistas', async () => {
    const calls = mockApi({ 'GET /history': () => jsonResponse(200, { items: [], next_cursor: '' }) })
    await fetchHistory('unplanned')
    await fetchHistory('user-a', 'c1')
    expect(calls.map((c) => c.query)).toEqual(['?unplanned=1', '?by=user-a&cursor=c1'])
  })
})
