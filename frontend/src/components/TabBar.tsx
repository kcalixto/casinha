import { NavLink } from 'react-router-dom'
import { ClockIcon, GearIcon, ListIcon, SunIcon } from './icons'

// Visual: o <nav> de telas/Tarefas.dc.html. NavLink põe aria-current="page".
const TABS = [
  { to: '/', label: 'Hoje', Icon: SunIcon, end: true },
  { to: '/tarefas', label: 'Tarefas', Icon: ListIcon, end: false },
  { to: '/horas', label: 'Horas', Icon: ClockIcon, end: false },
  { to: '/ajustes', label: 'Ajustes', Icon: GearIcon, end: false },
]

export default function TabBar() {
  return (
    <nav aria-label="Principal" className="tabbar">
      {TABS.map(({ to, label, Icon, end }) => (
        <NavLink key={to} to={to} end={end} className="tab">
          <span className="tab-icon">
            <Icon />
          </span>
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
