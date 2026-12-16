import { useNavigate } from 'react-router-dom'
import { clearSession, type User } from '../lib/session'
import { initial } from '../lib/user'

// Aba "Hoje". Por enquanto só o cabeçalho de telas/HomeUserA.dc.html, para
// provar o login; os painéis entram na feature 2.
export default function Home({ user }: { user: User }) {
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
          <span className="avatar" style={{ background: user.color, color: '#FFFFFF' }} aria-hidden="true">
            {initial(user.name)}
          </span>
        </div>
      </header>
      <p className="home-soon">Suas tarefas aparecem aqui em breve.</p>
      <button type="button" className="link-button" onClick={logout}>
        Sair
      </button>
    </main>
  )
}
