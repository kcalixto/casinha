import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom'
import TabBar from './components/TabBar'
import Login from './pages/Login'
import Home from './pages/Home'
import Tarefas from './pages/Tarefas'
import TarefaForm from './pages/TarefaForm'
import Horas from './pages/Horas'
import Ajustes from './pages/Ajustes'
import Historico from './pages/Historico'
import Instalar from './pages/Instalar'
import Avisos from './pages/Avisos'
import { ApiError, fetchMe } from './lib/api'
import { loadSession, updateUser } from './lib/session'
import { UsersProvider } from './lib/users'
import { CategoriesProvider } from './lib/categories-provider'
import Categorias from './pages/Categorias'
import CategoriaForm from './pages/CategoriaForm'
import { syncPush } from './lib/push'

/** Exige sessão, revalida com /me e dá o usuário logado e a lista de pessoas às telas. */
function RequireSession() {
  const navigate = useNavigate()
  const [user, setUser] = useState(() => loadSession()?.user ?? null)

  // revalida o token e traz nome/cor atualizados da tabela
  useEffect(() => {
    if (!loadSession()) return
    let alive = true
    fetchMe()
      .then((fresh) => {
        if (!alive) return
        updateUser(fresh)
        setUser(fresh)
        // regrava a inscrição deste aparelho (outro alias, endpoint novo); sem bloquear
        syncPush().catch(() => {})
      })
      .catch((err) => {
        if (alive && err instanceof ApiError && err.status === 401) navigate('/login', { replace: true })
      })
    return () => {
      alive = false
    }
  }, [navigate])

  if (!user) return <Navigate to="/login" replace />
  return (
    <UsersProvider me={user}>
      <CategoriesProvider>
        <Outlet />
      </CategoriesProvider>
    </UsersProvider>
  )
}

/** Abas com a barra inferior (Hoje · Tarefas · Horas · Ajustes). */
function TabLayout() {
  return (
    <div className="tab-layout">
      <Outlet />
      <TabBar />
    </div>
  )
}

function LoginRoute() {
  return loadSession() ? <Navigate to="/" replace /> : <Login />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route element={<RequireSession />}>
        <Route element={<TabLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/tarefas" element={<Tarefas />} />
          <Route path="/horas" element={<Horas />} />
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="/ajustes/historico" element={<Historico />} />
          <Route path="/ajustes/categorias" element={<Categorias />} />
        </Route>
        <Route path="/tarefas/nova" element={<TarefaForm />} />
        <Route path="/tarefas/:id" element={<TarefaForm />} />
        <Route path="/ajustes/categorias/nova" element={<CategoriaForm />} />
        <Route path="/ajustes/categorias/:id" element={<CategoriaForm />} />
        <Route path="/instalar" element={<Instalar />} />
        <Route path="/avisos" element={<Avisos />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
