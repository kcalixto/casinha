import { useNavigate } from 'react-router-dom'
import Avatar from '../components/Avatar'
import { clearSession } from '../lib/session'
import { useMe } from '../lib/users-context'

// Aba "Hoje". Por enquanto só o cabeçalho de telas/HomeUserA.dc.html; os
// painéis entram na feature 2.
export default function Home() {
  const user = useMe()
  const navigate = useNavigate()

  function logout() {
    clearSession()
    navigate('/login', { replace: true })
  }

  return (
    <main className="home">
      <header className="home-header" style={{ background: user.color_bg }}>
        <div className="home-header-row">
          <h1 className="title">Oi, {user.name}</h1>
          <Avatar user={user} />
        </div>
      </header>
      <p className="home-soon">Suas tarefas do dia aparecem aqui em breve.</p>
      <button type="button" className="link-button" onClick={logout}>
        Sair
      </button>
    </main>
  )
}
