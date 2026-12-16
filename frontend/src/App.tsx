import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import Login from './pages/Login'
import Home from './pages/Home'
import { ApiError, fetchMe } from './lib/api'
import { loadSession, updateUser } from './lib/session'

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
      })
      .catch((err) => {
        if (alive && err instanceof ApiError && err.status === 401) navigate('/login', { replace: true })
      })
    return () => {
      alive = false
    }
  }, [navigate])

  if (!user) return <Navigate to="/login" replace />
  return <Home user={user} />
}

function LoginRoute() {
  return loadSession() ? <Navigate to="/" replace /> : <Login />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route path="/" element={<RequireSession />} />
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
