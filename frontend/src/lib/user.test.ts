import { expect, it } from 'vitest'
import { initial } from './user'

it('inicial é a primeira letra do nome, maiúscula', () => {
  expect(initial('ana')).toBe('A')
  expect(initial('  Ébano ')).toBe('É')
  expect(initial('')).toBe('')
})
