import { describe, expect, it } from 'vitest'
import { jsonResponse, mockApi } from '../test-utils'
import { countLabel, fetchHours, forecastLabel, hoursLabel, maxOffset, periodOf } from './hours'

describe('periodOf', () => {
  it('semana atual vai de segunda a domingo', () => {
    expect(periodOf('week', 0, '2026-12-16')).toEqual({ from: '2026-12-14', to: '2026-12-20', label: '14 a 20 de dezembro' })
    expect(periodOf('week', 0, '2026-12-14').from).toBe('2026-12-14')
    expect(periodOf('week', 0, '2026-12-20').from).toBe('2026-12-14')
  })
  it('semanas anteriores e virada de mês e de ano', () => {
    expect(periodOf('week', -1, '2026-12-16').label).toBe('7 a 13 de dezembro')
    expect(periodOf('week', -3, '2026-12-16')).toEqual({ from: '2026-11-23', to: '2026-11-29', label: '23 a 29 de novembro' })
    expect(periodOf('week', -2, '2026-12-16').label).toBe('30 de novembro a 6 de dezembro')
    expect(periodOf('week', 0, '2027-01-02')).toEqual({
      from: '2026-12-28',
      to: '2027-01-03',
      label: '28 de dezembro de 2026 a 3 de janeiro de 2027',
    })
  })
  it('mês inteiro', () => {
    expect(periodOf('month', 0, '2026-12-16')).toEqual({ from: '2026-12-01', to: '2026-12-31', label: 'Dezembro de 2026' })
    expect(periodOf('month', -10, '2026-12-16')).toEqual({ from: '2026-02-01', to: '2026-02-28', label: 'Fevereiro de 2026' })
    expect(periodOf('month', -12, '2026-12-31').label).toBe('Dezembro de 2025')
  })
})

describe('períodos futuros', () => {
  it('avançam semana a semana e mês a mês', () => {
    expect(periodOf('week', 1, '2026-12-16')).toEqual({ from: '2026-12-21', to: '2026-12-27', label: '21 a 27 de dezembro' })
    expect(periodOf('month', 3, '2026-12-16')).toEqual({ from: '2027-03-01', to: '2027-03-31', label: 'Março de 2027' })
  })
  it('param no fim da janela: o 3º mês e a última semana inteira dentro dela', () => {
    expect(maxOffset('month', '2026-12-16')).toBe(3)
    // janela até quarta 31/03: a última semana inteira é 22–28/03
    expect(maxOffset('week', '2026-12-16')).toBe(14)
    expect(periodOf('week', 14, '2026-12-16').to).toBe('2027-03-28')
    // janela até domingo 31/01/2027 (hoje em outubro): a semana que termina nela vale
    expect(periodOf('week', maxOffset('week', '2026-10-15'), '2026-10-15').to).toBe('2027-01-31')
  })
  it('pede o previsto só quando mandado', async () => {
    const calls = mockApi({ 'GET /hours': () => jsonResponse(200, { from: 'a', to: 'b', totals: [] }) })
    await fetchHours('2026-12-14', '2026-12-20', true)
    await fetchHours('2026-12-07', '2026-12-13')
    expect(new URLSearchParams(calls[0].query).get('forecast')).toBe('1')
    expect(new URLSearchParams(calls[1].query).has('forecast')).toBe(false)
  })
})

describe('textos', () => {
  it('hoursLabel', () => {
    expect(hoursLabel(0)).toBe('0min')
    expect(hoursLabel(45)).toBe('45min')
    expect(hoursLabel(120)).toBe('2h')
    expect(hoursLabel(185)).toBe('3h 05min')
    expect(hoursLabel(905)).toBe('15h 05min')
  })
  it('forecastLabel', () => {
    expect(forecastLabel(0)).toBe('previsto · nenhuma tarefa')
    expect(forecastLabel(1)).toBe('previsto · 1 tarefa')
    expect(forecastLabel(9)).toBe('previsto · 9 tarefas')
  })
  it('countLabel', () => {
    expect(countLabel(0)).toBe('Nenhuma tarefa feita')
    expect(countLabel(1)).toBe('1 tarefa feita')
    expect(countLabel(11)).toBe('11 tarefas feitas')
  })
})
