import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { userA, userB } from '../test-utils'
import DoneBy from './DoneBy'

const detail = () => screen.getByText(/Feita por/).closest('.done-detail')

describe('DoneBy', () => {
  it('sem responsável, só quem fez e o tempo', () => {
    render(<DoneBy doer={userA} me={userA} minutes={20} avatar={false} />)
    expect(detail()).toHaveTextContent(/^Feita por você · 20 min$/)
  })

  it('com o avatar de quem fez', () => {
    render(<DoneBy doer={userB} me={userA} minutes={20} avatar />)
    expect(detail()).toHaveTextContent(/^Feita por B Bruno · 20 min$/)
  })

  it('no painel de quem fez, diz de quem era, com o avatar do responsável', () => {
    render(<DoneBy doer={userB} me={userB} minutes={20} avatar={false} owner={userA} />)
    expect(detail()).toHaveTextContent(/^Feita por você · 20 min · A era de Ana$/)
  })

  it('"era sua" quando o responsável é quem está olhando', () => {
    render(<DoneBy doer={userB} me={userA} minutes={20} avatar={false} owner={userA} />)
    expect(detail()).toHaveTextContent(/^Feita por Bruno · 20 min · A era sua$/)
  })
})
